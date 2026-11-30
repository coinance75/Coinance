# Project memory

## Product intent & audience

- **NovaX**: responsive, mobile-first crypto exchange web app (inspired by OKX, BingX, Binance).
- Intended to be wrapped as Android/iOS app via Capacitor.
- Phase 1 scope only: navigation, Home/Dashboard, Markets page. Future phases: Spot Trading, Futures, Wallets (must not require refactoring).

## Brand personality & voice

- Sleek, premium fintech exchange aesthetic; production-grade polish.
- Inspired by OKX/Binance/BingX UX patterns and terminology (Spot, Futures, Markets, Assets).

## Visual design & UX direction

- Dark mode palette: `#0B0E11` background, `#181A20` cards, `#FCD535` gold primary, `#0ECB81` green buy/bullish, `#F6465D` red sell/bearish.
- Fonts: Inter (UI), JetBrains Mono (prices/numbers).
- 8px spacing system.
- Framer Motion for micro-interactions (animated active underline, spring-animated nav indicator, glow accents).
- Mobile-first; bottom tab bar (Home, Markets, Trade, Futures, Assets) with Capacitor safe-area insets. Desktop top navbar with animated underline, search, login.
- Lucide React icons only; no extra UI packages.

## Decisions, constraints & rationale

- Tech: React + TypeScript + Vite, Tailwind CSS, Lucide, Framer Motion.
- Path alias `@/` → `src/`; use for all project module imports.
- Strict typing: shared `types.ts` for all common types (Page, Coin, TickerPrice, filters, sort).
- Live prices: Binance public WebSocket with automatic simulated-tick fallback if socket blocked/fails to open within 4s.
- Deterministic sparkline generator for stable mini charts.
- Favorites persisted to localStorage via `useFavorites` hook (swappable store).
- Modular structure: `data/`, `hooks/`, `components/`, `pages/` to keep future phases additive.
- Trade, Futures, Assets are placeholder "Coming soon" pages — nav fully wired for Phases 2–3.
- Build and typecheck both pass.

## Open questions & assumptions

- No actual trading/auth/wallet backend yet; all market data is seed mock + live WS prices.
- Phase 2 scope (Spot Trading) and Phase 3 (Futures, Wallets) not yet specified in detail.
- Currency/region defaults assumed USDT-quoted pairs.