# External Data Adapters

Headway isolates all external telemetry behind provider interfaces in `apps/api/src/providers/`. Every remote HTTP adapter is wrapped in a `CircuitBreaker` (`apps/api/src/providers/circuit-breaker.ts`):

- **Request timeout**: `3000 ms` (`AbortController`)
- **Failure threshold**: opens after `2` consecutive failures
- **Cooldown**: exponential backoff (`5s -> 10s -> 20s ...` capped at `120s`), probing in `HALF_OPEN` after cooldown expires
- **Provenance**: every response reports `source` (`live` | `cache` | `simulator`), `latencyMs`, `circuitState`, and telemetry metadata (`liveVehicleCount`, `depotMode`, `detail`).

---

## 1. Weather — Open-Meteo (Live)

- **Adapter**: `apps/api/src/providers/weather/open-meteo.ts`
- **Endpoint**: `GET https://api.open-meteo.com/v1/forecast?latitude=42.8746&longitude=74.5698&current=temperature_2m,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FBishkek`
- **Auth**: None required
- **Cache TTL**: `15 minutes` in-memory with in-flight request coalescing
- **Mapping**: WMO weather codes map directly to `CLEAR`, `CLOUDY`, `RAIN`, `SNOW`, and `ICE` for walk-speed multipliers and weather buffers (`+8m` precipitation, `+5m` frost/ice).

---

## 2. Public Transit — Bishkek Live GPS & e-meria.kg Catalog (`ITransportProvider`)

- **Adapter**: `apps/api/src/providers/transport/menin-shaarym.ts`
- **Fallback**: `BishkekSimulatorAdapter` (`apps/api/src/providers/transport/bishkek-simulator.ts`)

### Live Endpoints

1. **Bishkek Routes Catalog (`e-meria.kg`)**:
   - `GET https://e-meria.kg/getRoutesNumbersList`
   - Public JSON returning active municipal buses, electrobuses, minibuses, and suburban routes (`id`, `route_number`, `type`, `type_transport`, `status`).
   - Cached server-side for `30 minutes` and exposed via `GET /api/v1/transport/catalog` for the in-app stop picker.
   - Note: `POST https://e-meria.kg/transport-map/markers` requires an interactive verification token (`403` server-side), so Headway does not call it and sources live vehicle GPS from the 2GIS public transport ETA feed instead.

2. **Live Bishkek Vehicle GPS Telemetry (`2GIS ETA API`)**:
   - `POST https://eta.api.2gis.ru/v3/points/viewport?key={TWOGIS_PUBLIC_KEY}`
   - Request body:
     ```json
     {
       "viewport": {
         "topLeft": { "x": 74.48, "y": 42.93 },
         "bottomRight": { "x": 74.72, "y": 42.80 },
         "zoom": 14
       },
       "type": "online5",
       "immersive": false
     }
     ```
   - Returns active Bishkek vehicles (`device_id`, `route_name`, `direction_id`, `azimuth`, `geometries[].points`, `speeds[].speed`, `load_timestamp`).
   - Cached server-side for `25 seconds` with in-flight request coalescing.
   - Projects approaching vehicles onto each user `StopConfig` using Haversine distance (`1.28x` urban road factor), filters out opposite-direction vehicles via bearing alignment (`±105°`), computes realistic commercial bus ETA, and derives real **Headway Gap** between consecutive vehicles on the same route.
   - Exposes normalized live map markers (`liveVehicles` in `GET /api/v1/commute/snapshot`) for the interactive Leaflet map (`LiveTransitMap.tsx`).
   - Between `00:00` and `05:30` Bishkek time (when municipal buses are parked in depots), the adapter flags `depotMode: true` cleanly.

3. **Optional Custom Override**:
   - Set `MENIN_SHAARYM_API_URL` (supporting `{stopId}`, `{lat}`, `{lng}`, `{direction}` placeholders), `MENIN_SHAARYM_API_KEY`, and `MENIN_SHAARYM_AUTH_HEADER` to route arrival lookups to a custom feed first.

---

## 3. Road Congestion & Corridor Duration — 2GIS + OSRM (`ITrafficProvider`)

- **Adapter**: `apps/api/src/providers/traffic/twogis-traffic.ts`
- **Fallback Chain (3 Tiers)**:
  1. **Tier 1 (Live Traffic Index)**: `GET https://jam.api.2gis.com/scores?view=74.297,42.988,74.811,42.758&z=11`
     - Response: `{"projects":[{"name":"bishkek","score":4,"fetch_radius":5000}]}`
     - Cached server-side for `5 minutes` with in-flight request coalescing.
  2. **Tier 2 (Live Corridor Road Distance & Free-Flow Duration)**: `GET https://router.project-osrm.org/route/v1/driving/{homeLng},{homeLat};{collegeLng},{collegeLat}?overview=false`
     - Cached server-side for `30 minutes` with in-flight request coalescing.
     - Free-flow car duration is scaled by urban bus dwell overhead (`1.65x`) and the live 2GIS congestion score (`1..10`).
  3. **Tier 3 (Historical Fallback)**: `HistoricalTrafficAdapter` backed by Supabase `TrafficSnapshot` hourly aggregates collected every 10 minutes via `pg_cron` (cached `15 minutes` in memory per weekday).

---

## 4. Bishkek Address Geocoding & Dark Map Tiles

- **Address Search (`GET /api/v1/geocode?q=...`)**: Combines curated Bishkek landmarks with OpenStreetMap Nominatim bounded to the Bishkek metropolitan box (`viewbox=74.45,42.96,74.75,42.78&bounded=1&countrycodes=kg&accept-language=ru`) with a 3-second abort timeout.
- **Map Tiles**: `LiveTransitMap.tsx` and `PlaceMapPicker.tsx` render free OpenStreetMap raster tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) with a CSS dark-OLED filter (`.headway-dark-map .leaflet-tile-pane`) requiring no API key.
