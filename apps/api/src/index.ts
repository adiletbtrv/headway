import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { CommuteScheduler } from './jobs/scheduler.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const { app, providers, bot } = await buildServer({
    db: prisma,
    onAlarmLocked: async (telegramUserId, alarmTime, includeTag) => {
      await bot.sendAlarmConfirmation(telegramUserId, alarmTime, includeTag);
    },
  });

  const scheduler = new CommuteScheduler(prisma, providers, bot);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info(`${signal} received, shutting down`);
    scheduler.stop();
    await bot.stop();
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  console.log(`Headway API listening on :${env.PORT}`);

  scheduler.start();
  await bot.start();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
