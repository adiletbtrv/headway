import {
  CreateReminderPayloadSchema,
  DelayShiftPayloadSchema,
  DirectionSchema,
  FeedbackPayloadSchema,
  HHMMRegex,
  ToggleRoutinePayloadSchema,
  TripActionPayloadSchema,
  getBishkekDayOfWeek,
  getTimeBucket30,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireTelegramAuth } from '../auth/telegram-auth.js';
import type { ProviderRegistry } from '../providers/index.js';
import type { CommuteOrchestrator } from '../services/commute-orchestrator.js';
import { ensureUserWithDefaults, parseSkippedVehicleKeys } from '../services/user-service.js';

const SnapshotQuerySchema = z.object({
  direction: DirectionSchema.optional(),
  targetArrival: z.string().regex(HHMMRegex).optional(),
});

export interface CommuteRouteDeps {
  db: PrismaClient;
  orchestrator: CommuteOrchestrator;
  providers: ProviderRegistry;
  onAlarmLocked?: (telegramUserId: string, alarmTime: string, includeTag: boolean) => Promise<void>;
}

export async function registerCommuteRoutes(
  app: FastifyInstance,
  deps: CommuteRouteDeps
): Promise<void> {
  app.addHook('preHandler', requireTelegramAuth);
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.get('/api/v1/transport/catalog', async (_request, reply) => {
    if (!deps.providers.transport.getCatalog) {
      return reply.code(404).send({ error: 'Catalog not supported by active transport adapter' });
    }
    return deps.providers.transport.getCatalog();
  });

  app.get('/api/v1/commute/snapshot', async (request, reply) => {
    const queryParsed = SnapshotQuerySchema.safeParse(request.query);
    if (!queryParsed.success) {
      return reply.code(400).send({ error: 'Invalid query parameters', issues: queryParsed.error.issues });
    }
    const tgUser = request.tgUser!;
    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      direction: queryParsed.data.direction,
      targetArrivalTime: queryParsed.data.targetArrival,
    });
  });

  app.post('/api/v1/routine/toggle', async (request, reply) => {
    const body = ToggleRoutinePayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const target = hydrated.routines.find((r) => r.id === body.data.moduleId);
    if (!target) {
      return reply.code(404).send({ error: 'Routine module not found' });
    }

    // "Quick prep" disables optional add-on modules when switched on.
    if (target.key === 'quick' && body.data.isEnabled) {
      await deps.db.$transaction([
        deps.db.routineModule.updateMany({
          where: { userId: hydrated.profile.id, key: { not: 'quick' } },
          data: { isEnabled: false },
        }),
        deps.db.routineModule.update({
          where: { id: target.id },
          data: { isEnabled: true },
        }),
      ]);
    } else {
      await deps.db.$transaction([
        deps.db.routineModule.update({
          where: { id: target.id },
          data: { isEnabled: body.data.isEnabled },
        }),
        ...(body.data.isEnabled
          ? [
              deps.db.routineModule.updateMany({
                where: { userId: hydrated.profile.id, key: 'quick' },
                data: { isEnabled: false },
              }),
            ]
          : []),
      ]);
    }

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
  });

  app.post('/api/v1/alarm/lock', async (request, reply) => {
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);
    const nextLocked = !hydrated.profile.alarmLocked;

    await deps.db.userProfile.update({
      where: { id: hydrated.profile.id },
      data: { alarmLocked: nextLocked },
    });

    const snapshot = await deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
    const alarmTime = snapshot.wakeUpPlan?.alarmTime ?? null;
    const automationTag =
      nextLocked && alarmTime && snapshot.user.autoAlarmTagEnabled ? `ALARM:${alarmTime}` : null;

    if (nextLocked && alarmTime && deps.onAlarmLocked) {
      await deps.onAlarmLocked(
        tgUser.telegramUserId,
        alarmTime,
        snapshot.user.autoAlarmTagEnabled
      );
    }

    return reply.send({
      alarmLocked: nextLocked,
      alarmTime,
      automationTag,
      snapshot,
    });
  });

  app.post('/api/v1/delay', async (request, reply) => {
    const body = DelayShiftPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    await deps.db.userProfile.update({
      where: { id: hydrated.profile.id },
      data: { delayOffsetMin: body.data.delayOffsetMin },
    });

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
  });

  app.post('/api/v1/trip/action', async (request, reply) => {
    const body = TripActionPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    if (body.data.action === 'START') {
      await deps.db.userProfile.update({
        where: { id: hydrated.profile.id },
        data: {
          tripStartedAt: new Date(),
          skippedVehicleKeys: '',
          phaseOverride: null,
        },
      });
    } else if (body.data.action === 'SKIP_BUS') {
      const existing = parseSkippedVehicleKeys(hydrated.profile.skippedVehicleKeys);
      if (body.data.vehicleKey && !existing.includes(body.data.vehicleKey)) {
        existing.push(body.data.vehicleKey);
      }
      await deps.db.userProfile.update({
        where: { id: hydrated.profile.id },
        data: { skippedVehicleKeys: existing.slice(-8).join(',') },
      });
    } else if (body.data.action === 'ARRIVE' || body.data.action === 'RESET') {
      await deps.db.userProfile.update({
        where: { id: hydrated.profile.id },
        data: {
          tripStartedAt: null,
          delayOffsetMin: 0,
          skippedVehicleKeys: '',
        },
      });
    }

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
  });

  app.post('/api/v1/feedback', async (request, reply) => {
    const body = FeedbackPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);
    const ownsStop = hydrated.stops.some((s) => s.id === body.data.stopId);
    if (!ownsStop) {
      return reply.code(404).send({ error: 'Stop not found for user' });
    }
    const now = new Date();

    await deps.db.commuteFeedback.create({
      data: {
        userId: hydrated.profile.id,
        routeNumber: body.data.routeNumber,
        stopId: body.data.stopId,
        dayOfWeek: getBishkekDayOfWeek(now),
        timeBucket30: getTimeBucket30(now),
        crowdingLevel: body.data.crowdingLevel,
        recordedAt: now,
      },
    });

    const snapshot = await deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
    return reply.code(201).send(snapshot);
  });

  app.post('/api/v1/reminders', async (request, reply) => {
    const body = CreateReminderPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const reminder = await deps.db.scheduledReminder.create({
      data: {
        userId: hydrated.profile.id,
        kind: body.data.kind,
        message: body.data.message,
        scheduledFor: new Date(body.data.scheduledFor),
      },
    });

    return reply.code(201).send({
      id: reminder.id,
      kind: reminder.kind,
      scheduledFor: reminder.scheduledFor.toISOString(),
      message: reminder.message,
    });
  });
}
