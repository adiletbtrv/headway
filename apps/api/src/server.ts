import cors from '@fastify/cors';
import type { PrismaClient } from '@prisma/client';
import Fastify, { type FastifyInstance } from 'fastify';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { createProviders, type ProviderRegistry } from './providers/index.js';
import { registerCommuteRoutes } from './routes/commute.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { CommuteOrchestrator } from './services/commute-orchestrator.js';

export interface BuildServerOptions {
  db?: PrismaClient;
  providers?: ProviderRegistry;
  onAlarmLocked?: (telegramUserId: string, alarmTime: string, includeTag: boolean) => Promise<void>;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<{
  app: FastifyInstance;
  orchestrator: CommuteOrchestrator;
  providers: ProviderRegistry;
}> {
  const db = options.db ?? prisma;
  const providers = options.providers ?? createProviders(env, db);
  const orchestrator = new CommuteOrchestrator(db, providers);

  const app = Fastify({
    bodyLimit: 65_536,
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'warn',
    },
  });

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    allowedHeaders: ['Content-Type', 'X-Telegram-Init-Data'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  const healthHandler = async () => {
    let dbStatus: 'ok' | 'error' = 'ok';
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }
    return {
      status: dbStatus === 'ok' ? 'ok' : 'degraded',
      db: dbStatus,
      time: new Date().toISOString(),
      providers: {
        weather: providers.weather.status(),
        transport: providers.transport.status(),
        traffic: providers.traffic.status(),
      },
    };
  };

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  await app.register(async (scoped) => {
    await registerCommuteRoutes(scoped, {
      db,
      orchestrator,
      providers,
      onAlarmLocked: options.onAlarmLocked,
    });
    await registerSettingsRoutes(scoped, { db, orchestrator });
  });

  return { app, orchestrator, providers };
}
