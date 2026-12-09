import type { PrismaClient } from '@prisma/client';
import type { Env } from '../config/env.js';
import { HistoricalTrafficAdapter } from './traffic/historical-traffic.js';
import { TwoGisTrafficAdapter } from './traffic/twogis-traffic.js';
import { BishkekSimulatorAdapter } from './transport/bishkek-simulator.js';
import { MeninShaarymAdapter } from './transport/menin-shaarym.js';
import type { ITrafficProvider, ITransportProvider, IWeatherProvider } from './types.js';
import { OpenMeteoWeatherAdapter } from './weather/open-meteo.js';

export interface ProviderRegistry {
  weather: IWeatherProvider;
  transport: ITransportProvider;
  traffic: ITrafficProvider;
}

export function createProviders(env: Env, db: PrismaClient): ProviderRegistry {
  const weather = new OpenMeteoWeatherAdapter(env.BISHKEK_LAT, env.BISHKEK_LON);
  const simulator = new BishkekSimulatorAdapter();
  const transport = new MeninShaarymAdapter({
    apiUrl: env.MENIN_SHAARYM_API_URL,
    apiKey: env.MENIN_SHAARYM_API_KEY,
    authHeader: env.MENIN_SHAARYM_AUTH_HEADER,
    emeriaCatalogUrl: env.EMERIA_CATALOG_URL,
    twoGisEtaViewportUrl: env.TWOGIS_ETA_VIEWPORT_URL,
    twoGisPublicKey: env.TWOGIS_PUBLIC_KEY,
    fallback: simulator,
  });
  const historicalTraffic = new HistoricalTrafficAdapter(db);
  const traffic = new TwoGisTrafficAdapter({
    apiUrl: env.TWOGIS_TRAFFIC_API_URL,
    apiKey: env.TWOGIS_API_KEY,
    jamScoresUrl: env.TWOGIS_JAM_SCORES_URL,
    osrmRouteUrl: env.OSRM_ROUTE_URL,
    lat: env.BISHKEK_LAT,
    lon: env.BISHKEK_LON,
    fallback: historicalTraffic,
  });

  return { weather, transport, traffic };
}
