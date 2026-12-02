import { useEffect, useRef, useState } from 'react';
import type { Coin, TickerPrice, Trend } from '@/types';
import { COIN_BY_SYMBOL, COINS, hasBinanceFeed, seededRand, toBinanceSymbol } from '@/data/coins';

/**
 * Live price feed for a set of symbols.
 *
 * Strategy:
 *  1. Split symbols into Binance-backed pairs (`hasBinanceFeed`) and simulated-only
 *     pairs (Forex/Metals/Oil without a Binance Spot market).
 *  2. Connect a combined Binance `@ticker` WebSocket for Binance-backed symbols,
 *     buffering incoming frames into a mutable ref and flushing to React state
 *     via `requestAnimationFrame` throttled to ~120ms (~8fps state updates) so
 *     the UI remains locked at 60fps without re-render storms.
 *  3. Automatically reconnect with exponential backoff (2s -> 15s) on close/error.
 *  4. Continuously tick simulated-only symbols with asset-class-appropriate
 *     volatility even while the Binance WS is active, and fall back to full
 *     simulation if the WS is offline or blocked.
 */
export interface LiveFeedState {
  prices: Record<string, TickerPrice>;
  source: 'binance' | 'simulated';
}

const WS_URL = (syms: string[]) =>
  `wss://stream.binance.com:9443/stream?streams=${syms
    .map((s) => s.toLowerCase() + '@ticker')
    .join('/')}`;

const FLUSH_INTERVAL_MS = 120;
const SIM_INTERVAL_MS = 950;
const INITIAL_RECONNECT_MS = 2000;
const MAX_RECONNECT_MS = 15000;

interface BinanceTickerPayload {
  s: string; // symbol
  c: string; // close (last price)
  P: string; // price change percent
  p: string; // price change
  h: string; // high
  l: string; // low
  q: string; // quote volume
}

interface BinanceStreamMsg {
  stream: string;
  data: BinanceTickerPayload;
}

function trendOf(changePct: number): Trend {
  return changePct >= 0 ? 'up' : 'down';
}

function seedInitial(symbols: string[]): Record<string, TickerPrice> {
  const out: Record<string, TickerPrice> = {};
  const now = Date.now();
  for (const sym of symbols) {
    const coin = COIN_BY_SYMBOL[sym];
    if (!coin) continue;
    out[sym] = {
      symbol: sym,
      price: coin.price,
      prevPrice: coin.price,
      changePct24h: coin.changePct24h,
      change24h: coin.change24h,
      high24h: coin.high24h,
      low24h: coin.low24h,
      volume24h: coin.volume24h,
      trend: trendOf(coin.changePct24h),
      updatedAt: now,
    };
  }
  return out;
}

function assetVolatilityRange(coin: Coin): [number, number] {
  if (coin.category === 'Forex') return [0.00012, 0.00018];
  if (
    coin.category === 'Metals & Commodities' ||
    coin.base === 'XAU' ||
    coin.base === 'XAG' ||
    coin.base === 'WTI' ||
    coin.base === 'BRENT'
  ) {
    return [0.00045, 0.00065];
  }
  return [0.0012, 0.0020];
}

function computeSimTicker(sym: string, cur: TickerPrice | undefined, now: number): TickerPrice | null {
  const coin = COIN_BY_SYMBOL[sym] ?? COINS[0];
  if (!coin) return null;
  const base = cur?.price ?? coin.price;
  const [minVol, spanVol] = assetVolatilityRange(coin);
  const bucket = Math.floor(now / 900);
  const vol = minVol + seededRand(coin.sparkSeed + bucket) * spanVol;
  // Gentle mean reversion toward seed price so simulated prices never runaway
  const deviation = (base - coin.price) / coin.price;
  const revert = -deviation * 0.04;
  const drift = (seededRand(coin.sparkSeed * 2 + Math.floor(now / 650)) - 0.5) * vol + revert;
  const newPrice = Math.min(Math.max(base * (1 + drift), coin.price * 0.5), coin.price * 1.5);

  const open24h = coin.price / (1 + coin.changePct24h / 100);
  const change24h = newPrice - open24h;
  const changePct24h = open24h > 0 ? (change24h / open24h) * 100 : coin.changePct24h;
  const prevHigh = cur?.high24h ?? coin.high24h;
  const prevLow = cur?.low24h ?? coin.low24h;

  return {
    symbol: sym,
    price: newPrice,
    prevPrice: base,
    changePct24h,
    change24h,
    high24h: Math.max(prevHigh, newPrice),
    low24h: Math.min(prevLow, newPrice),
    volume24h: cur?.volume24h ?? coin.volume24h,
    trend: newPrice >= base ? 'up' : 'down',
    updatedAt: now,
  };
}

export function useLiveFeed(symbols: string[]): LiveFeedState {
  const [prices, setPrices] = useState<Record<string, TickerPrice>>(() => seedInitial(symbols));
  const [source, setSource] = useState<'binance' | 'simulated'>('simulated');
  const pricesRef = useRef(prices);
  pricesRef.current = prices;

  const symbolsKey = symbols.join('|');

  useEffect(() => {
    if (symbols.length === 0) return;
    setPrices(seedInitial(symbols));

    let cancelled = false;
    let openTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fullSimTimer: ReturnType<typeof setInterval> | null = null;
    let nonBinanceSimTimer: ReturnType<typeof setInterval> | null = null;
    let wsRef: WebSocket | null = null;
    let reconnectDelay = INITIAL_RECONNECT_MS;

    // Mutable buffer flushed on rAF every ~120ms
    let pendingUpdates: Record<string, TickerPrice> = {};
    let rafId: number | null = null;
    let lastFlushTs = 0;

    const flushPending = (ts: number) => {
      rafId = null;
      if (cancelled) return;

      if (ts - lastFlushTs < FLUSH_INTERVAL_MS) {
        rafId = requestAnimationFrame(flushPending);
        return;
      }

      const batch = pendingUpdates;
      const keys = Object.keys(batch);
      if (keys.length === 0) return;

      pendingUpdates = {};
      lastFlushTs = ts;

      setPrices((cur) => {
        const next = { ...cur };
        for (const k of keys) {
          const incoming = batch[k];
          const prevEntry = cur[k];
          const prevPrice = prevEntry?.price ?? incoming.prevPrice;
          next[k] = {
            ...incoming,
            prevPrice,
            trend: incoming.price === prevPrice ? (prevEntry?.trend ?? incoming.trend) : incoming.price > prevPrice ? 'up' : 'down',
          };
        }
        return next;
      });
    };

    const scheduleFlush = () => {
      if (rafId !== null || cancelled) return;
      rafId = requestAnimationFrame(flushPending);
    };

    const binanceToApp = new Map<string, string[]>();
    const binanceStreams: string[] = [];
    const simulatedOnlySymbols: string[] = [];

    for (const appSym of symbols) {
      if (!hasBinanceFeed(appSym)) {
        simulatedOnlySymbols.push(appSym);
        continue;
      }
      const bSym = toBinanceSymbol(appSym);
      const list = binanceToApp.get(bSym);
      if (list) {
        list.push(appSym);
      } else {
        binanceToApp.set(bSym, [appSym]);
        binanceStreams.push(bSym);
      }
    }

    const tickSymbols = (targetSymbols: string[]) => {
      if (cancelled || targetSymbols.length === 0) return;
      const now = Date.now();
      for (const sym of targetSymbols) {
        const cur = pendingUpdates[sym] ?? pricesRef.current[sym];
        const nextTick = computeSimTicker(sym, cur, now);
        if (nextTick) {
          pendingUpdates[sym] = nextTick;
        }
      }
      scheduleFlush();
    };

    const startNonBinanceSimulation = () => {
      if (simulatedOnlySymbols.length === 0 || nonBinanceSimTimer) return;
      nonBinanceSimTimer = setInterval(() => {
        tickSymbols(simulatedOnlySymbols);
      }, SIM_INTERVAL_MS);
    };

    const stopNonBinanceSimulation = () => {
      if (nonBinanceSimTimer) {
        clearInterval(nonBinanceSimTimer);
        nonBinanceSimTimer = null;
      }
    };

    const startFullSimulation = () => {
      stopNonBinanceSimulation();
      if (fullSimTimer) return;
      setSource('simulated');
      fullSimTimer = setInterval(() => {
        tickSymbols(symbols);
      }, SIM_INTERVAL_MS);
    };

    const stopFullSimulation = () => {
      if (fullSimTimer) {
        clearInterval(fullSimTimer);
        fullSimTimer = null;
      }
    };

    const closeWs = () => {
      if (wsRef) {
        try {
          wsRef.onopen = null;
          wsRef.onmessage = null;
          wsRef.onerror = null;
          wsRef.onclose = null;
          wsRef.close();
        } catch {
          /* noop */
        }
        wsRef = null;
      }
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer || binanceStreams.length === 0) return;
      const delay = reconnectDelay;
      reconnectDelay = Math.min(Math.round(reconnectDelay * 1.8), MAX_RECONNECT_MS);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!cancelled) connectWs();
      }, delay);
    };

    const connectWs = () => {
      if (cancelled || binanceStreams.length === 0) {
        startFullSimulation();
        return;
      }

      closeWs();
      let ws: WebSocket;
      try {
        ws = new WebSocket(WS_URL(binanceStreams));
      } catch {
        startFullSimulation();
        scheduleReconnect();
        return;
      }
      wsRef = ws;

      if (openTimer) clearTimeout(openTimer);
      openTimer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          closeWs();
          startFullSimulation();
          scheduleReconnect();
        }
      }, 4000);

      ws.onopen = () => {
        if (cancelled) return;
        if (openTimer) {
          clearTimeout(openTimer);
          openTimer = null;
        }
        reconnectDelay = INITIAL_RECONNECT_MS;
        stopFullSimulation();
        startNonBinanceSimulation();
        setSource('binance');
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(evt.data as string) as BinanceStreamMsg;
          const d = msg.data;
          if (!d || !d.s) return;
          const rawSym = d.s.toUpperCase();
          const targets = binanceToApp.get(rawSym);
          if (!targets || targets.length === 0) return;

          const newPrice = parseFloat(d.c);
          if (!Number.isFinite(newPrice) || newPrice <= 0) return;
          const changePct = parseFloat(d.P);
          const change24h = parseFloat(d.p);
          const high24h = parseFloat(d.h);
          const low24h = parseFloat(d.l);
          const volume24h = parseFloat(d.q);
          const now = Date.now();

          for (const sym of targets) {
            const coin: Coin | undefined = COIN_BY_SYMBOL[sym];
            if (!coin) continue;
            const curEntry = pendingUpdates[sym] ?? pricesRef.current[sym];
            const prev = curEntry?.price ?? coin.price;
            pendingUpdates[sym] = {
              symbol: sym,
              price: newPrice,
              prevPrice: prev,
              changePct24h: Number.isFinite(changePct) ? changePct : (curEntry?.changePct24h ?? coin.changePct24h),
              change24h: Number.isFinite(change24h) ? change24h : (curEntry?.change24h ?? coin.change24h),
              high24h: Number.isFinite(high24h) ? high24h : (curEntry?.high24h ?? coin.high24h),
              low24h: Number.isFinite(low24h) ? low24h : (curEntry?.low24h ?? coin.low24h),
              volume24h: Number.isFinite(volume24h) ? volume24h : (curEntry?.volume24h ?? coin.volume24h),
              trend: newPrice >= prev ? 'up' : 'down',
              updatedAt: now,
            };
          }
          scheduleFlush();
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onerror = () => {
        if (cancelled) return;
        closeWs();
        startFullSimulation();
        scheduleReconnect();
      };

      ws.onclose = () => {
        if (cancelled) return;
        wsRef = null;
        startFullSimulation();
        scheduleReconnect();
      };
    };

    if (binanceStreams.length > 0) {
      startNonBinanceSimulation();
      connectWs();
    } else {
      startFullSimulation();
    }

    return () => {
      cancelled = true;
      if (openTimer) clearTimeout(openTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      stopFullSimulation();
      stopNonBinanceSimulation();
      closeWs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey]);

  return { prices, source };
}
