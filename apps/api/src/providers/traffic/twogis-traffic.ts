import type { TrafficSnapshot } from '@headway/engine';
import { z } from 'zod';
import { CircuitBreaker } from '../circuit-breaker.js';
import { fetchJson, fillUrlTemplate } from '../http.js';
import type { ITrafficProvider, ProviderContext, ProviderStatusInfo } from '../types.js';

const TwoGisResponseSchema = z.object({
  index: z.number().min(1).max(10).optional(),
  level: z.number().min(1).max(10).optional(),
  durationMinutes: z.number().min(5).max(180).optional(),
  durationSeconds: z.number().min(60).max(10_800).optional(),
  trend: z.enum(['FALLING', 'STABLE', 'RISING']).optional(),
});

export interface TwoGisTrafficOptions {
  apiUrl: string;
  apiKey: string;
  lat: number;
  lon: number;
  fallback: ITrafficProvider;
}

export class TwoGisTrafficAdapter implements ITrafficProvider {
  private readonly breaker = new CircuitBreaker('twogis-traffic');
  private lastSource: TrafficSnapshot['source'] = 'simulator';
  private lastUpdatedAt = new Date(0).toISOString();

  constructor(private readonly options: TwoGisTrafficOptions) {}

  private get isConfigured(): boolean {
    return this.options.apiUrl.trim().length > 0;
  }

  async getHourlyCurve(dayOfWeek: number): Promise<Record<number, number>> {
    return this.options.fallback.getHourlyCurve(dayOfWeek);
  }

  async getTraffic(ctx: ProviderContext): Promise<TrafficSnapshot> {
    if (ctx.mode === 'SIMULATOR' || !this.isConfigured) {
      const fallback = await this.options.fallback.getTraffic(ctx);
      this.lastSource = fallback.source;
      this.lastUpdatedAt = fallback.updatedAt;
      return fallback;
    }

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
        const parsed = TwoGisResponseSchema.parse(raw);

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
      return live;
    } catch {
      const fallback = await this.options.fallback.getTraffic(ctx);
      this.lastSource = fallback.source;
      this.lastUpdatedAt = fallback.updatedAt;
      return fallback;
    }
  }

  status(): ProviderStatusInfo {
    return {
      source: this.lastSource,
      configured: this.isConfigured,
      circuitState: this.breaker.getState(),
      lastUpdatedAt: this.lastUpdatedAt,
    };
  }
}
