# External Data Adapters

Headway isolates all external telemetry behind provider interfaces in `apps/api/src/providers/`. Every remote HTTP adapter is wrapped in a `CircuitBreaker` (`apps/api/src/providers/circuit-breaker.ts`):

- **Request timeout**: `3000 ms` (`AbortController`)
- **Failure threshold**: opens after `2` consecutive failures
- **Cooldown**: exponential backoff (`5s -> 10s -> 20s ...` capped at `120s`), probing in `HALF_OPEN` after cooldown expires
- **Fallback**: when `PROVIDER_MODE=AUTO` and a feed is unconfigured or its circuit is open, the adapter falls back to the local simulator/historical model and reports the exact `source` (`live` | `cache` | `simulator`) in `GET /api/v1/commute/snapshot`.

---

## 1. Weather — Open-Meteo (Live Out of the Box)

- **File**: `apps/api/src/providers/weather/open-meteo.ts`
- **Auth**: None required
- **Coordinates**: `BISHKEK_LAT=42.8746`, `BISHKEK_LON=74.5698`
- **Cache**: 15-minute in-memory TTL (`source: "cache"` on cache hits, `source: "live"` on fresh fetches)

Open-Meteo WMO codes map directly to `CLEAR`, `CLOUDY`, `RAIN`, `SNOW`, and `ICE` for walk-speed multipliers and weather buffers.

---

## 2. Public Transit — Menin Shaarym (`ITransportProvider`)

- **File**: `apps/api/src/providers/transport/menin-shaarym.ts`
- **Fallback**: `BishkekSimulatorAdapter` (`apps/api/src/providers/transport/bishkek-simulator.ts`)

### Environment Variables

```env
MENIN_SHAARYM_API_URL="https://transit.example.kg/v1/stops/{stopId}/arrivals?lat={lat}&lng={lng}&dir={direction}"
MENIN_SHAARYM_API_KEY="Bearer your-token"
MENIN_SHAARYM_AUTH_HEADER="Authorization"
```

Supported URL template placeholders: `{stopId}`, `{lat}`, `{lng}`, `{direction}`.

### Accepted JSON Response Shapes

The adapter validates upstream responses with Zod and accepts a top-level array, `{ "arrivals": [...] }`, or `{ "data": [...] }`:

```json
{
  "arrivals": [
    {
      "id": "bus-42-108",
      "route": "42",
      "etaMinutes": 7.5,
      "headwayGapMin": 14.2
    },
    {
      "id": "bus-38-204",
      "route": "38",
      "etaSeconds": 600
    }
  ]
}
```

- Either `etaMinutes` or `etaSeconds` may be provided.
- If `headwayGapMin` is omitted, the adapter computes separation between consecutive vehicles on the same route automatically and flags vehicles with `headwayGapMin <= 3.5` as trailing buses.

---

## 3. Road Congestion — 2GIS Traffic (`ITrafficProvider`)

- **File**: `apps/api/src/providers/traffic/twogis-traffic.ts`
- **Fallback**: `HistoricalTrafficAdapter` (`apps/api/src/providers/traffic/historical-traffic.ts`, backed by Prisma `TrafficSnapshot` rows)

### Environment Variables

```env
TWOGIS_TRAFFIC_API_URL="https://traffic.example.kg/v1/index?lat={lat}&lon={lon}&key={key}"
TWOGIS_API_KEY="your-2gis-key"
```

Supported URL template placeholders: `{lat}`, `{lon}`, `{key}`. If `{key}` is not present in the URL template, `TWOGIS_API_KEY` is sent in the `X-API-Key` request header.

### Accepted JSON Response Shape

```json
{
  "index": 7,
  "durationMinutes": 36,
  "trend": "RISING"
}
```

- `level` is accepted as an alias for `index` (`1..10`).
- `durationSeconds` is accepted as an alias for `durationMinutes`.
- `trend` is optional (`FALLING` | `STABLE` | `RISING`, defaulting to `STABLE`).
