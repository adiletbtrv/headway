import {
  toBishkekParts,
  type BusArrival,
  type LiveMapVehicle,
  type ProviderMode,
  type StopConfig,
  type TransportCatalogResponse,
  type TransportCatalogRoute,
  type TransportCatalogStop,
} from '@headway/engine';
import { z } from 'zod';
import { CircuitBreaker } from '../circuit-breaker.js';
import { fetchJson, fillUrlTemplate } from '../http.js';
import type { ITransportProvider, ProviderStatusInfo, TransportContext } from '../types.js';
import { BishkekSimulatorAdapter } from './bishkek-simulator.js';

const LIVE_GPS_CACHE_TTL_MS = 25_000;
const CATALOG_CACHE_TTL_MS = 30 * 60_000;
const MAX_APPROACH_DISTANCE_M = 9_500;
const ROAD_TORTUOSITY_FACTOR = 1.28;

// Curated real Bishkek stops with accurate WGS84 coordinates for the Settings picker.
export const BISHKEK_CATALOG_STOPS: TransportCatalogStop[] = [
  { id: 'cat-ulan-mkr', name: 'Улан микрорайон', district: 'Октябрьский (Улан-2)', lat: 42.8427, lng: 74.6345, routeNumbers: ['105'] },
  { id: 'cat-ulan-akhunbaeva', name: 'Микрорайон Улан (Ахунбаева)', district: 'Октябрьский (Улан-2)', lat: 42.8415, lng: 74.6395, routeNumbers: ['6'] },
  { id: 'cat-technopark', name: 'ТЦ Технопарк', district: 'Октябрьский (Анкара)', lat: 42.8560, lng: 74.6366, routeNumbers: ['5', '7Т', '33', '57', '102'] },
  { id: 'cat-lyceum-18', name: 'Лицей №18 (Анкара)', district: 'Октябрьский (Анкара 87)', lat: 42.8569, lng: 74.6774, routeNumbers: ['5', '6', '7Т', '33', '57', '102', '105'] },
  { id: 'cat-alatoo-uni', name: 'Университет Ала-Тоо (Тунгуч)', district: 'Октябрьский', lat: 42.8559, lng: 74.6808, routeNumbers: ['6', '7Т', '57', '102', '105'] },
  { id: 'cat-akhunbaeva-sov', name: 'Ахунбаева / Советская', district: 'Октябрьский', lat: 42.8427, lng: 74.6097, routeNumbers: ['10', '12', '38', '42', '100'] },
  { id: 'cat-medacademy', name: 'Медакадемия', district: 'Октябрьский', lat: 42.8439, lng: 74.6021, routeNumbers: ['7', '10', '18', '38', '100'] },
  { id: 'cat-6mkr', name: '6-й микрорайон', district: 'Октябрьский', lat: 42.8355, lng: 74.6169, routeNumbers: ['12', '21', '135', '152'] },
  { id: 'cat-tsum', name: 'ЦУМ / Чуй', district: 'Свердловский', lat: 42.8767, lng: 74.6101, routeNumbers: ['8', '12', '17', '21', '38', '42'] },
  { id: 'cat-mossovet', name: 'Моссовет', district: 'Первомайский', lat: 42.8731, lng: 74.6003, routeNumbers: ['10', '17', '18', '100', '152'] },
  { id: 'cat-polytech', name: 'Политех / Манаса', district: 'Ленинский', lat: 42.8451, lng: 74.5875, routeNumbers: ['7', '8', '10', '35', '42'] },
  { id: 'cat-vefa', name: 'Вефа Центр / Советская', district: 'Октябрьский', lat: 42.8573, lng: 74.6096, routeNumbers: ['12', '38', '42', '100'] },
  { id: 'cat-osh-bazaar', name: 'Ошский рынок', district: 'Ленинский', lat: 42.8758, lng: 74.5712, routeNumbers: ['8', '18', '21', '35', '42'] },
  { id: 'cat-alamedin', name: 'Аламедин-1', district: 'Свердловский', lat: 42.8742, lng: 74.6881, routeNumbers: ['11', '17', '38', '135'] },
  { id: 'cat-asambay', name: 'Асанбай / Южная магистраль', district: 'Октябрьский', lat: 42.8237, lng: 74.6309, routeNumbers: ['10', '12', '21', '42'] },
  { id: 'cat-filarmonia', name: 'Филармония / Чуй', district: 'Первомайский', lat: 42.8781, lng: 74.5873, routeNumbers: ['8', '17', '18', '21', '38'] },
];

const EmeriaRouteItemSchema = z.object({
  id: z.union([z.number(), z.string()]),
  route_number: z.union([z.string(), z.number()]),
  status: z.number().optional(),
  type: z.number().optional(),
  type_transport: z.number().optional(),
});

const EmeriaCatalogResponseSchema = z.object({
  success: z.boolean(),
  result: z.array(EmeriaRouteItemSchema),
});

const TwoGisPointSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const TwoGisDeviceSchema = z.object({
  device_id: z.string(),
  route_name: z.union([z.string(), z.number()]),
  direction_id: z.union([z.string(), z.number()]).optional(),
  azimuth: z.number().optional(),
  geometries: z
    .array(
      z.object({
        points: z.array(TwoGisPointSchema),
      })
    )
    .optional(),
  speeds: z
    .array(
      z.object({
        speed: z.number().optional(),
      })
    )
    .optional(),
  load_timestamp: z.number().optional(),
});

const TwoGisEtaResponseSchema = z.object({
  devices: z.array(TwoGisDeviceSchema),
});

const CustomUpstreamVehicleSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  route: z.union([z.string(), z.number()]),
  etaMinutes: z.number().min(0).optional(),
  etaSeconds: z.number().min(0).optional(),
  headwayGapMin: z.number().min(0).nullable().optional(),
});

const CustomUpstreamResponseSchema = z.union([
  z.array(CustomUpstreamVehicleSchema),
  z.object({ arrivals: z.array(CustomUpstreamVehicleSchema) }),
  z.object({ data: z.array(CustomUpstreamVehicleSchema) }),
]);

export interface LiveVehicleTelemetry {
  deviceId: string;
  routeNumber: string;
  directionId: string;
  lat: number;
  lng: number;
  azimuth: number;
  speedMps: number;
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function initialBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function parseEmeriaRoutesCatalog(raw: unknown): TransportCatalogRoute[] {
  const parsed = EmeriaCatalogResponseSchema.parse(raw);
  const seen = new Map<string, TransportCatalogRoute>();

  for (const item of parsed.result) {
    if (item.status !== undefined && item.status !== 1) continue;
    const routeNumber = String(item.route_number).trim();
    if (!routeNumber) continue;

    const transportType: TransportCatalogRoute['transportType'] =
      item.type_transport === 1
        ? 'ELECTROBUS'
        : item.type_transport === 3
          ? 'MINIBUS'
          : 'BUS';

    const dedupeKey = `${transportType}:${routeNumber}`;
    if (!seen.has(dedupeKey)) {
      seen.set(dedupeKey, {
        id: String(item.id),
        routeNumber,
        transportType,
        isSuburban: item.type === 2,
        liveCount: 0,
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) => {
    const numA = parseInt(a.routeNumber, 10);
    const numB = parseInt(b.routeNumber, 10);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    return a.routeNumber.localeCompare(b.routeNumber);
  });
}

export function parseTwoGisLiveDevices(raw: unknown): LiveVehicleTelemetry[] {
  const parsed = TwoGisEtaResponseSchema.parse(raw);
  const out: LiveVehicleTelemetry[] = [];

  for (const dev of parsed.devices) {
    const firstGeom = dev.geometries?.[0];
    const point = firstGeom?.points?.[0];
    if (!point) continue;

    const rawSpeed = dev.speeds?.[0]?.speed ?? 5.8;
    // Clamp commercial urban bus speed (including stops/signals) to 4.2..7.8 m/s (~15..28 km/h).
    const normalizedMps = rawSpeed > 12 ? rawSpeed / 3.6 : rawSpeed;
    const speedMps = Math.min(7.8, Math.max(4.2, normalizedMps));

    out.push({
      deviceId: dev.device_id,
      routeNumber: String(dev.route_name).trim(),
      directionId: String(dev.direction_id ?? '0'),
      lat: point.y,
      lng: point.x,
      azimuth: dev.azimuth ?? 0,
      speedMps,
    });
  }

  return out;
}

export function projectLiveVehiclesToStopArrivals(
  devices: LiveVehicleTelemetry[],
  stops: StopConfig[]
): BusArrival[] {
  const arrivals: BusArrival[] = [];

  for (const stop of stops) {
    const routeSet = new Set(stop.routeNumbers.map((r) => r.trim()));
    const byRoute = new Map<string, { deviceId: string; etaMin: number }[]>();

    for (const dev of devices) {
      if (!routeSet.has(dev.routeNumber)) continue;

      const straightDistM = haversineMeters(dev.lat, dev.lng, stop.lat, stop.lng);
      if (straightDistM > MAX_APPROACH_DISTANCE_M) continue;

      if (straightDistM > 300) {
        const bearingToStop = initialBearingDeg(dev.lat, dev.lng, stop.lat, stop.lng);
        if (angularDiffDeg(dev.azimuth, bearingToStop) > 105) {
          continue;
        }
      }

      const roadDistM = straightDistM * ROAD_TORTUOSITY_FACTOR;
      const etaMin = Math.max(1.0, Math.round((roadDistM / dev.speedMps / 60) * 10) / 10);

      const list = byRoute.get(dev.routeNumber) ?? [];
      list.push({ deviceId: dev.deviceId, etaMin });
      byRoute.set(dev.routeNumber, list);
    }

    for (const [routeNumber, vehicles] of byRoute.entries()) {
      vehicles.sort((a, b) => a.etaMin - b.etaMin);
      vehicles.forEach((veh, index) => {
        const prev = index > 0 ? vehicles[index - 1] : undefined;
        const headwayGapMin =
          prev !== undefined
            ? Math.max(0.5, Math.round((veh.etaMin - prev.etaMin) * 10) / 10)
            : null;
        arrivals.push({
          vehicleKey: `${stop.id}-${routeNumber}-${veh.deviceId}`,
          routeNumber,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: veh.etaMin,
          headwayGapMin,
          isTrailingInBunch: headwayGapMin !== null && headwayGapMin <= 3.5,
          source: 'live',
        });
      });
    }
  }

  return arrivals;
}

function normalizeCustomArrivals(raw: unknown, stop: StopConfig): BusArrival[] {
  const parsed = CustomUpstreamResponseSchema.parse(raw);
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
  emeriaCatalogUrl: string;
  twoGisEtaViewportUrl: string;
  twoGisPublicKey: string;
  fallback?: ITransportProvider;
}

export class MeninShaarymAdapter implements ITransportProvider {
  private readonly breaker = new CircuitBreaker('bishkek-transit');
  private readonly catalogBreaker = new CircuitBreaker('emeria-catalog');
  private readonly fallback: ITransportProvider;

  private liveGpsCache: { devices: LiveVehicleTelemetry[]; fetchedAt: number } | null = null;
  private liveGpsInFlight: Promise<{ devices: LiveVehicleTelemetry[]; fromCache: boolean }> | null = null;
  private catalogCache: { routes: TransportCatalogRoute[]; fetchedAt: number } | null = null;

  private lastSource: BusArrival['source'] = 'simulator';
  private lastUpdatedAt = new Date(0).toISOString();
  private lastLatencyMs = 0;
  private lastLiveVehicleCount = 0;
  private lastDepotMode = false;
  private lastDetail = 'Симулятор Бишкека';

  constructor(private readonly options: MeninShaarymOptions) {
    this.fallback = options.fallback ?? new BishkekSimulatorAdapter();
  }

  private isOffHoursDepot(now: Date): boolean {
    const { minutesOfDay } = toBishkekParts(now);
    return minutesOfDay < 5 * 60 + 30;
  }

  private async fetchLiveBishkekFleet(): Promise<{ devices: LiveVehicleTelemetry[]; fromCache: boolean }> {
    const nowMs = Date.now();
    if (this.liveGpsCache && nowMs - this.liveGpsCache.fetchedAt < LIVE_GPS_CACHE_TTL_MS) {
      return { devices: this.liveGpsCache.devices, fromCache: true };
    }
    if (this.liveGpsInFlight) return this.liveGpsInFlight;

    const url = this.options.twoGisPublicKey
      ? `${this.options.twoGisEtaViewportUrl}?key=${encodeURIComponent(this.options.twoGisPublicKey)}`
      : this.options.twoGisEtaViewportUrl;

    this.liveGpsInFlight = this.breaker
      .exec(async (signal) => {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://2gis.kg',
            Referer: 'https://2gis.kg/',
          },
          body: JSON.stringify({
            viewport: {
              topLeft: { x: 74.48, y: 42.93 },
              bottomRight: { x: 74.72, y: 42.8 },
              zoom: 14,
            },
            type: 'online5',
            immersive: false,
          }),
          signal,
        });
        if (!response.ok) {
          throw new Error(`Transit GPS feed responded HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((raw) => {
        const devices = parseTwoGisLiveDevices(raw);
        this.liveGpsCache = { devices, fetchedAt: Date.now() };
        return { devices, fromCache: false };
      })
      .finally(() => {
        this.liveGpsInFlight = null;
      });

    return this.liveGpsInFlight;
  }

  async getCatalog(): Promise<TransportCatalogResponse> {
    const nowIso = new Date().toISOString();
    let routes: TransportCatalogRoute[] = [];
    let source: TransportCatalogResponse['source'] = 'live';

    const nowMs = Date.now();
    if (this.catalogCache && nowMs - this.catalogCache.fetchedAt < CATALOG_CACHE_TTL_MS) {
      routes = this.catalogCache.routes;
      source = 'cache';
    } else {
      try {
        const raw = await this.catalogBreaker.exec((signal) =>
          fetchJson(this.options.emeriaCatalogUrl, {
            headers: {
              Accept: 'application/json, text/javascript, */*; q=0.01',
              Referer: 'https://e-meria.kg/transport-map',
              'X-Requested-With': 'XMLHttpRequest',
            },
            signal,
          })
        );
        routes = parseEmeriaRoutesCatalog(raw);
        this.catalogCache = { routes, fetchedAt: nowMs };
        source = 'live';
      } catch {
        source = 'simulator';
        routes = [
          { id: '30', routeNumber: '38', transportType: 'BUS', isSuburban: false, liveCount: 0 },
          { id: '973', routeNumber: '42', transportType: 'BUS', isSuburban: false, liveCount: 0 },
          { id: '17', routeNumber: '10', transportType: 'BUS', isSuburban: false, liveCount: 0 },
          { id: '425', routeNumber: '12', transportType: 'BUS', isSuburban: true, liveCount: 0 },
          { id: '25', routeNumber: '21', transportType: 'BUS', isSuburban: false, liveCount: 0 },
          { id: '50', routeNumber: '100', transportType: 'BUS', isSuburban: false, liveCount: 0 },
        ];
      }
    }

    let liveVehiclesOnline = this.lastLiveVehicleCount;
    const liveByRoute = new Map<string, number>();
    try {
      const { devices } = await this.fetchLiveBishkekFleet();
      liveVehiclesOnline = devices.length;
      for (const dev of devices) {
        liveByRoute.set(dev.routeNumber, (liveByRoute.get(dev.routeNumber) ?? 0) + 1);
      }
    } catch {
      // Keep cached live count if GPS feed is momentarily unreachable.
    }

    const enrichedRoutes = routes.map((r) => ({
      ...r,
      liveCount: liveByRoute.get(r.routeNumber) ?? 0,
    }));

    return {
      source,
      updatedAt: nowIso,
      totalRoutes: enrichedRoutes.length,
      liveVehiclesOnline,
      routes: enrichedRoutes,
      stops: BISHKEK_CATALOG_STOPS,
    };
  }

  async getArrivals(ctx: TransportContext): Promise<BusArrival[]> {
    const started = Date.now();
    this.lastDepotMode = this.isOffHoursDepot(ctx.now);

    if (ctx.mode === 'SIMULATOR') {
      const sim = await this.fallback.getArrivals(ctx);
      this.lastSource = 'simulator';
      this.lastUpdatedAt = ctx.now.toISOString();
      this.lastLatencyMs = Date.now() - started;
      this.lastDetail = 'Симулятор Бишкека';
      return sim;
    }

    // Optional explicit custom upstream override via MENIN_SHAARYM_API_URL.
    if (this.options.apiUrl.trim().length > 0) {
      try {
        const customArrivals = await this.breaker.exec(async (signal) => {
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
              return normalizeCustomArrivals(raw, stop);
            })
          );
          return perStop.flat();
        });

        if (customArrivals.length > 0) {
          this.lastSource = 'live';
          this.lastUpdatedAt = ctx.now.toISOString();
          this.lastLatencyMs = Date.now() - started;
          this.lastLiveVehicleCount = customArrivals.length;
          this.lastDetail = `Менин Шаарым: ${customArrivals.length} рейсов`;
          return customArrivals;
        }
      } catch {
        // Continue to built-in live 2GIS GPS feed.
      }
    }

    try {
      const { devices, fromCache } = await this.fetchLiveBishkekFleet();
      this.lastLiveVehicleCount = devices.length;
      this.lastLatencyMs = Date.now() - started;
      this.lastUpdatedAt = ctx.now.toISOString();

      if (devices.length === 0 && this.lastDepotMode) {
        const sim = await this.fallback.getArrivals(ctx);
        this.lastSource = 'simulator';
        this.lastDetail = 'Ночной режим (парки в депо)';
        return sim;
      }

      const liveArrivals = projectLiveVehiclesToStopArrivals(devices, ctx.stops);
      if (liveArrivals.length > 0) {
        this.lastSource = fromCache ? 'cache' : 'live';
        this.lastDetail = `Бишкек GPS: ${devices.length} бортов онлайн`;
        // Supplement stops that have no currently tracked live vehicle so radar stays informative.
        const stopsWithLive = new Set(liveArrivals.map((a) => a.stopId));
        const missingStops = ctx.stops.filter((s) => !stopsWithLive.has(s.id));
        if (missingStops.length > 0) {
          const fallbackRest = await this.fallback.getArrivals({ ...ctx, stops: missingStops });
          return [...liveArrivals, ...fallbackRest];
        }
        return liveArrivals;
      }

      const sim = await this.fallback.getArrivals(ctx);
      this.lastSource = devices.length > 0 ? (fromCache ? 'cache' : 'live') : 'simulator';
      this.lastDetail =
        devices.length > 0
          ? `Бишкек GPS: ${devices.length} бортов онлайн`
          : 'Ночной режим / симулятор';
      return sim;
    } catch {
      const sim = await this.fallback.getArrivals(ctx);
      this.lastSource = 'simulator';
      this.lastUpdatedAt = ctx.now.toISOString();
      this.lastLatencyMs = Date.now() - started;
      this.lastDetail = 'Резервный симулятор';
      return sim;
    }
  }

  getLiveVehicles(
    trackedRoutes: Set<string>,
    stops: StopConfig[],
    mode: ProviderMode
  ): LiveMapVehicle[] {
    const cached = this.liveGpsCache?.devices ?? [];
    if (mode !== 'SIMULATOR' && cached.length > 0) {
      const tracked: LiveMapVehicle[] = [];
      const others: LiveMapVehicle[] = [];
      for (const dev of cached) {
        const isTrackedRoute = trackedRoutes.has(dev.routeNumber);
        const item: LiveMapVehicle = {
          id: dev.deviceId,
          routeNumber: dev.routeNumber,
          lat: dev.lat,
          lng: dev.lng,
          azimuth: Math.round(dev.azimuth),
          speedKmh: Math.round(dev.speedMps * 3.6),
          isTrackedRoute,
        };
        if (isTrackedRoute) tracked.push(item);
        else if (others.length < 40) others.push(item);
      }
      return [...tracked.slice(0, 60), ...others];
    }

    // Fallback marker positions near configured stops when fleet is in depot or simulator mode.
    const t = (Date.now() / 1000) % 120;
    const synthetic: LiveMapVehicle[] = [];
    stops.slice(0, 4).forEach((stop, sIdx) => {
      stop.routeNumbers.slice(0, 2).forEach((route, rIdx) => {
        const progress = ((t + sIdx * 23 + rIdx * 47) % 120) / 120;
        const offsetLat = (0.006 - progress * 0.008) * (stop.direction === 'TO_COLLEGE' ? -1 : 1);
        const offsetLng = (0.012 - progress * 0.016) * (stop.direction === 'TO_COLLEGE' ? -1 : 1);
        synthetic.push({
          id: `sim-${stop.id}-${route}-${rIdx}`,
          routeNumber: route,
          lat: Number((stop.lat + offsetLat).toFixed(5)),
          lng: Number((stop.lng + offsetLng).toFixed(5)),
          azimuth: stop.direction === 'TO_COLLEGE' ? 68 : 248,
          speedKmh: 22,
          isTrackedRoute: true,
        });
      });
    });
    return synthetic;
  }

  status(): ProviderStatusInfo {
    return {
      source: this.lastSource,
      configured: true,
      circuitState: this.breaker.getState(),
      lastUpdatedAt: this.lastUpdatedAt,
      latencyMs: this.lastLatencyMs,
      liveVehicleCount: this.lastLiveVehicleCount,
      depotMode: this.lastDepotMode,
      detail: this.lastDetail,
    };
  }
}
