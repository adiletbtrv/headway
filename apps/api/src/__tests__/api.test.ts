import { createHmac } from 'node:crypto';
import { CommuteSnapshotResponseSchema } from '@headway/engine';
import { afterAll, describe, expect, it } from 'vitest';
import { verifyTelegramInitData } from '../auth/telegram-auth.js';
import { prisma } from '../db/prisma.js';
import { buildServer } from '../server.js';

function signTelegramInitData(params: Record<string, string>, botToken: string): string {
  const entries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
  const checkString = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = createHmac('sha256', secret).update(checkString).digest('hex');
  const qs = new URLSearchParams({ ...params, hash });
  return qs.toString();
}

describe('Telegram initData HMAC verification', () => {
  const token = '123456:TEST_BOT_TOKEN_SECRET';

  it('accepts a validly signed initData payload within 24h', () => {
    const nowSec = 1_770_000_000;
    const raw = signTelegramInitData(
      {
        auth_date: String(nowSec - 120),
        query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
        user: JSON.stringify({ id: 555123, first_name: 'Адилет', username: 'adilet' }),
      },
      token
    );

    const result = verifyTelegramInitData(raw, token, nowSec);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.telegramUserId).toBe('555123');
      expect(result.user.firstName).toBe('Адилет');
    }
  });

  it('rejects tampered payloads and expired auth_date', () => {
    const nowSec = 1_770_000_000;
    const raw = signTelegramInitData(
      {
        auth_date: String(nowSec - 10),
        user: JSON.stringify({ id: 555123, first_name: 'Адилет' }),
      },
      token
    );

    expect(verifyTelegramInitData(`${raw}&extra=1`, token, nowSec).ok).toBe(false);

    const expired = signTelegramInitData(
      {
        auth_date: String(nowSec - 90_000),
        user: JSON.stringify({ id: 555123, first_name: 'Адилет' }),
      },
      token
    );
    expect(verifyTelegramInitData(expired, token, nowSec).ok).toBe(false);
  });
});

describe('Headway REST API', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns health and a valid commute snapshot under dev bypass', async () => {
    const { app } = await buildServer();

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);

    const res = await app.inject({ method: 'GET', url: '/api/v1/commute/snapshot' });
    expect(res.statusCode).toBe(200);

    const parsed = CommuteSnapshotResponseSchema.safeParse(res.json());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.bestOption?.routeNumber).toBeTruthy();
      expect(parsed.data.rankedStops.length).toBeGreaterThan(0);
      expect(Array.isArray(parsed.data.liveVehicles)).toBe(true);
    }

    const geocodeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/geocode?q=' + encodeURIComponent('Анкара'),
    });
    expect(geocodeRes.statusCode).toBe(200);
    expect(geocodeRes.json().results.length).toBeGreaterThan(0);

    const catalogRes = await app.inject({ method: 'GET', url: '/api/v1/transport/catalog' });
    expect(catalogRes.statusCode).toBe(200);
    expect(catalogRes.json().routes.length).toBeGreaterThan(5);

    const badDelay = await app.inject({
      method: 'POST',
      url: '/api/v1/delay',
      payload: { delayOffsetMin: 999 },
    });
    expect(badDelay.statusCode).toBe(400);

    await app.close();
  });
});
