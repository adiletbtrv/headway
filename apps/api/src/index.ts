import { HeadwayBot } from './bot/index.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { CommuteScheduler } from './jobs/scheduler.js';
import { createProviders } from './providers/index.js';
import { buildServer } from './server.js';
import { CommuteOrchestrator } from './services/commute-orchestrator.js';

async function main(): Promise<void> {
  const providers = createProviders(env, prisma);
  const orchestrator = new CommuteOrchestrator(prisma, providers);
  const bot = new HeadwayBot(env, prisma, orchestrator);

  const { app } = await buildServer({
    db: prisma,
    providers,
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
