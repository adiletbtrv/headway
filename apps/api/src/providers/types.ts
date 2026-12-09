import type {
  BusArrival,
  DataSource,
  ProviderMode,
  SimulatorScenario,
  StopConfig,
  TrafficSnapshot,
  WeatherSnapshot,
} from '@headway/engine';
import type { CircuitState } from './circuit-breaker.js';

export interface ProviderContext {
  now: Date;
  mode: ProviderMode;
  scenario: SimulatorScenario;
}

export interface ProviderStatusInfo {
  source: DataSource;
  configured: boolean;
  circuitState: CircuitState;
  lastUpdatedAt: string;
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
  status(): ProviderStatusInfo;
}

export interface ITrafficProvider {
  getTraffic(ctx: ProviderContext): Promise<TrafficSnapshot>;
  getHourlyCurve(dayOfWeek: number): Promise<Record<number, number>>;
  status(): ProviderStatusInfo;
}
