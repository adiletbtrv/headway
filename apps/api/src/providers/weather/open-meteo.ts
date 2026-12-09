import type { WeatherCondition, WeatherSnapshot } from '@headway/engine';
import { z } from 'zod';
import { CircuitBreaker } from '../circuit-breaker.js';
import { fetchJson } from '../http.js';
import type { IWeatherProvider, ProviderContext, ProviderStatusInfo } from '../types.js';

const CACHE_TTL_MS = 15 * 60 * 1000;

const OpenMeteoResponseSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    precipitation: z.number(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
  }),
});

interface WeatherDescription {
  condition: WeatherCondition;
  descriptionRu: string;
  isSnowOrIce: boolean;
}

// WMO weather interpretation codes as documented by Open-Meteo.
export function describeWeatherCode(code: number): WeatherDescription {
  if ([56, 57, 66, 67].includes(code)) {
    return { condition: 'ICE', descriptionRu: 'Гололёд', isSnowOrIce: true };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'SNOW', descriptionRu: 'Снег', isSnowOrIce: true };
  }
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82) || code >= 95) {
    return { condition: 'RAIN', descriptionRu: 'Дождь', isSnowOrIce: false };
  }
  if (code === 0 || code === 1) {
    return { condition: 'CLEAR', descriptionRu: 'Ясно', isSnowOrIce: false };
  }
  return { condition: 'CLOUDY', descriptionRu: 'Облачно', isSnowOrIce: false };
}

function simulatedWeather(ctx: ProviderContext): WeatherSnapshot {
  const updatedAt = ctx.now.toISOString();
  if (ctx.scenario === 'SNOW_TRAFFIC_JAM') {
    return {
      tempC: -4,
      precipitationMm: 1.4,
      windKmh: 14,
      isSnowOrIce: true,
      condition: 'SNOW',
      descriptionRu: 'Снег',
      source: 'simulator',
      updatedAt,
    };
  }
  return {
    tempC: 8,
    precipitationMm: 0,
    windKmh: 6,
    isSnowOrIce: false,
    condition: 'CLEAR',
    descriptionRu: 'Ясно',
    source: 'simulator',
    updatedAt,
  };
}

export class OpenMeteoWeatherAdapter implements IWeatherProvider {
  private readonly breaker = new CircuitBreaker('open-meteo');
  private cached: { value: WeatherSnapshot; fetchedAt: number } | null = null;
  private inFlight: Promise<WeatherSnapshot> | null = null;
  private lastSource: WeatherSnapshot['source'] = 'simulator';
  private lastUpdatedAt = new Date(0).toISOString();
  private lastLatencyMs = 0;
  private lastDetail = 'Open-Meteo';

  constructor(
    private readonly lat: number,
    private readonly lon: number
  ) {}

  async getWeather(ctx: ProviderContext): Promise<WeatherSnapshot> {
    if (ctx.mode === 'SIMULATOR' || ctx.scenario === 'SNOW_TRAFFIC_JAM') {
      return this.track(simulatedWeather(ctx), 0);
    }

    const now = Date.now();
    if (this.cached && now - this.cached.fetchedAt < CACHE_TTL_MS) {
      return this.track({ ...this.cached.value, source: 'cache' }, 0);
    }

    const started = Date.now();
    try {
      if (!this.inFlight) {
        this.inFlight = this.fetchLive(ctx.now)
          .then((fresh) => {
            this.cached = { value: fresh, fetchedAt: Date.now() };
            return fresh;
          })
          .finally(() => {
            this.inFlight = null;
          });
      }
      const fresh = await this.inFlight;
      return this.track(fresh, Date.now() - started);
    } catch {
      if (this.cached) {
        return this.track({ ...this.cached.value, source: 'cache' }, Date.now() - started);
      }
      return this.track(simulatedWeather(ctx), Date.now() - started);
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

  private async fetchLive(now: Date): Promise<WeatherSnapshot> {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      `?latitude=${this.lat}&longitude=${this.lon}` +
      '&current=temperature_2m,precipitation,weather_code,wind_speed_10m' +
      '&timezone=Asia%2FBishkek';

    const raw = await this.breaker.exec((signal) => fetchJson(url, { signal }));
    const parsed = OpenMeteoResponseSchema.parse(raw);
    const description = describeWeatherCode(parsed.current.weather_code);

    return {
      tempC: Math.round(parsed.current.temperature_2m),
      precipitationMm: parsed.current.precipitation,
      windKmh: Math.round(parsed.current.wind_speed_10m),
      isSnowOrIce: description.isSnowOrIce,
      condition: description.condition,
      descriptionRu: description.descriptionRu,
      source: 'live',
      updatedAt: now.toISOString(),
    };
  }

  private track(snapshot: WeatherSnapshot, latencyMs: number): WeatherSnapshot {
    this.lastSource = snapshot.source;
    this.lastUpdatedAt = snapshot.updatedAt;
    this.lastLatencyMs = latencyMs;
    this.lastDetail = `${snapshot.tempC > 0 ? '+' : ''}${snapshot.tempC}°C · ${snapshot.descriptionRu}`;
    return snapshot;
  }
}
