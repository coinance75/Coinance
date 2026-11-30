import { useEffect, useRef, useState } from 'react';
import type { CandlestickData, UTCTimestamp } from 'lightweight-charts';
import type { Timeframe } from '@/types';
import { COIN_BY_SYMBOL, seededRand, toBinanceSymbol } from '@/data/coins';

export interface Candle extends CandlestickData<UTCTimestamp> {
  volume: number;
}

const TF_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

const BINANCE_INTERVAL: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
};

const HISTORY_COUNT = 200;

/**
 * Fetches real Binance REST `/api/v3/klines` historical candles (with deterministic
 * synthetic fallback if blocked/offline) and keeps the forming candle synced with
 * `livePrice` from the WebSocket feed so chart, PairSelectorHeader, and OrderBook match.
 */
export function useCandles(
  symbol: string,
  tf: Timeframe,
  livePrice?: number,
): { candles: Candle[]; livePrice: number; source: 'binance' | 'simulated' } {
  const [candles, setCandles] = useState<Candle[]>(() => generateHistory(symbol, tf, livePrice));
  const [source, setSource] = useState<'binance' | 'simulated'>('simulated');
  const livePriceRef = useRef<number>(livePrice ?? candles[candles.length - 1]?.close ?? COIN_BY_SYMBOL[symbol]?.price ?? 0);
  const externalLiveRef = useRef<number | undefined>(livePrice);
  externalLiveRef.current = livePrice;

  // Fetch real Binance klines when symbol or timeframe changes; fall back to synthetic history on failure.
  useEffect(() => {
    const controller = new AbortController();
    const fallback = generateHistory(symbol, tf, externalLiveRef.current);
    setCandles(fallback);
    setSource('simulated');
    livePriceRef.current = externalLiveRef.current ?? fallback[fallback.length - 1]?.close ?? 0;

    (async () => {
      try {
        const interval = BINANCE_INTERVAL[tf];
        const binanceSymbol = toBinanceSymbol(symbol);
        const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${interval}&limit=${HISTORY_COUNT}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = (await res.json()) as Array<[number, string, string, string, string, string]>;
        if (!Array.isArray(raw) || raw.length === 0 || controller.signal.aborted) return;

        const parsed: Candle[] = raw.map((k) => ({
          time: Math.floor(k[0] / 1000) as UTCTimestamp,
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
        }));

        // Align the latest candle with current livePrice if already streaming
        const curLive = externalLiveRef.current;
        if (curLive && curLive > 0 && parsed.length > 0) {
          const last = parsed[parsed.length - 1];
          parsed[parsed.length - 1] = {
            ...last,
            high: Math.max(last.high, curLive),
            low: Math.min(last.low, curLive),
            close: curLive,
          };
          livePriceRef.current = curLive;
        } else if (parsed.length > 0) {
          livePriceRef.current = parsed[parsed.length - 1].close;
        }

        setCandles(parsed);
        setSource('binance');
      } catch {
        // Keep synthetic fallback if offline / CORS / delisted pair
      }
    })();

    return () => controller.abort();
  }, [symbol, tf]);

  // Sync the forming candle immediately whenever livePrice updates from useLiveFeed.
  useEffect(() => {
    if (!livePrice || livePrice <= 0) return;
    livePriceRef.current = livePrice;

    setCandles((prev) => {
      if (prev.length === 0) return prev;
      const tfSec = TF_SECONDS[tf];
      const now = Math.floor(Date.now() / 1000);
      const bucketTime = (now - (now % tfSec)) as UTCTimestamp;
      const last = prev[prev.length - 1];

      if (bucketTime > (last.time as number)) {
        const newCandle: Candle = {
          time: bucketTime,
          open: last.close,
          high: Math.max(last.close, livePrice),
          low: Math.min(last.close, livePrice),
          close: livePrice,
          volume: 0,
        };
        return [...prev.slice(-HISTORY_COUNT + 1), newCandle];
      }

      if (last.close === livePrice && livePrice <= last.high && livePrice >= last.low) {
        return prev;
      }

      const updated: Candle = {
        ...last,
        high: Math.max(last.high, livePrice),
        low: Math.min(last.low, livePrice),
        close: livePrice,
      };
      return [...prev.slice(0, -1), updated];
    });
  }, [livePrice, tf]);

  // Fallback tick loop ONLY when simulated (e.g., if no external livePrice or offline)
  useEffect(() => {
    if (source === 'binance' || (livePrice !== undefined && livePrice > 0)) return;
    const interval = setInterval(() => {
      setCandles((prev) => {
        if (prev.length === 0) return prev;
        const tfSec = TF_SECONDS[tf];
        const now = Math.floor(Date.now() / 1000);
        const coin = COIN_BY_SYMBOL[symbol];
        const baseVol = coin ? 0.0008 + (coin.sparkSeed % 7) * 0.0004 : 0.0015;
        const last = prev[prev.length - 1];
        const drift = (seededRand(coin?.sparkSeed ?? 1 + Math.floor(now / 2)) - 0.5) * baseVol;
        const newClose = Math.max(last.close * (1 + drift), (coin?.price ?? 1) * 0.2);
        livePriceRef.current = newClose;
        const elapsedInCandle = now - (last.time as number);
        if (elapsedInCandle >= tfSec) {
          const newCandle: Candle = {
            time: ((last.time as number) + tfSec) as UTCTimestamp,
            open: newClose,
            high: newClose * 1.0005,
            low: newClose * 0.9995,
            close: newClose,
            volume: Math.abs(drift) * 1000 + 10,
          };
          return [...prev.slice(-HISTORY_COUNT + 1), newCandle];
        }
        const updated: Candle = {
          ...last,
          high: Math.max(last.high, newClose),
          low: Math.min(last.low, newClose),
          close: newClose,
          volume: last.volume + Math.abs(drift) * 200,
        };
        return [...prev.slice(0, -1), updated];
      });
    }, 1500);
    return () => clearInterval(interval);
  }, [symbol, tf, source, livePrice]);

  return { candles, livePrice: livePriceRef.current, source };
}

function generateHistory(symbol: string, tf: Timeframe, anchorPrice?: number): Candle[] {
  const coin = COIN_BY_SYMBOL[symbol];
  if (!coin) return [];
  const targetPrice = anchorPrice && anchorPrice > 0 ? anchorPrice : coin.price;
  const tfSec = TF_SECONDS[tf];
  const now = Math.floor(Date.now() / 1000);
  const alignedNow = now - (now % tfSec);
  const start = alignedNow - (HISTORY_COUNT - 1) * tfSec;
  const baseVol = 0.004 + (coin.sparkSeed % 5) * 0.002;
  let price = targetPrice * (1 - baseVol * 8);
  const out: Candle[] = [];
  for (let i = 0; i < HISTORY_COUNT; i++) {
    const t = (start + i * tfSec) as UTCTimestamp;
    const open = price;
    const trendBias = coin.changePct24h / 100 / HISTORY_COUNT;
    const r1 = seededRand(coin.sparkSeed * 13 + i);
    const r2 = seededRand(coin.sparkSeed * 7 + i * 2);
    const r3 = seededRand(coin.sparkSeed * 3 + i * 5);
    const change = (r1 - 0.5) * baseVol + trendBias;
    const close = Math.max(open * (1 + change), targetPrice * 0.3);
    const wick = Math.abs(change) + r2 * baseVol * 0.6;
    const high = Math.max(open, close) * (1 + wick * 0.5);
    const low = Math.min(open, close) * (1 - wick * 0.5);
    const volume = (1 - Math.abs(change) / baseVol) * 500 + r3 * 300 + 50;
    out.push({ time: t, open, high, low, close, volume });
    price = close;
  }
  if (out.length > 0) {
    out[out.length - 1].close = targetPrice;
    out[out.length - 1].high = Math.max(out[out.length - 1].high, targetPrice);
    out[out.length - 1].low = Math.min(out[out.length - 1].low, targetPrice);
  }
  return out;
}
