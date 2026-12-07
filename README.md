# Coinance Exchange

Institutional-grade multi-asset crypto, metals, forex, and perpetual futures trading platform built with React 18, Vite 7, Capacitor 6 (Android & iOS), a zero-dependency Node 24 TypeScript backend, PostgreSQL 16 / Supabase, and Redis 7.

---

## Architecture Overview

```text
+-----------------------------------------------------------------------------+
|                        Clients (Web / PWA / Native)                         |
|  * Web & PWA: React 18 + TypeScript + Vite 7 + Tailwind CSS + Lightweight   |
|    Charts + Dedicated Web Worker MarketStore (src/realtime/)                |
|  * Native Mobile: Capacitor 6 (in.coinance.exchange) for Android & iOS      |
+--------------------------------------+--------------------------------------+
                                       | HTTPS / WSS (RFC 6455)
                                       v
+-----------------------------------------------------------------------------+
|                Node 24 Backend & Gateway (backend/src/server.ts)            |
|  * Auth Service: HS256 JWT, refresh token rotation, OTP rate-limiter        |
|  * Matching & Risk Engine: Idempotent Spot & Perpetual Futures matching,    |
|    Cross/Isolated margin, Liquidation, ADL, and Circuit Breaker             |
|  * Market Data Gateway: Redis RESP3 / LocalPubSub fan-out + Binance/OKX,    |
|    Forex & Metals upstream adapters                                         |
|  * P2P Escrow Service: 15-min INR/USD escrow state machine & arbitration    |
|  * Static Hosting & Health: Serves Vite dist/, /downloads/*, and /healthz   |
+---------------------+-----------------------------------+-------------------+
                      |                                   |
                      v                                   v
      +-------------------------------+   +-------------------------------+
      |   PostgreSQL 16 / Supabase    |   |            Redis 7            |
      |  * infra/schema.sql (v2)      |   |  * RESP3 Pub/Sub ticker &     |
      |  * supabase/migrations/       |   |    orderbook fan-out          |
      |  * Double-entry ledger + RLS  |   |  * Rate-limit & session state |
      +-------------------------------+   +-------------------------------+
```

---

## Multi-Asset Catalog & Trading Features

### Multi-Asset Catalog (`52` Instruments across `5` Categories)

Defined in [`src/data/coins.ts`](src/data/coins.ts) and mirrored in `public.instruments` (`infra/schema.sql`):

| Category | Asset Class | Count | Representative Symbols | Max Leverage |
| --- | --- | ---: | --- | --- |
| **Crypto Major** | `crypto` | 5 | `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `XRPUSDT` | up to 125x |
| **Crypto Minor** | `crypto` | 22 | `PEPEUSDT`, `SUIUSDT`, `LINKUSDT`, `AVAXUSDT`, `DOGEUSDT`, `TAOUSDT`, `INJUSDT`, `ARB`/`OP`/`APT`/`WBTC` | up to 75x |
| **Metals & Commodities** | `commodity` | 7 | `XAUUSD`, `XAGUSD`, `XPTUSD`, `WTIUSD`, `BRENTUSD`, `NATGASUSD`, `COPPERUSD` | up to 50x |
| **Forex** | `forex` | 11 | `EURUSD`, `GBPUSD`, `USDJPY`, `USDCHF`, `AUDUSD`, `USDCAD`, `NZDUSD`, `EURGBP`, `EURJPY`, `GBPJPY`, `USDINR` | up to 50x |
| **Futures** | `futures` | 7 | `XAU-USDT-SWAP`, `XAG-USDT-SWAP`, `XPT-USDT-SWAP`, `WTI-USDT-SWAP`, `BRENT-USDT-SWAP`, `NATGAS-USDT-SWAP`, `COPPER-USDT-SWAP` | up to 50x |

- **Spot-eligible instruments:** 45 pairs
- **Perpetual Futures contracts:** 37 contracts (`FUTURES_COINS`)

### Core Platform Features

- **Spot Trading Terminal (`/trade`)**: `limit`, `market`, `stop-limit`, and `oco` orders with `GTC` / `IOC` / `FOK` time-in-force and `post_only` maker protection.
- **Perpetual Futures & Copy Trading (`/futures`)**: `cross` and `isolated` margin modes, up to `125x` leverage, `market` / `limit` / `stop` / `trigger` orders, `reduce_only`, inline TP/SL, 8-hour funding rates, liquidation & ADL protection, and master-trader copy subscriptions.
- **High-FPS Real-Time Engine (`src/realtime/`)**: Off-main-thread Web Worker feed (`feedWorker.ts`), sequence-gap-checked order book sync (`engineCore.ts`), and depth/candle visualizations (`CandleChart.tsx`, `DepthCanvas.tsx`).
- **Unified Multi-Wallet & Double-Entry Ledger (`/assets`)**: `funding`, `spot`, and `futures` user wallets plus platform `hot`/`cold` custody accounts backed by serialized double-entry `ledger_entries` (`balance_after`).
- **P2P INR/USD Escrow Marketplace (`/p2p`)**: Buy/sell `USDT`, `BTC`, and `ETH` via `UPI`, `IMPS`, and `Bank Transfer` with a 15-minute (`900s`) escrow lock timer, UTR & payment proof upload, live order chat, and formal dispute arbitration.
- **Security Center & Tiered KYC**: Email & `+91` mobile OTP auth with rate-limiting, TOTP 2FA, anti-phishing code, withdrawal address whitelist, active device session revocation, and KYC Tier gating (`unverified` / `pending` / `verified`).
- **Admin & Indian Compliance Suite**: User/order/withdrawal oversight, paused-pair controls, fee configuration, audit logs, and Indian VDA TDS (Section 194S) & GST invoicing views.

---

## Environment Variables

Create a `.env` file in the project root (never commit secrets or keystores to git).

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Frontend | Yes (Supabase) | Supabase project REST/Auth URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend | Yes (Supabase) | Supabase anonymous/public API key |
| `VITE_APK_DOWNLOAD_URL` | Frontend | Optional | Direct Android APK URL (defaults to `/downloads/coinance-latest.apk`) |
| `VITE_APK_VERSION` | Frontend | Optional | Overrides `version` from `public/downloads/release.json` |
| `VITE_PLAY_STORE_URL` | Frontend | Optional | Live Google Play Store URL (shows pre-register modal when unset) |
| `VITE_APP_STORE_URL` | Frontend | Optional | Live Apple App Store URL (shows TestFlight modal when unset) |
| `PORT` | Backend | Optional | HTTP + WebSocket listen port (default `8080`) |
| `HOST` | Backend | Optional | Bind host (default `0.0.0.0`) |
| `STATIC_DIR` | Backend | Optional | Built frontend directory served by backend (e.g. `./dist` or `/app/dist`) |
| `DATABASE_URL` | Backend | Optional | PostgreSQL connection string (used by Docker Compose / DB mode) |
| `REDIS_URL` | Backend | Optional | Redis RESP3 URL (e.g. `redis://localhost:6379`; falls back to `LocalPubSub` when unset) |
| `JWT_SECRET` | Backend | Prod required | HS256 access token signing secret |
| `JWT_REFRESH_SECRET` | Backend | Prod required | Refresh token signing secret |
| `POLYGON_API_KEY` | Backend | Optional | Polygon.io API key for equities/forex/metals market data adapter |
| `TWELVEDATA_API_KEY` | Backend | Optional | Twelve Data API key for forex/commodities quote & candle feeds |
| `OANDA_API_TOKEN` | Backend | Optional | OANDA v20 streaming API token for live forex/metals pricing |

---

## Local Development & Docker Compose Setup

### Prerequisites

- **Node.js 24+** (`v24.x` — executes `erasableSyntax` TypeScript natively without transpilation)
- **npm** (bundled with Node 24)
- **Docker & Docker Compose v2** (for containerized full-stack runs)

### 1. Local Development (Frontend + Backend)

```bash
# Install dependencies
npm ci

# Start Vite frontend dev server (http://localhost:5173)
npm run dev

# In a separate terminal, start the Node 24 backend & WS gateway (http://localhost:8080)
PORT=8080 node backend/src/server.ts
```

Optional: point `REDIS_URL=redis://127.0.0.1:6379` and market feed keys (`POLYGON_API_KEY`, `TWELVEDATA_API_KEY`, `OANDA_API_TOKEN`) in `.env` or your shell before starting `backend/src/server.ts`.

### 2. Full-Stack Docker Compose (`postgres` + `redis` + `coinance-server`)

The repository includes a multi-stage [`Dockerfile`](Dockerfile) (Node 24 Alpine, non-root `node` user, port `8080`, `/healthz` healthcheck) and [`docker-compose.yml`](docker-compose.yml):

```bash
# Validate compose configuration
docker compose config -q

# Build and start PostgreSQL 16 (with infra/schema.sql), Redis 7, and coinance-server
docker compose up --build -d

# Check container health & backend /healthz endpoint
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

To stop and remove containers (keep `-v` off to preserve Postgres/Redis volumes):

```bash
docker compose down
```

---

## Database Migration Steps

### Option A: Standalone PostgreSQL 16 (`infra/schema.sql`)

[`infra/schema.sql`](infra/schema.sql) provisions the complete v2 schema (`profiles`, `user_sessions`, `withdrawal_whitelist`, `instruments`, `wallets`, `idempotency_keys`, `spot_orders`, `spot_trades`, `futures_positions`, `futures_orders`, `futures_fills`, `funding_rates`, `ledger_entries`, `p2p_offers`, `p2p_orders`, `p2p_escrow_locks`, `p2p_chat_messages`, `p2p_disputes`, `audit_logs`, `compliance_events`, `transactions`, `copy_trades`, `system_settings`) along with constraints, indexes, double-entry `balance_after` trigger, and RLS policies.

- **Docker Compose**: Automatically loaded on first database boot via `/docker-entrypoint-initdb.d/01-schema.sql`.
- **Existing PostgreSQL instance**:
  ```bash
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/schema.sql
  ```

### Option B: Managed Supabase (`supabase/migrations/` + `infra/schema.sql`)

Incremental Supabase migrations live in [`supabase/migrations/`](supabase/migrations/):

1. `20261126035939_phase4_auth_wallets.sql` — `profiles`, `wallets`, `transactions`, owner RLS
2. `20261126041209_phase5_orders_positions_persistence.sql` — `spot_orders`, `spot_trades`, `futures_positions`, `copy_trades`, Realtime replication
3. `20261128194229_phase6a_admin_panel_core.sql` — admin `role`, `frozen`, `is_admin()`, `admin_actions`
4. `20261129052645_phase6b_ledger_settings.sql` — `ledger_entries`, `system_settings`
5. `20261129113000_phase7_security_ledger_rpcs.sql` — atomic trading/wallet `SECURITY DEFINER` RPCs, `handle_new_user()`, `running_balance`
6. `20261129121500_phase8_fiat_onramp_rpcs.sql` — pending deposit & P2P sell settlement RPCs
7. `20261203001500_add_profile_phone.sql` — E.164 `phone` column & index on `profiles`

Apply via Supabase CLI or the Supabase Dashboard SQL Editor:

```bash
# Link and push incremental Supabase migrations
supabase link --project-ref <your-project-ref>
supabase db push

# Optionally apply v2 schema extensions (sessions, whitelist, instruments, P2P escrow, audit & compliance)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f infra/schema.sql
```

---

## Testing, Typechecking & CI Verification

Run the full verification suite (mirrored in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)):

```bash
# TypeScript checks (root, frontend, and backend)
npx tsc --noEmit
npm run typecheck
npm run typecheck:backend

# ESLint
npm run lint

# Backend unit tests & live WebSocket load benchmark
npm run test:backend
npm run test:ws-load

# Production Vite build (outputs to dist/)
npm run build

# Docker Compose syntax check
docker compose config -q
```

---

## Mobile Release (Android APK, Google Play AAB & iOS App Store / TestFlight)

Full step-by-step native release instructions live in [`MOBILE_RELEASE.md`](MOBILE_RELEASE.md) and [`public/downloads/README.md`](public/downloads/README.md).

### Summary Workflow

1. **Build & Sync Web Assets to Native Containers**:
   ```bash
   npm run typecheck && npm run lint && npm run build
   npx cap sync
   ```
2. **Android Signed Release APK & Google Play AAB** (`in.coinance.exchange`):
   - Configure your release keystore (`android/app/coinance-release.keystore`) and `COINANCE_KEYSTORE_PASS` / `COINANCE_KEY_PASS` environment variables per [`MOBILE_RELEASE.md`](MOBILE_RELEASE.md#4-android-release-build-signing--versioning).
   - Build outputs from `android/`:
     ```bash
     cd android
     ./gradlew assembleRelease   # -> android/app/build/outputs/apk/release/app-release.apk
     ./gradlew bundleRelease     # -> android/app/build/outputs/bundle/release/app-release.aab
     cd ..
     ```
   - Verify signature & SHA-256 digest and publish for direct download:
     ```bash
     cp android/app/build/outputs/apk/release/app-release.apk public/downloads/coinance-latest.apk
     shasum -a 256 public/downloads/coinance-latest.apk
     apksigner verify --print-certs public/downloads/coinance-latest.apk
     ```
   - Update `public/downloads/release.json` (`version`, `versionCode`, `sha256`, `playStoreStatus`) and upload `app-release.aab` in Google Play Console. Set `VITE_PLAY_STORE_URL` once published.
3. **iOS TestFlight & App Store Submission** (`in.coinance.exchange`, macOS + Xcode 15+):
   - Sync and open Xcode:
     ```bash
     npm run build && npx cap sync ios && npx cap open ios
     ```
   - Select the **App** target -> **Signing & Capabilities** (Team + Bundle ID `in.coinance.exchange`), bump `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION`, select **Any iOS Device (arm64)**, and run **Product -> Archive** -> **Distribute App -> App Store Connect -> Upload**.
   - Complete TestFlight internal/external checks and App Store Review compliance disclosures per [`MOBILE_RELEASE.md`](MOBILE_RELEASE.md#5-ios-release-build-testflight--app-store-review-checklist). Update `iosBuildNumber` / `testFlightStatus` in `public/downloads/release.json` and set `VITE_APP_STORE_URL` once live.
