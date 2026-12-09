# Headway

Personal daily commute autopilot for Bishkek, Kyrgyzstan, built as a Telegram Mini App, grammY Telegram Bot, and TypeScript API.

Headway combines weather telemetry, road congestion forecasts, bus arrival intervals, personal class schedules, modular morning routines, and 1-tap crowding feedback into a single decision for each phase of the day:

- **Evening (`NIGHT_PREP`)**: Reverse-calculates tomorrow's alarm and door-exit time from the first class, enabled morning routine modules, traffic forecast, and weather buffer.
- **Morning (`MORNING_COUNTDOWN`)**: Live door-exit countdown, top-ranked stop and bus (preferring trailing vehicles in a bunching pair), and one-tap `+5 / +10 / +15 min` delay recalculation.
- **In-transit (`ON_THE_WAY`)**: Step-by-step timeline, instant Plan B skip to the next viable bus or Yandex Go deep-link, and 1-tap crowding feedback on arrival.
- **Post-class (`AT_COLLEGE_EXIT`)**: Evaluates 15-minute departure windows over the next 2.5 hours against Bishkek's hourly traffic profile to decide whether leaving now or waiting saves time and crowding.

## Monorepo Architecture

```text
.
├── packages/
│   └── engine/           # Pure deterministic commute math, Zod contracts, Vitest suite
├── apps/
│   ├── api/              # Fastify v5, Prisma (SQLite locally / Postgres-ready), grammY bot, node-cron
│   └── web/              # React 19, Vite, Tailwind CSS v4, Motion, TanStack Query v5, Zustand
└── docs/
    └── ADAPTERS.md       # External feed contracts (Open-Meteo, Menin Shaarym, 2GIS)
```

### Core Engine (`@headway/engine`)

- **Reverse Wake-Up Calculator**: Subtracts campus walk, early arrival margin, forecast ride time, precipitation/frost buffers (`+8m` rain/snow, `+5m` ice or `<= -5°C`), wait time, weather-adjusted walk time (`1.15x` rain, `1.25x` snow/ice), and enabled routine modules.
- **Headway Gap Crowding Model (`0..100`)**: Weighted combination of headway separation from the preceding vehicle (50%), exponentially recency-weighted personal feedback with a 14-day half-life (30%), and Bishkek peak-hour + weather load (20%).
- **Composite `(Stop, Bus)` Scoring**: Ranks options by door-to-door duration, crowding penalty, miss-risk penalty, lateness penalty, and multi-route stop bonus, emitting a structured reason code and Russian summary.
- **Post-Class Departure Optimizer**: Scales historical hourly Bishkek traffic curves by the live anomaly ratio (`currentIndex / historicalIndexForCurrentHour`) across 11 slots (`0..150 min`).

## Quick Start

Requirements: **Node.js 22+**, **pnpm 10+**.

```bash
pnpm install
cp .env.example .env
pnpm db:setup
pnpm dev
```

- Web Mini App: `http://localhost:5173` (proxying `/api` to Fastify)
- API Server: `http://localhost:3001` (health check at `GET /health`)

When `TELEGRAM_BOT_TOKEN` is left blank in `.env`, the API and cron collector start normally while grammY polling is skipped. Local browser testing works immediately via `DEV_AUTH_BYPASS=true` (automatically disabled when `NODE_ENV=production`).

## Scripts

```bash
pnpm dev           # Run API (3001) and Web (5173) concurrently
pnpm db:setup      # Prisma generate, db push, and idempotent Bishkek seed
pnpm typecheck     # Strict TypeScript checks across engine, api, and web
pnpm test          # Vitest suites for @headway/engine and @headway/api
pnpm build         # Production builds for all workspace packages
```

## Environment Variables

See [`.env.example`](.env.example) for the complete list:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLite path locally (`file:./dev.db`) or PostgreSQL/Supabase connection string |
| `TELEGRAM_BOT_TOKEN` | BotFather token for grammY bot polling and `X-Telegram-Init-Data` HMAC verification |
| `TELEGRAM_WEBAPP_URL` | Public HTTPS URL of the deployed Mini App (e.g., Vercel) |
| `DEV_AUTH_BYPASS` | Enables local dev user `DEV_TELEGRAM_USER_ID` outside production |
| `PROVIDER_MODE` | `AUTO` (live feeds with circuit-breaker fallback) or `SIMULATOR` |
| `MENIN_SHAARYM_API_URL` | Optional live Bishkek transit arrivals endpoint |
| `TWOGIS_TRAFFIC_API_URL` | Optional live 2GIS traffic endpoint |

For exact upstream request/response formats and circuit breaker behavior, see [`docs/ADAPTERS.md`](docs/ADAPTERS.md).

## Deployment

- **Frontend (`apps/web`)**: Ready for Vercel (`apps/web/vercel.json`). Set `VITE_API_URL` to your deployed API origin + `/api`.
- **Backend + Bot (`apps/api`)**: Ready for Railway (`apps/api/Dockerfile` and `apps/api/railway.toml`). For Supabase/PostgreSQL, change `provider = "postgresql"` in `apps/api/prisma/schema.prisma` and supply `DATABASE_URL`.
