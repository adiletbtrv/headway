import {
  DEFAULT_BISHKEK_HOURLY_TRAFFIC,
  toBishkekParts,
  type TrafficSnapshot,
  type TrafficTrend,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import type { ITrafficProvider, ProviderContext, ProviderStatusInfo } from '../types.js';

const CURVE_CACHE_TTL_MS = 15 * 60_000;

export class HistoricalTrafficAdapter implements ITrafficProvider {
  private lastUpdatedAt = new Date().toISOString();
  private curveCache = new Map<number, { curve: Record<number, number>; fetchedAt: number }>();
  private curveInFlight = new Map<number, Promise<Record<number, number>>>();

  constructor(private readonly db: PrismaClient) {}

  async getHourlyCurve(dayOfWeek: number): Promise<Record<number, number>> {
    const nowMs = Date.now();
    const cached = this.curveCache.get(dayOfWeek);
    if (cached && nowMs - cached.fetchedAt < CURVE_CACHE_TTL_MS) {
      return cached.curve;
    }

    const pending = this.curveInFlight.get(dayOfWeek);
    if (pending) return pending;

    const promise = (async () => {
      const rows = await this.db.trafficSnapshot.findMany({
        where: { dayOfWeek },
        select: { hour: true, trafficIndex: true },
      });

      const sums = new Map<number, { total: number; count: number }>();
      for (const row of rows) {
        const acc = sums.get(row.hour) ?? { total: 0, count: 0 };
        acc.total += row.trafficIndex;
        acc.count += 1;
        sums.set(row.hour, acc);
      }

      const curve: Record<number, number> = { ...DEFAULT_BISHKEK_HOURLY_TRAFFIC };
      for (const [hour, acc] of sums.entries()) {
        if (acc.count > 0) {
          curve[hour] = Math.round((acc.total / acc.count) * 10) / 10;
        }
      }
      this.curveCache.set(dayOfWeek, { curve, fetchedAt: Date.now() });
      return curve;
    })().finally(() => {
      this.curveInFlight.delete(dayOfWeek);
    });

    this.curveInFlight.set(dayOfWeek, promise);
    return promise;
  }

  async getTraffic(ctx: ProviderContext): Promise<TrafficSnapshot> {
    const parts = toBishkekParts(ctx.now);
    const curve = await this.getHourlyCurve(parts.dayOfWeek);

    let index = Math.round(curve[parts.hour] ?? 5);
    let trend: TrafficTrend = 'STABLE';
    const nextHourVal = curve[(parts.hour + 1) % 24] ?? index;
    if (nextHourVal - index >= 0.8) trend = 'RISING';
    else if (index - nextHourVal >= 0.8) trend = 'FALLING';

    if (ctx.scenario === 'SNOW_TRAFFIC_JAM') {
      index = 9;
      trend = 'RISING';
    } else if (ctx.scenario === 'EVENING_PEAK') {
      index = 8;
      trend = 'FALLING';
    } else if (ctx.scenario === 'BUS_BUNCHING') {
      index = Math.max(index, 6);
    } else if (ctx.scenario === 'NORMAL_MORNING') {
      index = Math.min(Math.max(index, 4), 6);
    }

    const clampedIndex = Math.min(10, Math.max(1, index));
    const forecastRideMin = Math.round(18 + (clampedIndex - 1) * 3.4);
    const updatedAt = ctx.now.toISOString();
    this.lastUpdatedAt = updatedAt;

    return {
      index: clampedIndex,
      trend,
      forecastRideMin,
      source: 'simulator',
      updatedAt,
    };
  }

  status(): ProviderStatusInfo {
    return {
      source: 'simulator',
      configured: true,
      circuitState: 'CLOSED',
      lastUpdatedAt: this.lastUpdatedAt,
    };
  }
}
