<h1>
  <img src="docs/assets/headway-logo.svg" alt="Headway" width="36" height="36" align="center" />
  &nbsp;Headway
</h1>

Personal daily commute autopilot for Bishkek, Kyrgyzstan — built as a Telegram Mini App, grammY Telegram Bot, and TypeScript API backed by Supabase PostgreSQL and deployed full-stack on Vercel.

Headway combines live weather (`Open-Meteo`), live Bishkek traffic congestion (`2GIS` + `OSRM`), live municipal bus GPS (`2GIS ETA` + `e-meria.kg` route catalog), a dark OLED transit map (`Leaflet` + `OpenStreetMap`), personal class schedules, morning prep modules, and 1-tap crowding feedback into a single decision for each part of the day:

- **Today (`Сегодня`)**: Clear primary action for the current phase (evening alarm, morning door-exit countdown, active ride tracker, post-class departure advice, or day-off one-off calculator), an interactive live map preview, and a 3-row journey summary (bus, traffic, weather budget).
- **Live Map (`Карта`)**: Interactive dark OLED Bishkek map showing live moving buses with heading arrows, route filters, home/college/stop pins, distance/ETA on tap, and 1-tap Telegram arrival reminders.
- **Road Home (`Дорога`)**: Evaluates 15-minute departure slots against Bishkek's hourly traffic profile to show whether leaving now or waiting saves time and crowding, with 1-tap Telegram reminders.
- **Profile (`Профиль`)**: Address search and tap-on-map pin picker for Home and College (`/api/v1/geocode`), real-time weekly schedule editor, morning prep timers, per-direction stops, and Telegram reminder timing.

## Monorepo Architecture

```text
.
├── api/
│   └── index.mjs         # Vercel Serverless entry forwarding /api/* to Fastify
├── packages/
│   └── engine/           # Pure deterministic commute math, Zod contracts, Vitest suite
├── apps/
│   ├── api/              # Fastify v5, Prisma (PostgreSQL / Supabase), grammY bot (webhook + polling)
│   └── web/              # React 19, Vite, Tailwind CSS v4, Leaflet, Motion, TanStack Query v5, Zustand
├── docs/
│   └── ADAPTERS.md       # Live Bishkek feed endpoints, caching policy, geocoding and fallback chains
└── vercel.json           # Single-domain Full Vercel routing + serverless function packaging
```

## Production Architecture

- **Frontend + API (Single Domain on Vercel)**: `apps/web` static bundle served from `/` and `apps/api` Fastify handlers served from `/api/*` via `api/index.mjs` (zero cross-origin latency, `leaflet` code-split into its own vendor chunk).
- **Database (Supabase PostgreSQL)**: Prisma connected via Supavisor Transaction Pooler (`port 6543`, `?pgbouncer=true&connection_limit=1&sslmode=require`) with dedicated least-privilege role `headway_app` and Row Level Security enabled on all public tables.
- **Telegram Bot (Serverless Webhook)**: `POST /api/v1/telegram/webhook` verified with `X-Telegram-Bot-Api-Secret-Token` (`crypto.timingSafeEqual`), HTML-formatted messages, and commands `/start`, `/now`, `/tomorrow`, `/home`, `/settings`, `/help`.
- **Scheduled Jobs (Supabase `pg_cron` + `pg_net`)**:
  - `headway-traffic-snapshot` (`*/10 * * * *`): calls `POST /api/v1/cron/traffic-snapshot` with `CRON_SECRET`.
  - `headway-commute-dispatch` (`* 0-17 * * *`, 06:00–23:59 Bishkek): calls `POST /api/v1/cron/dispatch` with `CRON_SECRET` to deliver scheduled reminders, evening check-ins, and post-class exit prompts.

## Local Development

Requirements: **Node.js 22+**, **pnpm 10+**.

```bash
pnpm install
cp .env.example .env
# Set DATABASE_URL and DIRECT_URL in .env
pnpm db:setup
pnpm dev
```

- Web Mini App: `http://localhost:5173` (proxying `/api` to Fastify)
- API Server: `http://localhost:3001` (`GET /api/v1/health`)

When `TELEGRAM_BOT_TOKEN` is left blank in `.env`, the local API starts without grammY polling. Local browser testing uses `DEV_AUTH_BYPASS=true`, which is automatically disabled when `NODE_ENV=production`.

## Scripts

```bash
pnpm dev           # Run API (3001) and Web (5173) concurrently
pnpm db:setup      # Prisma generate, db push, and idempotent Bishkek seed
pnpm typecheck     # Strict TypeScript checks across engine, api, and web
pnpm test          # Vitest suites for @headway/engine and @headway/api
pnpm build         # Production builds for all workspace packages
```

## Environment Variables

See [`.env.example`](.env.example) and [`docs/ADAPTERS.md`](docs/ADAPTERS.md) for all configuration keys (`DATABASE_URL`, `DIRECT_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBAPP_URL`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `EMERIA_CATALOG_URL`, `TWOGIS_ETA_VIEWPORT_URL`, `TWOGIS_JAM_SCORES_URL`, `OSRM_ROUTE_URL`).

## License

[MIT](LICENSE)
