import { useEffect, useRef, useState } from 'react';
import type { MarketTrade, OrderBook, OrderBookLevel, OrderSide } from '@/types';
import { COIN_BY_SYMBOL, hasBinanceFeed, seededRand, toBinanceSymbol } from '@/data/coins';

export interface UseOrderBookResult {
  book: OrderBook;
  spread: number;
  spreadPct: number;
  trades: MarketTrade[];
}

const LEVELS = 14;
const MAX_TRADES = 30;
const WS_FLUSH_MS = 100;
const SIM_TICK_MS = 350;
const INITIAL_RECONNECT_MS = 2000;
const MAX_RECONNECT_MS = 15000;

interface BinanceDepthPayload {
  lastUpdateId: number;
  bids: Array<[string, string]>;
  asks: Array<[string, string]>;
}

interface BinanceAggTradePayload {
  e: 'aggTrade';
  E: number;
  s: string;
  a: number;
  p: string;
  q: string;
  T: number;
  m: boolean; // true = buyer was maker (sell taker)
}

interface BinanceCombinedMsg {
  stream: string;
  data: BinanceDepthPayload | BinanceAggTradePayload;
}

function pricePrecision(price: number, symbol?: string): number {
  const upper = symbol?.toUpperCase() ?? '';
  if (upper === 'EURUSD' || upper === 'GBPUSD' || upper === 'AUDUSD') return 4;
  if (upper === 'USDJPY' || upper === 'XAGUSD' || upper === 'XAG-USDT-SWAP') return 3;
  if (upper === 'USDINR' || upper === 'XAUUSD' || upper === 'XAU-USDT-SWAP' || upper === 'WTIUSD' || upper === 'WTI-USDT-SWAP' || upper === 'BRENTUSD') {
    return 2;
  }
  if (price >= 1000) return 2;
  if (price >= 10) return 2;
  if (price >= 1) return 4;
  if (price >= 0.01) return 5;
  return 8;
}

function roundTick(price: number, p: number): number {
  const f = Math.pow(10, p);
  return Math.round(price * f) / f;
}

function parseLevels(rows: Array<[string, string]>, precision: number): OrderBookLevel[] {
  const out: OrderBookLevel[] = [];
  let cumulative = 0;
  for (let i = 0; i < rows.length && out.length < LEVELS; i++) {
    const price = parseFloat(rows[i][0]);
    const amount = parseFloat(rows[i][1]);
    if (!Number.isFinite(price) || !Number.isFinite(amount) || amount <= 0) continue;
    cumulative += amount;
    out.push({
      price: roundTick(price, precision),
      amount: roundTick(amount, 4),
      total: roundTick(cumulative, 4),
    });
  }
  return out;
}

function genBook(symbol: string, mid: number): OrderBook {
  const coin = COIN_BY_SYMBOL[symbol];
  if (!coin || mid <= 0) return { asks: [], bids: [] };
  const p = pricePrecision(mid, symbol);
  const tick = Math.pow(10, -p);
  const seed = coin.sparkSeed;
  const now = Math.floor(Date.now() / SIM_TICK_MS);

  const asks: OrderBookLevel[] = [];
  const bids: OrderBookLevel[] = [];
  let askTotal = 0;
  let bidTotal = 0;

  for (let i = 0; i < LEVELS; i++) {
    const askPrice = roundTick(mid + tick * (i + 1) * (1 + seededRand(seed + i + now) * 0.4), p);
    const bidPrice = roundTick(mid - tick * (i + 1) * (1 + seededRand(seed + i + 100 + now) * 0.4), p);
    const surge = seededRand(seed + i * 17 + now * 3) > 0.8 ? 3 : 1;
    const base = (coin.volume24h / 1e9) * 0.5 + 0.2;
    const askAmt = Math.max(base * (1 - i * 0.04) * surge * (0.5 + seededRand(seed + i + now * 2)), 0.01);
    const bidAmt = Math.max(base * (1 - i * 0.04) * surge * (0.5 + seededRand(seed + i + 200 + now * 2)), 0.01);
    askTotal += askAmt;
    bidTotal += bidAmt;
    asks.push({ price: askPrice, amount: roundTick(askAmt, 4), total: roundTick(askTotal, 4) });
    bids.push({ price: bidPrice, amount: roundTick(bidAmt, 4), total: roundTick(bidTotal, 4) });
  }

  return { asks, bids };
}

function genSimulatedTrade(symbol: string, mid: number, seq: number): MarketTrade {
  const coin = COIN_BY_SYMBOL[symbol];
  const p = pricePrecision(mid, symbol);
  const tick = Math.pow(10, -p);
  const seed = (coin?.sparkSeed ?? 7) + seq;
  const r1 = seededRand(seed * 13);
  const r2 = seededRand(seed * 29);
  const r3 = seededRand(seed * 43);
  const side: OrderSide = r1 >= 0.5 ? 'buy' : 'sell';
  const offset = (r2 - 0.5) * tick * 4;
  const price = roundTick(Math.max(mid + offset, tick), p);
  const baseAmt = coin ? Math.max((coin.volume24h / 1e9) * 0.25, 0.05) : 0.1;
  const amount = roundTick(baseAmt * (0.2 + r3 * 2.4), 4);
  return {
    id: `sim_${symbol}_${Date.now()}_${seq}`,
    price,
    amount,
    side,
    time: Date.now(),
  };
}

function genInitialTrades(symbol: string, mid: number): MarketTrade[] {
  if (mid <= 0) return [];
  const now = Date.now();
  const out: MarketTrade[] = [];
  for (let i = 0; i < 20; i++) {
    const t = genSimulatedTrade(symbol, mid, i + 1);
    out.push({ ...t, id: `init_${symbol}_${i}`, time: now - i * 1400 });
  }
  return out;
}

/**
 * Live order book + recent market trades tape for Spot and Futures markets.
 *
 * - Binance-backed pairs stream `@depth20@100ms` + `@aggTrade` over a combined
 *   WebSocket, batched via `requestAnimationFrame` (~100ms throttle).
 * - Immediately shifts/regenerates simulated depth on `midPrice` changes and
 *   runs 350ms micro-depth ticks + trade prints when simulated or offline.
 */
export function useOrderBook(symbol: string, midPrice: number): UseOrderBookResult {
  const [book, setBook] = useState<OrderBook>(() => genBook(symbol, midPrice));
  const [trades, setTrades] = useState<MarketTrade[]>(() => genInitialTrades(symbol, midPrice));

  const midRef = useRef(midPrice);
  midRef.current = midPrice;

  const hasWsDepthRef = useRef(false);
  const tradeSeqRef = useRef(0);

  // Immediately regenerate book when symbol changes or midPrice shifts in simulated/pre-WS state
  useEffect(() => {
    hasWsDepthRef.current = false;
    setBook(genBook(symbol, midRef.current));
    setTrades(genInitialTrades(symbol, midRef.current));
  }, [symbol]);

  useEffect(() => {
    if (midPrice <= 0 || hasWsDepthRef.current) return;
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      if (!cancelled && !hasWsDepthRef.current) {
        setBook(genBook(symbol, midPrice));
      }
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [symbol, midPrice]);

  useEffect(() => {
    let cancelled = false;
    let simTimer: ReturnType<typeof setInterval> | null = null;
    let openTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let wsRef: WebSocket | null = null;
    let reconnectDelay = INITIAL_RECONNECT_MS;

    let pendingBook: OrderBook | null = null;
    let pendingTrades: MarketTrade[] = [];
    let rafId: number | null = null;
    let lastFlushTs = 0;

    const flush = (ts: number) => {
      rafId = null;
      if (cancelled) return;

      if (ts - lastFlushTs < WS_FLUSH_MS) {
        rafId = requestAnimationFrame(flush);
        return;
      }

      lastFlushTs = ts;
      if (pendingBook) {
        const nextBook = pendingBook;
        pendingBook = null;
        setBook(nextBook);
      }
      if (pendingTrades.length > 0) {
        const batch = pendingTrades;
        pendingTrades = [];
        setTrades((prev) => [...batch, ...prev].slice(0, MAX_TRADES));
      }
    };

    const scheduleFlush = () => {
      if (rafId !== null || cancelled) return;
      rafId = requestAnimationFrame(flush);
    };

    const startSimulation = () => {
      if (simTimer) return;
      simTimer = setInterval(() => {
        if (cancelled) return;
        const curMid = midRef.current;
        if (curMid <= 0) return;
        if (!hasWsDepthRef.current) {
          setBook(genBook(symbol, curMid));
        }
        tradeSeqRef.current += 1;
        // Emit a simulated trade every ~700ms (roughly every 2nd 350ms tick)
        if (tradeSeqRef.current % 2 === 0) {
          const t = genSimulatedTrade(symbol, curMid, tradeSeqRef.current);
          setTrades((prev) => [t, ...prev].slice(0, MAX_TRADES));
        }
      }, SIM_TICK_MS);
    };

    const stopSimulation = () => {
      if (simTimer) {
        clearInterval(simTimer);
        simTimer = null;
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
      if (cancelled || reconnectTimer || !hasBinanceFeed(symbol)) return;
      const delay = reconnectDelay;
      reconnectDelay = Math.min(Math.round(reconnectDelay * 1.8), MAX_RECONNECT_MS);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!cancelled) connectWs();
      }, delay);
    };

    const connectWs = () => {
      if (cancelled || !hasBinanceFeed(symbol)) {
        startSimulation();
        return;
      }

      closeWs();
      const bSym = toBinanceSymbol(symbol).toLowerCase();
      const url = `wss://stream.binance.com:9443/stream?streams=${bSym}@depth20@100ms/${bSym}@aggTrade`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        startSimulation();
        scheduleReconnect();
        return;
      }
      wsRef = ws;

      if (openTimer) clearTimeout(openTimer);
      openTimer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          closeWs();
          hasWsDepthRef.current = false;
          startSimulation();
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
        stopSimulation();
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(evt.data as string) as BinanceCombinedMsg;
          if (!msg.stream || !msg.data) return;

          if (msg.stream.endsWith('@depth20@100ms')) {
            const d = msg.data as BinanceDepthPayload;
            if (!Array.isArray(d.asks) || !Array.isArray(d.bids)) return;
            const p = pricePrecision(midRef.current || parseFloat(d.asks[0]?.[0] ?? '1'), symbol);
            const asks = parseLevels(d.asks, p);
            const bids = parseLevels(d.bids, p);
            if (asks.length > 0 && bids.length > 0) {
              hasWsDepthRef.current = true;
              pendingBook = { asks, bids };
              scheduleFlush();
            }
          } else if (msg.stream.endsWith('@aggTrade')) {
            const t = msg.data as BinanceAggTradePayload;
            const price = parseFloat(t.p);
            const amount = parseFloat(t.q);
            if (!Number.isFinite(price) || !Number.isFinite(amount) || amount <= 0) return;
            const trade: MarketTrade = {
              id: `agg_${t.a ?? t.T}`,
              price,
              amount: roundTick(amount, 4),
              side: t.m ? 'sell' : 'buy',
              time: t.T || Date.now(),
            };
            pendingTrades = [trade, ...pendingTrades].slice(0, MAX_TRADES);
            scheduleFlush();
          }
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onerror = () => {
        if (cancelled) return;
        closeWs();
        hasWsDepthRef.current = false;
        startSimulation();
        scheduleReconnect();
      };

      ws.onclose = () => {
        if (cancelled) return;
        wsRef = null;
        hasWsDepthRef.current = false;
        startSimulation();
        scheduleReconnect();
      };
    };

    if (hasBinanceFeed(symbol)) {
      connectWs();
    } else {
      startSimulation();
    }

    return () => {
      cancelled = true;
      hasWsDepthRef.current = false;
      if (openTimer) clearTimeout(openTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      stopSimulation();
      closeWs();
    };
  }, [symbol]);

  const spread = book.asks.length && book.bids.length ? Math.max(book.asks[0].price - book.bids[0].price, 0) : 0;
  const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;

  return { book, spread, spreadPct, trades };
}
