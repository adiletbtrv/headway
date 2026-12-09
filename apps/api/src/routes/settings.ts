import {
  CreateRoutineModulePayloadSchema,
  CreateStopPayloadSchema,
  UpdateRoutineModulePayloadSchema,
  UpdateSettingsPayloadSchema,
  UpdateStopPayloadSchema,
  UpsertSchedulePayloadSchema,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireTelegramAuth } from '../auth/telegram-auth.js';
import type { CommuteOrchestrator } from '../services/commute-orchestrator.js';
import { ensureUserWithDefaults, mapRoutine, mapSchedule, mapStop } from '../services/user-service.js';

const IdParamSchema = z.object({ id: z.string().min(1) });

export interface SettingsRouteDeps {
  db: PrismaClient;
  orchestrator: CommuteOrchestrator;
}

export async function registerSettingsRoutes(
  app: FastifyInstance,
  deps: SettingsRouteDeps
): Promise<void> {
  app.addHook('preHandler', requireTelegramAuth);
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.get('/api/v1/settings', async (request) => {
    const tgUser = request.tgUser!;
    const snapshot = await deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName);
    return {
      user: snapshot.user,
      schedule: snapshot.schedule,
      routineModules: snapshot.routineModules,
      stops: snapshot.stops,
      providerHealth: snapshot.providerHealth,
    };
  });

  app.patch('/api/v1/settings', async (request, reply) => {
    const body = UpdateSettingsPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid settings payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const updatedProfile = await deps.db.userProfile.update({
      where: { id: hydrated.profile.id },
      data: {
        ...(body.data.basePrepMin !== undefined ? { basePrepMin: body.data.basePrepMin } : {}),
        ...(body.data.safetyMarginMin !== undefined ? { safetyMarginMin: body.data.safetyMarginMin } : {}),
        ...(body.data.eveningCheckinTime !== undefined
          ? { eveningCheckinTime: body.data.eveningCheckinTime }
          : {}),
        ...(body.data.morningLeadMin !== undefined ? { morningLeadMin: body.data.morningLeadMin } : {}),
        ...(body.data.autoAlarmTagEnabled !== undefined
          ? { autoAlarmTagEnabled: body.data.autoAlarmTagEnabled }
          : {}),
        ...(body.data.providerMode !== undefined ? { providerMode: body.data.providerMode } : {}),
        ...(body.data.simulatorScenario !== undefined
          ? { simulatorScenario: body.data.simulatorScenario }
          : {}),
        ...(body.data.phaseOverride !== undefined ? { phaseOverride: body.data.phaseOverride } : {}),
        ...(body.data.alarmLocked !== undefined ? { alarmLocked: body.data.alarmLocked } : {}),
      },
    });

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: { ...hydrated, profile: updatedProfile },
    });
  });

  app.put('/api/v1/settings/schedule', async (request, reply) => {
    const body = UpsertSchedulePayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid schedule payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const upserted = await deps.db.scheduleDay.upsert({
      where: {
        userId_dayOfWeek: {
          userId: hydrated.profile.id,
          dayOfWeek: body.data.dayOfWeek,
        },
      },
      update: {
        isClassDay: body.data.isClassDay,
        firstClassTime: body.data.firstClassTime,
        lastClassTime: body.data.lastClassTime,
        campusWalkMin: body.data.campusWalkMin,
        arriveEarlyMarginMin: body.data.arriveEarlyMarginMin,
      },
      create: {
        userId: hydrated.profile.id,
        dayOfWeek: body.data.dayOfWeek,
        isClassDay: body.data.isClassDay,
        firstClassTime: body.data.firstClassTime,
        lastClassTime: body.data.lastClassTime,
        campusWalkMin: body.data.campusWalkMin,
        arriveEarlyMarginMin: body.data.arriveEarlyMarginMin,
      },
    });

    const mapped = mapSchedule(upserted);
    const nextSchedule = [
      ...hydrated.schedule.filter((d) => d.dayOfWeek !== mapped.dayOfWeek),
      mapped,
    ].sort((a, b) => a.dayOfWeek - b.dayOfWeek);

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: { ...hydrated, schedule: nextSchedule },
    });
  });

  app.post('/api/v1/settings/routines', async (request, reply) => {
    const body = CreateRoutineModulePayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid routine module payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);
    const maxSort = hydrated.routines.reduce((m, r) => Math.max(m, r.sortOrder), 0);

    const created = await deps.db.routineModule.create({
      data: {
        userId: hydrated.profile.id,
        key: `custom_${Date.now()}`,
        title: body.data.title,
        durationMin: body.data.durationMin,
        isEnabled: body.data.isEnabled,
        sortOrder: maxSort + 1,
      },
    });

    const snapshot = await deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: { ...hydrated, routines: [...hydrated.routines, mapRoutine(created)] },
    });
    return reply.code(201).send(snapshot);
  });

  app.patch('/api/v1/settings/routines/:id', async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    const body = UpdateRoutineModulePayloadSchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ error: 'Invalid routine update payload' });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const existing = await deps.db.routineModule.findFirst({
      where: { id: params.data.id, userId: hydrated.profile.id },
    });
    if (!existing) {
      return reply.code(404).send({ error: 'Routine module not found' });
    }

    const updated = await deps.db.routineModule.update({
      where: { id: existing.id },
      data: {
        ...(body.data.title !== undefined ? { title: body.data.title } : {}),
        ...(body.data.durationMin !== undefined ? { durationMin: body.data.durationMin } : {}),
        ...(body.data.isEnabled !== undefined ? { isEnabled: body.data.isEnabled } : {}),
      },
    });

    const mapped = mapRoutine(updated);
    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: {
        ...hydrated,
        routines: hydrated.routines.map((r) => (r.id === mapped.id ? mapped : r)),
      },
    });
  });

  app.delete('/api/v1/settings/routines/:id', async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'Invalid routine id' });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    await deps.db.routineModule.deleteMany({
      where: { id: params.data.id, userId: hydrated.profile.id },
    });

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: {
        ...hydrated,
        routines: hydrated.routines.filter((r) => r.id !== params.data.id),
      },
    });
  });

  app.post('/api/v1/settings/stops', async (request, reply) => {
    const body = CreateStopPayloadSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid stop payload', issues: body.error.issues });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const createdStop = await deps.db.stopConfig.create({
      data: {
        userId: hydrated.profile.id,
        name: body.data.name,
        lat: body.data.lat,
        lng: body.data.lng,
        walkFromHomeMin: body.data.walkFromHomeMin,
        walkFromCollegeMin: body.data.walkFromCollegeMin,
        routeNumbers: body.data.routeNumbers.join(','),
        direction: body.data.direction,
      },
    });

    const nextStops = [...hydrated.stops, mapStop(createdStop)].sort(
      (a, b) => a.walkFromHomeMin - b.walkFromHomeMin
    );
    const snapshot = await deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: { ...hydrated, stops: nextStops },
    });
    return reply.code(201).send(snapshot);
  });

  app.patch('/api/v1/settings/stops/:id', async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    const body = UpdateStopPayloadSchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ error: 'Invalid stop update payload' });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    const existing = await deps.db.stopConfig.findFirst({
      where: { id: params.data.id, userId: hydrated.profile.id },
    });
    if (!existing) {
      return reply.code(404).send({ error: 'Stop not found' });
    }

    const updatedStop = await deps.db.stopConfig.update({
      where: { id: existing.id },
      data: {
        ...(body.data.name !== undefined ? { name: body.data.name } : {}),
        ...(body.data.lat !== undefined ? { lat: body.data.lat } : {}),
        ...(body.data.lng !== undefined ? { lng: body.data.lng } : {}),
        ...(body.data.walkFromHomeMin !== undefined ? { walkFromHomeMin: body.data.walkFromHomeMin } : {}),
        ...(body.data.walkFromCollegeMin !== undefined
          ? { walkFromCollegeMin: body.data.walkFromCollegeMin }
          : {}),
        ...(body.data.routeNumbers !== undefined
          ? { routeNumbers: body.data.routeNumbers.join(',') }
          : {}),
        ...(body.data.direction !== undefined ? { direction: body.data.direction } : {}),
      },
    });

    const mapped = mapStop(updatedStop);
    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: {
        ...hydrated,
        stops: hydrated.stops
          .map((s) => (s.id === mapped.id ? mapped : s))
          .sort((a, b) => a.walkFromHomeMin - b.walkFromHomeMin),
      },
    });
  });

  app.delete('/api/v1/settings/stops/:id', async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'Invalid stop id' });
    }
    const tgUser = request.tgUser!;
    const hydrated = await ensureUserWithDefaults(deps.db, tgUser.telegramUserId, tgUser.firstName);

    await deps.db.stopConfig.deleteMany({
      where: { id: params.data.id, userId: hydrated.profile.id },
    });

    return deps.orchestrator.getSnapshot(tgUser.telegramUserId, tgUser.firstName, {
      hydrated: {
        ...hydrated,
        stops: hydrated.stops.filter((s) => s.id !== params.data.id),
      },
    });
  });
}
