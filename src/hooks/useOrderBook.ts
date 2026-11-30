import { useEffect, useRef, useState } from 'react';
import type { OrderBook, OrderBookLevel } from '@/types';
import { COIN_BY_SYMBOL, seededRand } from '@/data/coins';

interface UseOrderBookResult {
  book: OrderBook;
  spread: number;
  spreadPct: number;
}

const LEVELS = 14;

function pricePrecision(price: number): number {
  if (price >= 1000) return 2;
  if (price >= 1) return 4;
  if (price >= 0.01) return 5;
  return 8;
}

function roundTick(price: number, p: number): number {
  const f = Math.pow(10, p);
  return Math.round(price * f) / f;
}

/**
 * Generates and continuously updates a realistic-looking order book around the
 * current mid price. Levels are spread by a tick size derived from price
 * magnitude. Refreshes every ~900ms with small perturbations so amounts feel
 * alive without flickering wildly.
 */
export function useOrderBook(symbol: string, midPrice: number): UseOrderBookResult {
  const [book, setBook] = useState<OrderBook>(() => genBook(symbol, midPrice));
  const midRef = useRef(midPrice);
  midRef.current = midPrice;

  useEffect(() => {
    setBook(genBook(symbol, midRef.current));
  }, [symbol]);

  useEffect(() => {
    const id = setInterval(() => {
      setBook(genBook(symbol, midRef.current));
    }, 900);
    return () => clearInterval(id);
  }, [symbol]);

  const spread = book.asks.length && book.bids.length ? book.asks[0].price - book.bids[0].price : 0;
  const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;

  return { book, spread, spreadPct };
}

function genBook(symbol: string, mid: number): OrderBook {
  const coin = COIN_BY_SYMBOL[symbol];
  if (!coin || mid <= 0) return { asks: [], bids: [] };
  const p = pricePrecision(mid);
  const tick = Math.pow(10, -p);
  const seed = coin.sparkSeed;
  const now = Math.floor(Date.now() / 900);

  const asks: OrderBookLevel[] = [];
  const bids: OrderBookLevel[] = [];
  let askTotal = 0;
  let bidTotal = 0;

  for (let i = 0; i < LEVELS; i++) {
    const askPrice = roundTick(mid + tick * (i + 1) * (1 + seededRand(seed + i + now) * 0.4), p);
    const bidPrice = roundTick(mid - tick * (i + 1) * (1 + seededRand(seed + i + 100 + now) * 0.4), p);
    // Amounts decay slightly further from mid, with random surges.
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
