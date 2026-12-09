import { timingSafeEqual } from 'node:crypto';
import {
  formatHHMM,
  getBishkekDayOfWeek,
  parseHHMM,
  toBishkekParts,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Update } from 'grammy/types';
import type { HeadwayBot } from '../bot/index.js';
import type { Env } from '../config/env.js';
import type { ProviderRegistry } from '../providers/index.js';

function safeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function verifyCronAuth(request: FastifyRequest, expectedSecret: string): boolean {
  if (!expectedSecret) return false;
  const authHeader = request.headers.authorization;
  const raw = Array.isArray(authHeader) ? authHeader[0] ?? '' : authHeader ?? '';
  if (!raw.startsWith('Bearer ')) return false;
  return safeSecretMatch(raw.slice(7).trim(), expectedSecret);
}

export interface InternalRouteDeps {
  env: Env;
  db: PrismaClient;
  providers: ProviderRegistry;
  bot: HeadwayBot;
}

export async function registerInternalRoutes(
  app: FastifyInstance,
  deps: InternalRouteDeps
): Promise<void> {
  app.post('/api/v1/telegram/webhook', async (request: FastifyRequest, reply: FastifyReply) => {
    if (deps.env.TELEGRAM_WEBHOOK_SECRET) {
      const header = request.headers['x-telegram-bot-api-secret-token'];
      const token = Array.isArray(header) ? header[0] ?? '' : header ?? '';
      if (!safeSecretMatch(token, deps.env.TELEGRAM_WEBHOOK_SECRET)) {
        return reply.code(401).send({ error: 'Invalid webhook secret token' });
      }
    }

    const update = request.body as Update | undefined;
    if (!update || typeof update !== 'object' || typeof update.update_id !== 'number') {
      return reply.code(400).send({ error: 'Malformed Telegram update payload' });
    }

    await deps.bot.handleWebhookUpdate(update);
    return reply.code(200).send({ ok: true });
  });

  app.post('/api/v1/cron/traffic-snapshot', async (request, reply) => {
    if (!verifyCronAuth(request, deps.env.CRON_SECRET)) {
      return reply.code(401).send({ error: 'Unauthorized cron request' });
    }

    const now = new Date();
    const snapshot = await deps.providers.traffic.getTraffic({
      now,
      mode: 'AUTO',
      scenario: 'NORMAL_MORNING',
    });
    const parts = toBishkekParts(now);

    const created = await deps.db.trafficSnapshot.create({
      data: {
        corridorKey: 'bishkek-core',
        dayOfWeek: getBishkekDayOfWeek(now),
        hour: parts.hour,
        trafficIndex: snapshot.index,
        rideMin: snapshot.forecastRideMin,
        source: snapshot.source,
        recordedAt: now,
      },
    });

    return reply.code(200).send({
      ok: true,
      id: created.id,
      index: created.trafficIndex,
      rideMin: created.rideMin,
      source: created.source,
      recordedAt: created.recordedAt.toISOString(),
    });
  });

  app.post('/api/v1/cron/dispatch', async (request, reply) => {
    if (!verifyCronAuth(request, deps.env.CRON_SECRET)) {
      return reply.code(401).send({ error: 'Unauthorized cron request' });
    }

    const now = new Date();
    const hhmm = formatHHMM(now);
    const parts = toBishkekParts(now);
    const dateKey = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;

    let remindersSent = 0;
    let eveningSent = 0;
    let exitSent = 0;

    // 1. Dispatch due reminders
    const dueReminders = await deps.db.scheduledReminder.findMany({
      where: {
        status: 'PENDING',
        sentAt: null,
        scheduledFor: { lte: now },
      },
      include: { user: true },
      take: 25,
    });

    for (const item of dueReminders) {
      const chatId = item.user.chatId ?? item.user.telegramUserId;
      await deps.bot.sendMessage(chatId, item.message);
      await deps.db.scheduledReminder.update({
        where: { id: item.id },
        data: { status: 'SENT', sentAt: now },
      });
      remindersSent += 1;
    }

    // 2. Dispatch evening check-in prompts once per day
    const eveningUsers = await deps.db.userProfile.findMany({
      where: {
        eveningCheckinTime: hhmm,
        chatId: { not: null },
        OR: [{ lastEveningSentDate: null }, { lastEveningSentDate: { not: dateKey } }],
      },
      take: 25,
    });

    for (const user of eveningUsers) {
      if (!user.chatId) continue;
      await deps.bot.sendEveningCheckinToUser(user.telegramUserId, user.firstName, user.chatId);
      await deps.db.userProfile.update({
        where: { id: user.id },
        data: { lastEveningSentDate: dateKey },
      });
      eveningSent += 1;
    }

    // 3. Post-class departure optimizer alert 15 min before last class end
    const todaySchedules = await deps.db.scheduleDay.findMany({
      where: {
        dayOfWeek: parts.dayOfWeek,
        isClassDay: true,
        user: {
          chatId: { not: null },
          OR: [{ lastExitSentDate: null }, { lastExitSentDate: { not: dateKey } }],
        },
      },
      include: { user: true },
      take: 25,
    });

    for (const sched of todaySchedules) {
      if (!sched.user.chatId) continue;
      const lastClassMin = parseHHMM(sched.lastClassTime).totalMinutes;
      const diff = lastClassMin - parts.minutesOfDay;
      if (diff >= 10 && diff <= 16) {
        await deps.bot.sendHomeDepartureToUser(
          sched.user.telegramUserId,
          sched.user.firstName,
          sched.user.chatId
        );
        await deps.db.userProfile.update({
          where: { id: sched.user.id },
          data: { lastExitSentDate: dateKey },
        });
        exitSent += 1;
      }
    }

    return reply.code(200).send({
      ok: true,
      bishkekTime: hhmm,
      remindersSent,
      eveningSent,
      exitSent,
    });
  });
}
