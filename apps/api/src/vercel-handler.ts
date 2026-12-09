import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { HeadwayBot } from './bot/index.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { createProviders } from './providers/index.js';
import { buildServer } from './server.js';
import { CommuteOrchestrator } from './services/commute-orchestrator.js';

let appPromise: Promise<FastifyInstance> | null = null;

async function getReadyApp(): Promise<FastifyInstance> {
  if (!appPromise) {
    appPromise = (async () => {
      const providers = createProviders(env, prisma);
      const orchestrator = new CommuteOrchestrator(prisma, providers);
      const bot = new HeadwayBot(env, prisma, orchestrator);
      const { app } = await buildServer({
        db: prisma,
        providers,
        bot,
        onAlarmLocked: async (telegramUserId, alarmTime, includeTag) => {
          await bot.sendAlarmConfirmation(telegramUserId, alarmTime, includeTag);
        },
      });
      await app.ready();
      return app;
    })();
  }
  return appPromise;
}

export async function handleVercelRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const app = await getReadyApp();
  app.server.emit('request', req, res);
}

export default handleVercelRequest;
