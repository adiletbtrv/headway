import type {
  BusArrival,
  DataSource,
  LiveMapVehicle,
  ProviderMode,
  SimulatorScenario,
  StopConfig,
  TrafficSnapshot,
  TransportCatalogResponse,
  WeatherSnapshot,
} from '@headway/engine';
import type { CircuitState } from './circuit-breaker.js';

export interface ProviderContext {
  now: Date;
  mode: ProviderMode;
  scenario: SimulatorScenario;
  originCoords?: { lat: number; lng: number };
  destCoords?: { lat: number; lng: number };
}

export interface ProviderStatusInfo {
  source: DataSource;
  configured: boolean;
  circuitState: CircuitState;
  lastUpdatedAt: string;
  latencyMs?: number;
  liveVehicleCount?: number;
  depotMode?: boolean;
  detail?: string;
}

export interface IWeatherProvider {
  getWeather(ctx: ProviderContext): Promise<WeatherSnapshot>;
  status(): ProviderStatusInfo;
}

export interface TransportContext extends ProviderContext {
  stops: StopConfig[];
}

export interface ITransportProvider {
  getArrivals(ctx: TransportContext): Promise<BusArrival[]>;
  getLiveVehicles?: (trackedRoutes: Set<string>, stops: StopConfig[], mode: ProviderMode) => LiveMapVehicle[];
  getCatalog?: () => Promise<TransportCatalogResponse>;
  status(): ProviderStatusInfo;
}

export interface ITrafficProvider {
  getTraffic(ctx: ProviderContext): Promise<TrafficSnapshot>;
  getHourlyCurve(dayOfWeek: number): Promise<Record<number, number>>;
  status(): ProviderStatusInfo;
}
