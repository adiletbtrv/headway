import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env.js';

const MAX_AUTH_AGE_SECONDS = 86_400;
const MAX_FUTURE_SKEW_SECONDS = 60;

const TelegramUserSchema = z.object({
  id: z.union([z.number(), z.string()]).transform((v) => String(v)),
  first_name: z.string().min(1).default('Пользователь'),
  username: z.string().optional(),
  photo_url: z.string().url().optional(),
});

export interface AuthenticatedTelegramUser {
  telegramUserId: string;
  firstName: string;
  username?: string;
  photoUrl?: string;
  isDevBypass: boolean;
}

export interface VerifyInitDataResult {
  ok: true;
  user: AuthenticatedTelegramUser;
}

export interface VerifyInitDataError {
  ok: false;
  reason: string;
}

export function verifyTelegramInitData(
  rawInitData: string,
  botToken: string,
  nowEpochSec: number = Math.floor(Date.now() / 1000)
): VerifyInitDataResult | VerifyInitDataError {
  if (!rawInitData.trim() || !botToken.trim()) {
    return { ok: false, reason: 'Missing initData or bot token' };
  }

  const params = new URLSearchParams(rawInitData);
  const providedHash = params.get('hash');
  if (!providedHash || !/^[a-f0-9]{64}$/i.test(providedHash)) {
    return { ok: false, reason: 'Missing or malformed signature hash' };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number(authDateRaw) : Number.NaN;
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, reason: 'Missing or invalid auth_date' };
  }

  const age = nowEpochSec - authDate;
  if (age > MAX_AUTH_AGE_SECONDS || age < -MAX_FUTURE_SKEW_SECONDS) {
    return { ok: false, reason: 'Telegram auth_date expired or outside clock skew window' };
  }

  const entries: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      entries.push(`${key}=${value}`);
    }
  });
  entries.sort();
  const dataCheckString = entries.join('\n');

  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHex = createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHash, 'hex');
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, reason: 'HMAC signature mismatch' };
  }

  const userJson = params.get('user');
  if (!userJson) {
    return { ok: false, reason: 'Missing user payload in initData' };
  }

  try {
    const parsedUser = TelegramUserSchema.parse(JSON.parse(userJson));
    return {
      ok: true,
      user: {
        telegramUserId: parsedUser.id,
        firstName: parsedUser.first_name,
        username: parsedUser.username,
        photoUrl: parsedUser.photo_url,
        isDevBypass: false,
      },
    };
  } catch {
    return { ok: false, reason: 'Malformed user JSON in initData' };
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    tgUser?: AuthenticatedTelegramUser;
  }
}

export async function requireTelegramAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const header = request.headers['x-telegram-init-data'];
  const rawInitData = Array.isArray(header) ? header[0] ?? '' : header ?? '';

  if (rawInitData && env.TELEGRAM_BOT_TOKEN) {
    const verified = verifyTelegramInitData(rawInitData, env.TELEGRAM_BOT_TOKEN);
    if (!verified.ok) {
      await reply.code(401).send({ error: 'Unauthorized', detail: verified.reason });
      return;
    }
    request.tgUser = verified.user;
    return;
  }

  if (env.DEV_AUTH_BYPASS && env.NODE_ENV !== 'production') {
    request.tgUser = {
      telegramUserId: env.DEV_TELEGRAM_USER_ID,
      firstName: 'Адилет',
      isDevBypass: true,
    };
    return;
  }

  await reply.code(401).send({
    error: 'Unauthorized',
    detail: 'Valid X-Telegram-Init-Data header is required',
  });
}
