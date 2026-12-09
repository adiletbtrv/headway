import { config as loadDotenv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

if (!process.env.VERCEL) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  loadDotenv({ path: path.resolve(here, '../../../../.env') });
}

const boolFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  VERCEL: z.string().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().optional(),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_WEBAPP_URL: z.string().default('http://localhost:5173'),
  TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
  CRON_SECRET: z.string().default(''),
  DEV_AUTH_BYPASS: boolFlag,
  DEV_TELEGRAM_USER_ID: z.string().default('100001'),

  PROVIDER_MODE: z.enum(['AUTO', 'SIMULATOR']).default('AUTO'),

  BISHKEK_LAT: z.coerce.number().default(42.8746),
  BISHKEK_LON: z.coerce.number().default(74.5698),

  EMERIA_CATALOG_URL: z.string().default('https://e-meria.kg/getRoutesNumbersList'),
  TWOGIS_ETA_VIEWPORT_URL: z.string().default('https://eta.api.2gis.ru/v3/points/viewport'),
  TWOGIS_JAM_SCORES_URL: z.string().default('https://jam.api.2gis.com/scores'),
  TWOGIS_PUBLIC_KEY: z.string().default('c7f1a769-c8a5-4636-b14d-d8c987808a12'),
  OSRM_ROUTE_URL: z.string().default('https://router.project-osrm.org/route/v1/driving'),

  MENIN_SHAARYM_API_URL: z.string().default(''),
  MENIN_SHAARYM_API_KEY: z.string().default(''),
  MENIN_SHAARYM_AUTH_HEADER: z.string().default('Authorization'),

  TWOGIS_TRAFFIC_API_URL: z.string().default(''),
  TWOGIS_API_KEY: z.string().default(''),
});

export type Env = z.infer<typeof EnvSchema>;

function parseEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const parsedEnv = parsed.data;
  if (parsedEnv.NODE_ENV === 'production' && parsedEnv.DEV_AUTH_BYPASS) {
    return { ...parsedEnv, DEV_AUTH_BYPASS: false };
  }
  return parsedEnv;
}

export const env = parseEnv();
