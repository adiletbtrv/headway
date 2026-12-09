import type { BusArrival, StopConfig } from '@headway/engine';
import { z } from 'zod';
import { CircuitBreaker } from '../circuit-breaker.js';
import { fetchJson, fillUrlTemplate } from '../http.js';
import type { ITransportProvider, ProviderStatusInfo, TransportContext } from '../types.js';
import { BishkekSimulatorAdapter } from './bishkek-simulator.js';

const UpstreamVehicleSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  route: z.union([z.string(), z.number()]),
  etaMinutes: z.number().min(0).optional(),
  etaSeconds: z.number().min(0).optional(),
  headwayGapMin: z.number().min(0).nullable().optional(),
});

const UpstreamResponseSchema = z.union([
  z.array(UpstreamVehicleSchema),
  z.object({ arrivals: z.array(UpstreamVehicleSchema) }),
  z.object({ data: z.array(UpstreamVehicleSchema) }),
]);

function normalizeArrivals(raw: unknown, stop: StopConfig): BusArrival[] {
  const parsed = UpstreamResponseSchema.parse(raw);
  const items = Array.isArray(parsed)
    ? parsed
    : 'arrivals' in parsed
      ? parsed.arrivals
      : parsed.data;

  const grouped = new Map<string, { id: string; etaMin: number; gap: number | null }[]>();
  for (const [idx, item] of items.entries()) {
    const route = String(item.route);
    if (stop.routeNumbers.length > 0 && !stop.routeNumbers.includes(route)) continue;
    const etaMin =
      item.etaMinutes !== undefined
        ? item.etaMinutes
        : item.etaSeconds !== undefined
          ? Math.round((item.etaSeconds / 60) * 10) / 10
          : 0;
    const list = grouped.get(route) ?? [];
    list.push({
      id: item.id !== undefined ? String(item.id) : `${stop.id}-${route}-${idx}`,
      etaMin,
      gap: item.headwayGapMin ?? null,
    });
    grouped.set(route, list);
  }

  const result: BusArrival[] = [];
  for (const [route, vehicles] of grouped.entries()) {
    vehicles.sort((a, b) => a.etaMin - b.etaMin);
    vehicles.forEach((veh, index) => {
      const prev = index > 0 ? vehicles[index - 1] : undefined;
      const computedGap =
        veh.gap !== null
          ? veh.gap
          : prev !== undefined
            ? Math.max(0.5, Math.round((veh.etaMin - prev.etaMin) * 10) / 10)
            : null;
      result.push({
        vehicleKey: `${stop.id}-${route}-${veh.id}`,
        routeNumber: route,
        stopId: stop.id,
        direction: stop.direction,
        etaMinutes: veh.etaMin,
        headwayGapMin: computedGap,
        isTrailingInBunch: computedGap !== null && computedGap <= 3.5,
        source: 'live',
      });
    });
  }

  return result;
}

export interface MeninShaarymOptions {
  apiUrl: string;
  apiKey: string;
  authHeader: string;
  fallback?: ITransportProvider;
}

export class MeninShaarymAdapter implements ITransportProvider {
  private readonly breaker = new CircuitBreaker('menin-shaarym');
  private readonly fallback: ITransportProvider;
  private lastSource: BusArrival['source'] = 'simulator';
  private lastUpdatedAt = new Date(0).toISOString();

  constructor(private readonly options: MeninShaarymOptions) {
    this.fallback = options.fallback ?? new BishkekSimulatorAdapter();
  }

  private get isConfigured(): boolean {
    return this.options.apiUrl.trim().length > 0;
  }

  async getArrivals(ctx: TransportContext): Promise<BusArrival[]> {
    if (ctx.mode === 'SIMULATOR' || !this.isConfigured) {
      const sim = await this.fallback.getArrivals(ctx);
      this.lastSource = 'simulator';
      this.lastUpdatedAt = ctx.now.toISOString();
      return sim;
    }

    try {
      const liveArrivals = await this.breaker.exec(async (signal) => {
        const headers: Record<string, string> = {};
        if (this.options.apiKey) {
          headers[this.options.authHeader || 'Authorization'] = this.options.apiKey;
        }

        const perStop = await Promise.all(
          ctx.stops.map(async (stop) => {
            const url = fillUrlTemplate(this.options.apiUrl, {
              stopId: stop.id,
              lat: stop.lat,
              lng: stop.lng,
              direction: stop.direction,
            });
            const raw = await fetchJson(url, { headers, signal });
            return normalizeArrivals(raw, stop);
          })
        );
        return perStop.flat();
      });

      if (liveArrivals.length === 0) {
        throw new Error('Upstream transit feed returned zero arrivals');
      }

      this.lastSource = 'live';
      this.lastUpdatedAt = ctx.now.toISOString();
      return liveArrivals;
    } catch {
      const sim = await this.fallback.getArrivals(ctx);
      this.lastSource = 'simulator';
      this.lastUpdatedAt = ctx.now.toISOString();
      return sim;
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
