import { formatHHMM, getBishkekDayOfWeek, toBishkekParts } from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import cron, { type ScheduledTask } from 'node-cron';
import type { HeadwayBot } from '../bot/index.js';
import type { ProviderRegistry } from '../providers/index.js';

export class CommuteScheduler {
  private readonly tasks: ScheduledTask[] = [];
  private readonly dispatchedEveningKeys = new Set<string>();

  constructor(
    private readonly db: PrismaClient,
    private readonly providers: ProviderRegistry,
    private readonly bot: HeadwayBot
  ) {}

  start(): void {
    // Collect traffic snapshots every 10 minutes to build local Bishkek curves.
    this.tasks.push(
      cron.schedule('*/10 * * * *', () => {
        void this.collectTrafficSnapshot();
      })
    );

    // Dispatch due reminders and evening check-in prompts once per minute.
    this.tasks.push(
      cron.schedule('* * * * *', () => {
        void this.processDueReminders();
        void this.processEveningCheckins();
      })
    );
  }

  stop(): void {
    for (const task of this.tasks) {
      task.stop();
    }
    this.tasks.length = 0;
  }

  async collectTrafficSnapshot(): Promise<void> {
    try {
      const now = new Date();
      const snapshot = await this.providers.traffic.getTraffic({
        now,
        mode: 'AUTO',
        scenario: 'NORMAL_MORNING',
      });
      const parts = toBishkekParts(now);

      await this.db.trafficSnapshot.create({
        data: {
          dayOfWeek: getBishkekDayOfWeek(now),
          hour: parts.hour,
          trafficIndex: snapshot.index,
          rideMin: snapshot.forecastRideMin,
          source: snapshot.source,
          recordedAt: now,
        },
      });
    } catch (err) {
      console.error('Traffic snapshot collector error:', err);
    }
  }

  async processDueReminders(): Promise<void> {
    try {
      const now = new Date();
      const due = await this.db.scheduledReminder.findMany({
        where: {
          sentAt: null,
          scheduledFor: { lte: now },
        },
        include: { user: true },
        take: 25,
      });

      for (const item of due) {
        const chatId = item.user.chatId ?? item.user.telegramUserId;
        await this.bot.sendMessage(chatId, item.message);
        await this.db.scheduledReminder.update({
          where: { id: item.id },
          data: { sentAt: now },
        });
      }
    } catch (err) {
      console.error('Reminder dispatch error:', err);
    }
  }

  async processEveningCheckins(): Promise<void> {
    try {
      const now = new Date();
      const hhmm = formatHHMM(now);
      const parts = toBishkekParts(now);
      const dateKey = `${parts.year}-${parts.month}-${parts.day}`;

      const users = await this.db.userProfile.findMany({
        where: {
          eveningCheckinTime: hhmm,
          chatId: { not: null },
        },
      });

      for (const user of users) {
        if (!user.chatId) continue;
        const key = `${user.id}:${dateKey}`;
        if (this.dispatchedEveningKeys.has(key)) continue;
        this.dispatchedEveningKeys.add(key);
        await this.bot.sendEveningCheckinToUser(user.telegramUserId, user.firstName, user.chatId);
      }

      if (this.dispatchedEveningKeys.size > 500) {
        this.dispatchedEveningKeys.clear();
      }
    } catch (err) {
      console.error('Evening check-in dispatch error:', err);
    }
  }
}
