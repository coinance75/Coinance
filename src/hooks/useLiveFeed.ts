import { useEffect, useRef, useState } from 'react';
import type { Coin, TickerPrice, Trend } from '@/types';
import { COIN_BY_SYMBOL, COINS, seededRand, toBinanceSymbol } from '@/data/coins';

/**
 * Live price feed for a set of symbols.
 *
 * Strategy:
 *  1. Attempt a combined Binance partial book-depth WebSocket stream
 *     (`<symbol>@ticker`), which pushes 24h rolling-window stats roughly every
 *     second per symbol.
 *  2. If the socket fails to open within ~4s, or errors/closes unexpectedly,
 *     fall back to a deterministic simulated tick generator so the UI always
 *     shows live motion.
 *
 * Returns a map of symbol -> TickerPrice plus a `source` flag.
 */
export interface LiveFeedState {
  prices: Record<string, TickerPrice>;
  source: 'binance' | 'simulated';
}

const WS_URL = (syms: string[]) =>
  `wss://stream.binance.com:9443/stream?streams=${syms
    .map((s) => s.toLowerCase() + '@ticker')
    .join('/')}`;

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

function seedInitial(symbols: string[]): Record<string, TickerPrice> {
  const out: Record<string, TickerPrice> = {};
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
      updatedAt: Date.now(),
    };
  }
  return out;
}

function trendOf(changePct: number): Trend {
  return changePct >= 0 ? 'up' : 'down';
}

/**
 * Simulated tick: random-walk each price with a small per-symbol volatility,
 * keeping the 24h change pct roughly consistent.
 */
function simulatedTick(
  symbols: string[],
  prev: Record<string, TickerPrice>,
): Record<string, TickerPrice> {
  const next: Record<string, TickerPrice> = {};
  const now = Date.now();
  for (const sym of symbols) {
    const coin = COIN_BY_SYMBOL[sym] ?? COINS[0];
    const cur = prev[sym];
    const base = cur?.price ?? coin.price;
    const vol = 0.0015 + seededRand(coin.sparkSeed + Math.floor(now / 1000)) * 0.0025;
    const drift = (seededRand(coin.sparkSeed * 2 + Math.floor(now / 700)) - 0.5) * vol;
    const newPrice = Math.max(base * (1 + drift), coin.price * 0.2);
    const prevHigh = cur?.high24h ?? coin.high24h;
    const prevLow = cur?.low24h ?? coin.low24h;
    next[sym] = {
      symbol: sym,
      price: newPrice,
      prevPrice: base,
      changePct24h: cur?.changePct24h ?? coin.changePct24h,
      change24h: cur?.change24h ?? coin.change24h,
      high24h: Math.max(prevHigh, newPrice),
      low24h: Math.min(prevLow, newPrice),
      volume24h: cur?.volume24h ?? coin.volume24h,
      trend: newPrice >= base ? 'up' : 'down',
      updatedAt: now,
    };
  }
  return next;
}

export function useLiveFeed(symbols: string[]): LiveFeedState {
  const [prices, setPrices] = useState<Record<string, TickerPrice>>(() => seedInitial(symbols));
  const [source, setSource] = useState<'binance' | 'simulated'>('simulated');
  const pricesRef = useRef(prices);
  const simTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    pricesRef.current = prices;
  }, [prices]);

  useEffect(() => {
    if (symbols.length === 0) return;
    // Reset to seed whenever the symbol set changes.
    setPrices(seedInitial(symbols));

    let cancelled = false;
    let openTimer: ReturnType<typeof setTimeout> | null = null;

    const startSimulation = () => {
      if (simTimer.current) return;
      setSource('simulated');
      simTimer.current = setInterval(() => {
        setPrices((prev) => simulatedTick(symbols, prev));
      }, 1200);
    };

    const stopSimulation = () => {
      if (simTimer.current) {
        clearInterval(simTimer.current);
        simTimer.current = null;
      }
    };

    const binanceToApp = new Map<string, string[]>();
    const binanceStreams: string[] = [];
    for (const appSym of symbols) {
      const bSym = toBinanceSymbol(appSym);
      const list = binanceToApp.get(bSym);
      if (list) {
        list.push(appSym);
      } else {
        binanceToApp.set(bSym, [appSym]);
        binanceStreams.push(bSym);
      }
    }

    const connectWs = () => {
      let ws: WebSocket | null = null;
      try {
        ws = new WebSocket(WS_URL(binanceStreams));
      } catch {
        startSimulation();
        return;
      }
      wsRef.current = ws;

      // If the socket doesn't open quickly, assume blocked and simulate.
      openTimer = setTimeout(() => {
        if (ws && ws.readyState !== WebSocket.OPEN) {
          try {
            ws.close();
          } catch {
            /* noop */
          }
          startSimulation();
        }
      }, 4000);

      ws.onopen = () => {
        if (cancelled) return;
        stopSimulation();
        setSource('binance');
        if (openTimer) clearTimeout(openTimer);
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

          setPrices((cur) => {
            let next: Record<string, TickerPrice> | null = null;
            for (const sym of targets) {
              const coin: Coin | undefined = COIN_BY_SYMBOL[sym];
              if (!coin) continue;
              const curEntry = pricesRef.current[sym] ?? cur[sym];
              const prev = curEntry?.price ?? coin.price;
              if (!next) next = { ...cur };
              next[sym] = {
                symbol: sym,
                price: newPrice,
                prevPrice: prev,
                changePct24h: Number.isFinite(changePct) ? changePct : (curEntry?.changePct24h ?? coin.changePct24h),
                change24h: Number.isFinite(change24h) ? change24h : (curEntry?.change24h ?? coin.change24h),
                high24h: Number.isFinite(high24h) ? high24h : (curEntry?.high24h ?? coin.high24h),
                low24h: Number.isFinite(low24h) ? low24h : (curEntry?.low24h ?? coin.low24h),
                volume24h: Number.isFinite(volume24h) ? volume24h : (curEntry?.volume24h ?? coin.volume24h),
                trend: newPrice >= prev ? 'up' : 'down',
                updatedAt: Date.now(),
              };
            }
            return next ?? cur;
          });
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onerror = () => {
        if (cancelled) return;
        startSimulation();
      };

      ws.onclose = () => {
        if (cancelled) return;
        startSimulation();
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (openTimer) clearTimeout(openTimer);
      stopSimulation();
      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onmessage = null;
          wsRef.current.onerror = null;
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          /* noop */
        }
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols.join('|')]);

  return { prices, source };
}
