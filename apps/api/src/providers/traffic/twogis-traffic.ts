import { toBishkekParts, type TrafficSnapshot, type TrafficTrend } from '@headway/engine';
import { z } from 'zod';
import { CircuitBreaker } from '../circuit-breaker.js';
import { fetchJson, fillUrlTemplate } from '../http.js';
import type { ITrafficProvider, ProviderContext, ProviderStatusInfo } from '../types.js';

const JAM_CACHE_TTL_MS = 5 * 60_000;
const OSRM_CACHE_TTL_MS = 30 * 60_000;

const TwoGisJamResponseSchema = z.object({
  projects: z.array(
    z.object({
      name: z.string(),
      score: z.number().min(0).max(10),
      fetch_radius: z.number().optional(),
    })
  ),
});

const OsrmRouteResponseSchema = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        duration: z.number().positive(),
        distance: z.number().positive(),
      })
    )
    .min(1),
});

const CustomTrafficResponseSchema = z.object({
  index: z.number().min(1).max(10).optional(),
  level: z.number().min(1).max(10).optional(),
  durationMinutes: z.number().min(5).max(180).optional(),
  durationSeconds: z.number().min(60).max(10_800).optional(),
  trend: z.enum(['FALLING', 'STABLE', 'RISING']).optional(),
});

export function parseTwoGisJamScore(raw: unknown): number {
  const parsed = TwoGisJamResponseSchema.parse(raw);
  const bishkek =
    parsed.projects.find((p) => p.name.toLowerCase() === 'bishkek') ?? parsed.projects[0];
  if (!bishkek) {
    throw new Error('2GIS jam scores payload returned empty projects');
  }
  return Math.min(10, Math.max(1, Math.round(bishkek.score)));
}

export function computeBusRideMinutesFromOsrm(
  freeFlowCarDurationSec: number,
  trafficIndex: number
): number {
  // Buses take ~1.65x car free-flow time due to frequent stop dwell and lane merges,
  // then scale up with the 2GIS congestion index (1..10).
  const busFreeFlowMin = Math.max(10, (freeFlowCarDurationSec / 60) * 1.65);
  const congestionMultiplier = 1 + (Math.min(10, Math.max(1, trafficIndex)) - 1) * 0.135;
  return Math.min(150, Math.max(10, Math.round(busFreeFlowMin * congestionMultiplier)));
}

export interface TwoGisTrafficOptions {
  apiUrl: string;
  apiKey: string;
  jamScoresUrl: string;
  osrmRouteUrl: string;
  lat: number;
  lon: number;
  fallback: ITrafficProvider;
}

export class TwoGisTrafficAdapter implements ITrafficProvider {
  private readonly breaker = new CircuitBreaker('twogis-traffic');
  private readonly osrmBreaker = new CircuitBreaker('osrm-routing');

  private jamCache: { score: number; fetchedAt: number } | null = null;
  private jamInFlight: Promise<{ score: number; fromCache: boolean }> | null = null;
  private osrmCache = new Map<string, { durationSec: number; distanceKm: number; fetchedAt: number }>();
  private osrmInFlight = new Map<string, Promise<{ durationSec: number; distanceKm: number } | null>>();

  private lastSource: TrafficSnapshot['source'] = 'simulator';
  private lastUpdatedAt = new Date(0).toISOString();
  private lastLatencyMs = 0;
  private lastDetail = 'Историческая модель Бишкека';

  constructor(private readonly options: TwoGisTrafficOptions) {}

  async getHourlyCurve(dayOfWeek: number): Promise<Record<number, number>> {
    return this.options.fallback.getHourlyCurve(dayOfWeek);
  }

  private async fetchLiveJamScore(): Promise<{ score: number; fromCache: boolean }> {
    const nowMs = Date.now();
    if (this.jamCache && nowMs - this.jamCache.fetchedAt < JAM_CACHE_TTL_MS) {
      return { score: this.jamCache.score, fromCache: true };
    }
    if (this.jamInFlight) return this.jamInFlight;

    const url = `${this.options.jamScoresUrl}?view=74.297,42.988,74.811,42.758&z=11`;
    this.jamInFlight = this.breaker
      .exec((signal) =>
        fetchJson(url, {
          headers: {
            Accept: 'application/json',
            Origin: 'https://2gis.kg',
            Referer: 'https://2gis.kg/',
          },
          signal,
        })
      )
      .then((raw) => {
        const score = parseTwoGisJamScore(raw);
        this.jamCache = { score, fetchedAt: Date.now() };
        return { score, fromCache: false };
      })
      .finally(() => {
        this.jamInFlight = null;
      });

    return this.jamInFlight;
  }

  private async fetchOsrmFreeFlow(
    origin: { lat: number; lng: number },
    dest: { lat: number; lng: number }
  ): Promise<{ durationSec: number; distanceKm: number } | null> {
    const cacheKey = `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${dest.lat.toFixed(3)},${dest.lng.toFixed(3)}`;
    const nowMs = Date.now();
    const cached = this.osrmCache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAt < OSRM_CACHE_TTL_MS) {
      return { durationSec: cached.durationSec, distanceKm: cached.distanceKm };
    }

    const pending = this.osrmInFlight.get(cacheKey);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const url = `${this.options.osrmRouteUrl}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=false`;
        const raw = await this.osrmBreaker.exec((signal) => fetchJson(url, { signal }));
        const parsed = OsrmRouteResponseSchema.parse(raw);
        const route = parsed.routes[0]!;
        const distanceKm = Math.round((route.distance / 1000) * 10) / 10;
        this.osrmCache.set(cacheKey, {
          durationSec: route.duration,
          distanceKm,
          fetchedAt: Date.now(),
        });
        return { durationSec: route.duration, distanceKm };
      } catch {
        return null;
      }
    })().finally(() => {
      this.osrmInFlight.delete(cacheKey);
    });

    this.osrmInFlight.set(cacheKey, promise);
    return promise;
  }

  private async inferTrend(now: Date, currentIndex: number): Promise<TrafficTrend> {
    const parts = toBishkekParts(now);
    const curve = await this.getHourlyCurve(parts.dayOfWeek);
    const nextHour = curve[(parts.hour + 1) % 24] ?? currentIndex;
    if (nextHour - currentIndex >= 0.8) return 'RISING';
    if (currentIndex - nextHour >= 0.8) return 'FALLING';
    return 'STABLE';
  }

  async getTraffic(ctx: ProviderContext): Promise<TrafficSnapshot> {
    const started = Date.now();

    if (
      ctx.mode === 'SIMULATOR' ||
      ctx.scenario === 'SNOW_TRAFFIC_JAM' ||
      ctx.scenario === 'EVENING_PEAK'
    ) {
      const fallback = await this.options.fallback.getTraffic(ctx);
      this.lastSource = fallback.source;
      this.lastUpdatedAt = fallback.updatedAt;
      this.lastLatencyMs = Date.now() - started;
      this.lastDetail = `Симулятор: ${fallback.index}/10`;
      return fallback;
    }

    // Optional explicit custom traffic URL override via TWOGIS_TRAFFIC_API_URL.
    if (this.options.apiUrl.trim().length > 0) {
      try {
        const live = await this.breaker.exec(async (signal) => {
          const url = fillUrlTemplate(this.options.apiUrl, {
            lat: this.options.lat,
            lon: this.options.lon,
            key: this.options.apiKey,
          });
          const headers: Record<string, string> = {};
          if (this.options.apiKey && !this.options.apiUrl.includes('{key}')) {
            headers['X-API-Key'] = this.options.apiKey;
          }
          const raw = await fetchJson(url, { headers, signal });
          const parsed = CustomTrafficResponseSchema.parse(raw);
          const index = Math.round(parsed.index ?? parsed.level ?? 5);
          const rideMin =
            parsed.durationMinutes !== undefined
              ? Math.round(parsed.durationMinutes)
              : parsed.durationSeconds !== undefined
                ? Math.round(parsed.durationSeconds / 60)
                : Math.round(18 + (index - 1) * 3.4);

          return {
            index: Math.min(10, Math.max(1, index)),
            trend: parsed.trend ?? 'STABLE',
            forecastRideMin: Math.min(180, Math.max(5, rideMin)),
            source: 'live' as const,
            updatedAt: ctx.now.toISOString(),
          };
        });

        this.lastSource = 'live';
        this.lastUpdatedAt = live.updatedAt;
        this.lastLatencyMs = Date.now() - started;
        this.lastDetail = `2GIS Live: ${live.index}/10`;
        return live;
      } catch {
        // Continue to built-in 2GIS jam scores + OSRM chain.
      }
    }

    // Tier 1: Live 2GIS Bishkek traffic score + Tier 2: OSRM road duration.
    try {
      const origin = ctx.originCoords ?? { lat: 42.845971, lng: 74.633908 };
      const dest = ctx.destCoords ?? { lat: 42.856652, lng: 74.681345 };

      const [jam, osrm] = await Promise.all([
        this.fetchLiveJamScore(),
        this.fetchOsrmFreeFlow(origin, dest),
      ]);

      const trend = await this.inferTrend(ctx.now, jam.score);
      const forecastRideMin = osrm
        ? computeBusRideMinutesFromOsrm(osrm.durationSec, jam.score)
        : Math.round(18 + (jam.score - 1) * 3.4);

      const source: TrafficSnapshot['source'] = jam.fromCache ? 'cache' : 'live';
      const updatedAt = ctx.now.toISOString();

      this.lastSource = source;
      this.lastUpdatedAt = updatedAt;
      this.lastLatencyMs = Date.now() - started;
      this.lastDetail = osrm
        ? `2GIS Бишкек: ${jam.score}/10 · ${osrm.distanceKm} км`
        : `2GIS Бишкек: ${jam.score}/10`;

      return {
        index: jam.score,
        trend,
        forecastRideMin,
        source,
        updatedAt,
      };
    } catch {
      const fallback = await this.options.fallback.getTraffic(ctx);
      this.lastSource = fallback.source;
      this.lastUpdatedAt = fallback.updatedAt;
      this.lastLatencyMs = Date.now() - started;
      this.lastDetail = `Исторический профиль: ${fallback.index}/10`;
      return fallback;
    }
  }

  status(): ProviderStatusInfo {
    return {
      source: this.lastSource,
      configured: true,
      circuitState: this.breaker.getState(),
      lastUpdatedAt: this.lastUpdatedAt,
      latencyMs: this.lastLatencyMs,
      detail: this.lastDetail,
    };
  }
}
