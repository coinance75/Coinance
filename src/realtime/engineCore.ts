import type {
  Coin,
  MarketTrade,
  OrderBookLevel,
  OrderSide,
  TickerPrice,
  Timeframe,
  Trend,
} from '@/types';
import {
  COIN_BY_SYMBOL,
  COINS,
  hasBinanceFeed,
  seededRand,
  toBinanceSymbol,
} from '@/data/coins';
import type {
  BinanceDepthDelta,
  BinanceDepthSnapshot,
  BollingerPoint,
  BookSyncState,
  Candle,
  CandleIndicators,
  CandlesState,
  DepthPoint,
  FeedSourceMode,
  MacdPoint,
  OrderBookState,
  StreamStatus,
  TimeSeriesPoint,
  WorkerInMessage,
  WorkerOutMessage,
} from './types';
import type { UTCTimestamp } from 'lightweight-charts';

export const TF_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

export const BINANCE_INTERVAL: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
};

export const HISTORY_CANDLE_COUNT = 200;
export const TOP_BOOK_LEVELS = 20;
export const MAX_MARKET_TRADES = 30;
const MAX_BUFFERED_DELTAS = 500;
const MAX_BOOK_SIDE_LEVELS = 1200;
const PRUNE_KEEP_LEVELS = 400;

export const EMPTY_INDICATORS: CandleIndicators = {
  ma7: [],
  ma25: [],
  ema12: [],
  ema26: [],
  bb: [],
  vwap: [],
  rsi14: [],
  macd: [],
};

/* ───────────────────────── Precision & Math Helpers ───────────────────────── */

const FOUR_DEC_SYMBOLS = new Set([
  'EURUSD',
  'GBPUSD',
  'AUDUSD',
  'USDCHF',
  'USDCAD',
  'NZDUSD',
  'EURGBP',
]);

const THREE_DEC_SYMBOLS = new Set([
  'USDJPY',
  'EURJPY',
  'GBPJPY',
  'XAGUSD',
  'XAG-USDT-SWAP',
  'NATGASUSD',
  'NATGAS-USDT-SWAP',
  'COPPERUSD',
  'COPPER-USDT-SWAP',
]);

const TWO_DEC_SYMBOLS = new Set([
  'USDINR',
  'XAUUSD',
  'XAU-USDT-SWAP',
  'XPTUSD',
  'XPT-USDT-SWAP',
  'WTIUSD',
  'WTI-USDT-SWAP',
  'BRENTUSD',
  'BRENT-USDT-SWAP',
]);

const COMMODITY_BASES = new Set([
  'XAU',
  'XAG',
  'XPT',
  'WTI',
  'BRENT',
  'NATGAS',
  'COPPER',
]);

function isCommodityInstrument(coin?: Coin): boolean {
  if (!coin) return false;
  return coin.category === 'Metals & Commodities' || COMMODITY_BASES.has(coin.base);
}

export function pricePrecision(price: number, symbol?: string): number {
  const upper = symbol?.toUpperCase() ?? '';
  if (FOUR_DEC_SYMBOLS.has(upper)) return 4;
  if (THREE_DEC_SYMBOLS.has(upper)) return 3;
  if (TWO_DEC_SYMBOLS.has(upper)) return 2;
  if (price >= 10) return 2;
  if (price >= 1) return 4;
  if (price >= 0.01) return 5;
  return 8;
}

export function roundTick(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function trendOf(changePct: number): Trend {
  return changePct >= 0 ? 'up' : 'down';
}

/* ───────────────────────── Integrity Telemetry ───────────────────────── */

export function computeIntegrity(
  upstreamPrice: number,
  displayedPrice: number,
): { upstreamDriftPct: number; integrityOk: boolean } {
  if (
    !Number.isFinite(upstreamPrice) ||
    upstreamPrice <= 0 ||
    !Number.isFinite(displayedPrice) ||
    displayedPrice <= 0
  ) {
    return { upstreamDriftPct: 0, integrityOk: true };
  }
  const driftPct = (Math.abs(displayedPrice - upstreamPrice) / upstreamPrice) * 100;
  return {
    upstreamDriftPct: roundTick(driftPct, 4),
    integrityOk: driftPct <= 0.5,
  };
}

/* ───────────────────────── UTC Bucketing & Indicators ───────────────────────── */

export function alignUtcBucket(timeMs: number, tfSec: number): UTCTimestamp {
  const sec = Math.floor(timeMs / 1000);
  return (sec - (sec % tfSec)) as UTCTimestamp;
}

export function mergeKlineUpdate(
  candles: Candle[],
  incoming: Candle,
  maxCount = HISTORY_CANDLE_COUNT,
): Candle[] {
  if (candles.length === 0) return [incoming];
  const last = candles[candles.length - 1];
  const lastTime = last.time as number;
  const incTime = incoming.time as number;

  if (incTime > lastTime) {
    return [...candles.slice(-(maxCount - 1)), incoming];
  }

  if (incTime === lastTime) {
    const merged: Candle = {
      time: last.time,
      open: incoming.open,
      high: Math.max(last.high, incoming.high),
      low: Math.min(last.low, incoming.low),
      close: incoming.close,
      volume: Math.max(incoming.volume, 0),
    };
    return [...candles.slice(0, -1), merged];
  }

  return candles;
}

export function syncCandlesWithPrice(
  candles: Candle[],
  tf: Timeframe,
  livePrice: number,
  nowMs: number,
  maxCount = HISTORY_CANDLE_COUNT,
): Candle[] {
  if (candles.length === 0 || !Number.isFinite(livePrice) || livePrice <= 0) {
    return candles;
  }
  const tfSec = TF_SECONDS[tf];
  const bucketTime = alignUtcBucket(nowMs, tfSec);
  const last = candles[candles.length - 1];
  const lastTime = last.time as number;

  if ((bucketTime as number) > lastTime) {
    const nextBar: Candle = {
      time: bucketTime,
      open: last.close,
      high: Math.max(last.close, livePrice),
      low: Math.min(last.close, livePrice),
      close: livePrice,
      volume: 0,
    };
    return [...candles.slice(-(maxCount - 1)), nextBar];
  }

  if (
    last.close === livePrice &&
    livePrice <= last.high &&
    livePrice >= last.low
  ) {
    return candles;
  }

  const updated: Candle = {
    ...last,
    high: Math.max(last.high, livePrice),
    low: Math.min(last.low, livePrice),
    close: livePrice,
  };
  return [...candles.slice(0, -1), updated];
}

function computeSmaSeries(candles: Candle[], period: number): TimeSeriesPoint[] {
  const out: TimeSeriesPoint[] = [];
  if (candles.length < period) return out;
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      out.push({ time: candles[i].time, value: sum / period });
    }
  }
  return out;
}

function computeEmaValues(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let seedSum = 0;
  for (let i = 0; i < period; i++) {
    seedSum += values[i];
  }
  let ema = seedSum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = (values[i] - ema) * k + ema;
    out[i] = ema;
  }
  return out;
}

function emaValuesToSeries(
  candles: Candle[],
  emaValues: Array<number | null>,
): TimeSeriesPoint[] {
  const out: TimeSeriesPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const v = emaValues[i];
    if (v !== null) {
      out.push({ time: candles[i].time, value: v });
    }
  }
  return out;
}

function computeBollinger(
  candles: Candle[],
  period = 20,
  mult = 2,
): BollingerPoint[] {
  const out: BollingerPoint[] = [];
  if (candles.length < period) return out;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i].close;
    sum += c;
    sumSq += c * c;
    if (i >= period) {
      const old = candles[i - period].close;
      sum -= old;
      sumSq -= old * old;
    }
    if (i >= period - 1) {
      const mean = sum / period;
      const variance = Math.max(0, sumSq / period - mean * mean);
      const stdDev = Math.sqrt(variance);
      out.push({
        time: candles[i].time,
        upper: mean + mult * stdDev,
        middle: mean,
        lower: mean - mult * stdDev,
      });
    }
  }
  return out;
}

function computeRollingVwap(candles: Candle[], window = 20): TimeSeriesPoint[] {
  const out: TimeSeriesPoint[] = [];
  let pvSum = 0;
  let volSum = 0;
  const pvRing: number[] = [];
  const volRing: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const tp = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;
    const pv = tp * vol;
    pvRing.push(pv);
    volRing.push(vol);
    pvSum += pv;
    volSum += vol;

    if (pvRing.length > window) {
      pvSum -= pvRing.shift() ?? 0;
      volSum -= volRing.shift() ?? 0;
    }

    out.push({
      time: c.time,
      value: volSum > 0 ? pvSum / volSum : tp,
    });
  }
  return out;
}

function computeRsi14(candles: Candle[], period = 14): TimeSeriesPoint[] {
  const out: TimeSeriesPoint[] = [];
  if (candles.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const toRsi = (g: number, l: number) => {
    if (l === 0) return g === 0 ? 50 : 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  out.push({ time: candles[period].time, value: toRsi(avgGain, avgLoss) });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out.push({ time: candles[i].time, value: toRsi(avgGain, avgLoss) });
  }
  return out;
}

function computeMacd(
  candles: Candle[],
  ema12Vals: Array<number | null>,
  ema26Vals: Array<number | null>,
  signalPeriod = 9,
): MacdPoint[] {
  const macdRaw: Array<{ time: UTCTimestamp; value: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const e12 = ema12Vals[i];
    const e26 = ema26Vals[i];
    if (e12 !== null && e26 !== null) {
      macdRaw.push({ time: candles[i].time, value: e12 - e26 });
    }
  }
  if (macdRaw.length < signalPeriod) return [];

  const signalVals = computeEmaValues(
    macdRaw.map((m) => m.value),
    signalPeriod,
  );
  const out: MacdPoint[] = [];
  for (let i = 0; i < macdRaw.length; i++) {
    const sig = signalVals[i];
    if (sig !== null) {
      const macd = macdRaw[i].value;
      out.push({
        time: macdRaw[i].time,
        macd,
        signal: sig,
        histogram: macd - sig,
      });
    }
  }
  return out;
}

export function computeIndicators(candles: Candle[]): CandleIndicators {
  if (candles.length === 0) return EMPTY_INDICATORS;
  const closes = candles.map((c) => c.close);
  const ema12Vals = computeEmaValues(closes, 12);
  const ema26Vals = computeEmaValues(closes, 26);

  return {
    ma7: computeSmaSeries(candles, 7),
    ma25: computeSmaSeries(candles, 25),
    ema12: emaValuesToSeries(candles, ema12Vals),
    ema26: emaValuesToSeries(candles, ema26Vals),
    bb: computeBollinger(candles, 20, 2),
    vwap: computeRollingVwap(candles, 20),
    rsi14: computeRsi14(candles, 14),
    macd: computeMacd(candles, ema12Vals, ema26Vals, 9),
  };
}

/* ───────────────────────── OrderBook Diff-Depth Engine ───────────────────────── */

export interface OrderBookBuffer {
  symbol: string;
  bids: Map<number, number>;
  asks: Map<number, number>;
  lastUpdateId: number;
  prevU: number;
  hasBridged: boolean;
  syncState: BookSyncState;
  needsResync: boolean;
  gapsDetected: number;
  resyncCount: number;
  bufferedDeltas: BinanceDepthDelta[];
  trades: MarketTrade[];
  updatedAt: number;
}

export function createOrderBookBuffer(
  symbol: string,
  syncState: BookSyncState = 'idle',
): OrderBookBuffer {
  return {
    symbol,
    bids: new Map<number, number>(),
    asks: new Map<number, number>(),
    lastUpdateId: 0,
    prevU: 0,
    hasBridged: false,
    syncState,
    needsResync: false,
    gapsDetected: 0,
    resyncCount: 0,
    bufferedDeltas: [],
    trades: [],
    updatedAt: Date.now(),
  };
}

function applySideUpdates(
  bookSide: Map<number, number>,
  updates: Array<[string, string]>,
): void {
  for (let i = 0; i < updates.length; i++) {
    const price = parseFloat(updates[i][0]);
    const amount = parseFloat(updates[i][1]);
    if (!Number.isFinite(price) || price <= 0) continue;
    if (!Number.isFinite(amount) || amount <= 0) {
      bookSide.delete(price);
    } else {
      bookSide.set(price, amount);
    }
  }
}

function pruneSide(
  bookSide: Map<number, number>,
  ascending: boolean,
): void {
  if (bookSide.size <= MAX_BOOK_SIDE_LEVELS) return;
  const sorted = Array.from(bookSide.entries()).sort((a, b) =>
    ascending ? a[0] - b[0] : b[0] - a[0],
  );
  bookSide.clear();
  for (let i = 0; i < PRUNE_KEEP_LEVELS && i < sorted.length; i++) {
    bookSide.set(sorted[i][0], sorted[i][1]);
  }
}

function applyDeltaWithSeq(
  buf: OrderBookBuffer,
  delta: BinanceDepthDelta,
): boolean {
  if (delta.u <= buf.lastUpdateId) {
    return false;
  }

  if (!buf.hasBridged) {
    if (delta.U <= buf.lastUpdateId + 1 && delta.u >= buf.lastUpdateId + 1) {
      applySideUpdates(buf.bids, delta.b);
      applySideUpdates(buf.asks, delta.a);
      buf.hasBridged = true;
      buf.prevU = delta.u;
      buf.syncState = 'synced';
      buf.needsResync = false;
      buf.updatedAt = delta.E ?? Date.now();
      return true;
    }
    if (delta.U > buf.lastUpdateId + 1) {
      buf.needsResync = true;
      buf.gapsDetected += 1;
      buf.syncState = 'resyncing';
      return false;
    }
    return false;
  }

  if (delta.u <= buf.prevU) {
    return false;
  }

  if (delta.U > buf.prevU + 1) {
    buf.needsResync = true;
    buf.gapsDetected += 1;
    buf.syncState = 'resyncing';
    return false;
  }

  applySideUpdates(buf.bids, delta.b);
  applySideUpdates(buf.asks, delta.a);
  buf.prevU = delta.u;
  buf.updatedAt = delta.E ?? Date.now();
  pruneSide(buf.bids, false);
  pruneSide(buf.asks, true);
  return true;
}

export function applyDepthSnapshot(
  buf: OrderBookBuffer,
  snapshot: BinanceDepthSnapshot,
): void {
  buf.bids.clear();
  buf.asks.clear();
  applySideUpdates(buf.bids, snapshot.bids);
  applySideUpdates(buf.asks, snapshot.asks);

  buf.lastUpdateId = snapshot.lastUpdateId;
  buf.prevU = snapshot.lastUpdateId;
  buf.hasBridged = false;
  buf.needsResync = false;
  buf.updatedAt = Date.now();

  const pending = buf.bufferedDeltas;
  buf.bufferedDeltas = [];

  for (let i = 0; i < pending.length; i++) {
    const delta = pending[i];
    applyDeltaWithSeq(buf, delta);
    if (buf.needsResync) {
      // Keep remaining deltas starting at the gapped event for next resync
      buf.bufferedDeltas = pending.slice(i);
      return;
    }
  }

  buf.syncState = 'synced';
}

export function processDepthDelta(
  buf: OrderBookBuffer,
  delta: BinanceDepthDelta,
): boolean {
  if (
    buf.syncState === 'syncing' ||
    buf.syncState === 'resyncing' ||
    buf.lastUpdateId === 0
  ) {
    if (buf.bufferedDeltas.length >= MAX_BUFFERED_DELTAS) {
      buf.bufferedDeltas.shift();
    }
    buf.bufferedDeltas.push(delta);
    return false;
  }

  const applied = applyDeltaWithSeq(buf, delta);
  if (buf.needsResync) {
    buf.bufferedDeltas = [delta];
  }
  return applied;
}

export function pushMarketTrade(
  buf: OrderBookBuffer,
  trade: MarketTrade,
): void {
  buf.trades = [trade, ...buf.trades].slice(0, MAX_MARKET_TRADES);
}

export function buildDepthCurve(
  bids: OrderBookLevel[],
  asks: OrderBookLevel[],
): DepthPoint[] {
  const bidPoints: DepthPoint[] = [];
  let bidCum = 0;
  for (let i = 0; i < bids.length; i++) {
    bidCum += bids[i].amount;
    bidPoints.push({
      price: bids[i].price,
      amount: bids[i].amount,
      cumulative: roundTick(bidCum, 4),
      side: 'bid',
    });
  }
  bidPoints.reverse();

  const askPoints: DepthPoint[] = [];
  let askCum = 0;
  for (let i = 0; i < asks.length; i++) {
    askCum += asks[i].amount;
    askPoints.push({
      price: asks[i].price,
      amount: asks[i].amount,
      cumulative: roundTick(askCum, 4),
      side: 'ask',
    });
  }

  return [...bidPoints, ...askPoints];
}

export function buildOrderBookState(buf: OrderBookBuffer): OrderBookState {
  const sortedAsks = Array.from(buf.asks.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(0, TOP_BOOK_LEVELS);
  const sortedBids = Array.from(buf.bids.entries())
    .sort((a, b) => b[0] - a[0])
    .slice(0, TOP_BOOK_LEVELS);

  const asks: OrderBookLevel[] = [];
  let askCum = 0;
  for (let i = 0; i < sortedAsks.length; i++) {
    const [price, rawAmount] = sortedAsks[i];
    askCum += rawAmount;
    asks.push({
      price,
      amount: roundTick(rawAmount, 4),
      total: roundTick(askCum, 4),
    });
  }

  const bids: OrderBookLevel[] = [];
  let bidCum = 0;
  for (let i = 0; i < sortedBids.length; i++) {
    const [price, rawAmount] = sortedBids[i];
    bidCum += rawAmount;
    bids.push({
      price,
      amount: roundTick(rawAmount, 4),
      total: roundTick(bidCum, 4),
    });
  }

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const spread = bestAsk > 0 && bestBid > 0 ? Math.max(bestAsk - bestBid, 0) : 0;
  const mid = bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : 0;
  const spreadPct = mid > 0 ? (spread / mid) * 100 : 0;

  return {
    symbol: buf.symbol,
    book: { asks, bids },
    spread,
    spreadPct,
    bestBid,
    bestAsk,
    trades: buf.trades,
    seqId: buf.prevU || buf.lastUpdateId,
    syncState: buf.syncState,
    gapsDetected: buf.gapsDetected,
    resyncCount: buf.resyncCount,
    depthCurve: buildDepthCurve(bids, asks),
    updatedAt: buf.updatedAt,
  };
}

/* ───────────────────────── Deterministic Simulation Steppers ───────────────────────── */

function assetVolatilityRange(coin: Coin): [number, number] {
  if (coin.category === 'Forex') return [0.00012, 0.00018];
  if (isCommodityInstrument(coin)) {
    return [0.00045, 0.00065];
  }
  return [0.0012, 0.002];
}

export function seedInitialTicker(
  symbol: string,
  nowMs = Date.now(),
): TickerPrice | null {
  const coin = COIN_BY_SYMBOL[symbol];
  if (!coin) return null;
  return {
    symbol,
    price: coin.price,
    prevPrice: coin.price,
    changePct24h: coin.changePct24h,
    change24h: coin.change24h,
    high24h: coin.high24h,
    low24h: coin.low24h,
    volume24h: coin.volume24h,
    trend: trendOf(coin.changePct24h),
    updatedAt: nowMs,
  };
}

export function seedAllTickers(
  symbols: string[],
  nowMs = Date.now(),
): Map<string, TickerPrice> {
  const map = new Map<string, TickerPrice>();
  for (const sym of symbols) {
    const t = seedInitialTicker(sym, nowMs);
    if (t) map.set(sym, t);
  }
  return map;
}

export function stepSimTicker(
  symbol: string,
  cur: TickerPrice | undefined,
  nowMs: number,
): TickerPrice | null {
  const coin = COIN_BY_SYMBOL[symbol] ?? COINS[0];
  if (!coin) return null;
  const base = cur?.price ?? coin.price;
  const [minVol, spanVol] = assetVolatilityRange(coin);
  const bucket = Math.floor(nowMs / 900);
  const vol = minVol + seededRand(coin.sparkSeed + bucket) * spanVol;
  const deviation = (base - coin.price) / coin.price;
  const revert = -deviation * 0.04;
  const drift =
    (seededRand(coin.sparkSeed * 2 + Math.floor(nowMs / 650)) - 0.5) * vol +
    revert;
  const newPrice = Math.min(
    Math.max(base * (1 + drift), coin.price * 0.5),
    coin.price * 1.5,
  );

  const open24h = coin.price / (1 + coin.changePct24h / 100);
  const change24h = newPrice - open24h;
  const changePct24h =
    open24h > 0 ? (change24h / open24h) * 100 : coin.changePct24h;
  const prevHigh = cur?.high24h ?? coin.high24h;
  const prevLow = cur?.low24h ?? coin.low24h;

  return {
    symbol,
    price: newPrice,
    prevPrice: base,
    changePct24h,
    change24h,
    high24h: Math.max(prevHigh, newPrice),
    low24h: Math.min(prevLow, newPrice),
    volume24h: cur?.volume24h ?? coin.volume24h,
    trend: newPrice >= base ? 'up' : 'down',
    updatedAt: nowMs,
  };
}

export function genSimulatedTrade(
  symbol: string,
  mid: number,
  seq: number,
  nowMs: number,
): MarketTrade {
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
    id: `sim_${symbol}_${nowMs}_${seq}`,
    price,
    amount,
    side,
    time: nowMs,
  };
}

export function genInitialTrades(
  symbol: string,
  mid: number,
  nowMs = Date.now(),
): MarketTrade[] {
  if (mid <= 0) return [];
  const out: MarketTrade[] = [];
  for (let i = 0; i < 20; i++) {
    const t = genSimulatedTrade(symbol, mid, i + 1, nowMs - i * 1400);
    out.push({ ...t, id: `init_${symbol}_${i}` });
  }
  return out;
}

export function stepSimOrderBookState(
  symbol: string,
  midPrice: number,
  trades: MarketTrade[],
  nowMs: number,
  gapsDetected = 0,
  resyncCount = 0,
): OrderBookState {
  const coin = COIN_BY_SYMBOL[symbol];
  const mid = midPrice > 0 ? midPrice : (coin?.price ?? 0);
  if (!coin || mid <= 0) {
    return {
      symbol,
      book: { asks: [], bids: [] },
      spread: 0,
      spreadPct: 0,
      bestBid: 0,
      bestAsk: 0,
      trades,
      seqId: 0,
      syncState: 'simulated',
      gapsDetected,
      resyncCount,
      depthCurve: [],
      updatedAt: nowMs,
    };
  }

  const p = pricePrecision(mid, symbol);
  const tick = Math.pow(10, -p);
  const seed = coin.sparkSeed;
  const bucket = Math.floor(nowMs / 350);

  const asks: OrderBookLevel[] = [];
  const bids: OrderBookLevel[] = [];
  let askTotal = 0;
  let bidTotal = 0;

  for (let i = 0; i < TOP_BOOK_LEVELS; i++) {
    const askPrice = roundTick(
      mid + tick * (i + 1) * (1 + seededRand(seed + i + bucket) * 0.4),
      p,
    );
    const bidPrice = roundTick(
      mid - tick * (i + 1) * (1 + seededRand(seed + i + 100 + bucket) * 0.4),
      p,
    );
    const surge = seededRand(seed + i * 17 + bucket * 3) > 0.8 ? 3 : 1;
    const base = (coin.volume24h / 1e9) * 0.5 + 0.2;
    const askAmt = Math.max(
      base * (1 - i * 0.03) * surge * (0.5 + seededRand(seed + i + bucket * 2)),
      0.01,
    );
    const bidAmt = Math.max(
      base *
        (1 - i * 0.03) *
        surge *
        (0.5 + seededRand(seed + i + 200 + bucket * 2)),
      0.01,
    );
    askTotal += askAmt;
    bidTotal += bidAmt;
    asks.push({
      price: askPrice,
      amount: roundTick(askAmt, 4),
      total: roundTick(askTotal, 4),
    });
    bids.push({
      price: bidPrice,
      amount: roundTick(bidAmt, 4),
      total: roundTick(bidTotal, 4),
    });
  }

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const spread = bestAsk > 0 && bestBid > 0 ? Math.max(bestAsk - bestBid, 0) : 0;
  const spreadPct = mid > 0 ? (spread / mid) * 100 : 0;

  return {
    symbol,
    book: { asks, bids },
    spread,
    spreadPct,
    bestBid,
    bestAsk,
    trades,
    seqId: bucket,
    syncState: 'simulated',
    gapsDetected,
    resyncCount,
    depthCurve: buildDepthCurve(bids, asks),
    updatedAt: nowMs,
  };
}

export function generateCandleHistory(
  symbol: string,
  tf: Timeframe,
  anchorPrice?: number,
  count = HISTORY_CANDLE_COUNT,
  nowMs = Date.now(),
): Candle[] {
  const coin = COIN_BY_SYMBOL[symbol];
  if (!coin) return [];
  const targetPrice =
    anchorPrice && anchorPrice > 0 ? anchorPrice : coin.price;
  const tfSec = TF_SECONDS[tf];
  const alignedNow = alignUtcBucket(nowMs, tfSec) as number;
  const start = alignedNow - (count - 1) * tfSec;
  const baseVol =
    coin.category === 'Forex'
      ? 0.0005 + (coin.sparkSeed % 4) * 0.00015
      : isCommodityInstrument(coin)
        ? 0.0016 + (coin.sparkSeed % 4) * 0.0004
        : 0.004 + (coin.sparkSeed % 5) * 0.002;

  let price = targetPrice * (1 - baseVol * 6);
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = (start + i * tfSec) as UTCTimestamp;
    const open = price;
    const trendBias = coin.changePct24h / 100 / count;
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
    const last = out[out.length - 1];
    last.close = targetPrice;
    last.high = Math.max(last.high, targetPrice);
    last.low = Math.min(last.low, targetPrice);
  }
  return out;
}

export function stepSimCandle(
  symbol: string,
  tf: Timeframe,
  candles: Candle[],
  livePrice: number | undefined,
  nowMs: number,
): Candle[] {
  if (candles.length === 0) return candles;
  const tfSec = TF_SECONDS[tf];
  const bucketTime = alignUtcBucket(nowMs, tfSec);
  const coin = COIN_BY_SYMBOL[symbol];
  const last = candles[candles.length - 1];

  const baseVol =
    coin?.category === 'Forex'
      ? 0.00025
      : isCommodityInstrument(coin)
        ? 0.0006
        : coin
          ? 0.0008 + (coin.sparkSeed % 7) * 0.0004
          : 0.0015;

  const drift =
    (seededRand((coin?.sparkSeed ?? 1) + Math.floor(nowMs / 2000)) - 0.5) *
    baseVol;
  const nextClose =
    livePrice && livePrice > 0
      ? livePrice
      : Math.max(last.close * (1 + drift), (coin?.price ?? 1) * 0.2);

  if ((bucketTime as number) > (last.time as number)) {
    const newBar: Candle = {
      time: bucketTime,
      open: last.close,
      high: Math.max(last.close, nextClose),
      low: Math.min(last.close, nextClose),
      close: nextClose,
      volume: Math.abs(drift) * 1000 + 10,
    };
    return [...candles.slice(-(HISTORY_CANDLE_COUNT - 1)), newBar];
  }

  const updated: Candle = {
    ...last,
    high: Math.max(last.high, nextClose),
    low: Math.min(last.low, nextClose),
    close: nextClose,
    volume: last.volume + Math.abs(drift) * 200,
  };
  return [...candles.slice(0, -1), updated];
}

/* ───────────────────────── Multiplexed Realtime Feed Runner ───────────────────────── */

interface BinanceCombinedFrame {
  stream?: string;
  data?: Record<string, unknown>;
  result?: unknown;
  id?: number;
}

interface BinanceTickerData {
  E?: number;
  s?: string;
  c?: string;
  P?: string;
  p?: string;
  h?: string;
  l?: string;
  q?: string;
}

interface BinanceAggTradeData {
  E?: number;
  s?: string;
  a?: number;
  p?: string;
  q?: string;
  T?: number;
  m?: boolean;
}

interface BinanceKlineData {
  E?: number;
  s?: string;
  k?: {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    x: boolean;
  };
}

const WS_COMBINED_BASE = 'wss://stream.binance.com:9443/stream?streams=';
const REST_BASE = 'https://api.binance.com';
const DELAYED_THRESHOLD_MS = 3500;
const STALE_RECONNECT_MS = 8000;
const INITIAL_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 15000;
const WATCHDOG_STEP_MS = 1000;
const SIM_TICKER_STEP_MS = 850;
const SIM_BOOK_STEP_MS = 340;
const SIM_CANDLE_STEP_MS = 1000;

/**
 * Unified real-time feed runner used inside `feedWorker.ts` and as the
 * main-thread fallback inside `marketStore.ts`. Zero `setInterval` calls:
 * all scheduling uses adaptive `setTimeout` chains.
 */
export class RealtimeFeedRunner {
  private readonly postOut: (msg: WorkerOutMessage) => void;
  private disposed = false;
  private symbols: string[] = [];
  private activeSymbol = 'BTCUSDT';
  private activeTimeframe: Timeframe = '15m';

  private tickers = new Map<string, TickerPrice>();
  private upstreamPrices: Record<string, number> = {};
  private binanceToApp = new Map<string, string[]>();
  private nonBinanceSymbols: string[] = [];

  private bookBuffers = new Map<string, OrderBookBuffer>();
  private candleCaches = new Map<string, CandlesState>();

  private ws: WebSocket | null = null;
  private wsOpen = false;
  private activeStreams = new Set<string>();
  private rpcSeq = 1;
  private reconnectAttempt = 0;
  private reconnectCount = 0;
  private latencyMs = 0;
  private clockOffsetMs = 0;
  private lastMessageAt = 0;
  private status: StreamStatus = 'reconnecting';
  private pingSentForDelay = false;

  private depthFetchController: AbortController | null = null;
  private klineFetchController: AbortController | null = null;
  private depthFetchInFlight = false;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private openGuardTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private simTickerTimer: ReturnType<typeof setTimeout> | null = null;
  private simBookTimer: ReturnType<typeof setTimeout> | null = null;
  private simCandleTimer: ReturnType<typeof setTimeout> | null = null;
  private simTradeSeq = 1;

  constructor(postOut: (msg: WorkerOutMessage) => void) {
    this.postOut = postOut;
  }

  public handleMessage(msg: WorkerInMessage): void {
    switch (msg.type) {
      case 'INIT':
        this.init(msg.symbols, msg.activeSymbol, msg.timeframe);
        break;
      case 'SET_ACTIVE_MARKET':
        this.setActiveMarket(msg.symbol, msg.timeframe);
        break;
      case 'SET_CANDLE_TF':
        this.setCandleTimeframe(msg.symbol, msg.timeframe);
        break;
      case 'SET_SYMBOLS':
        this.setSymbols(msg.symbols);
        break;
      case 'FORCE_BOOK_RESYNC':
        this.forceBookResync(msg.symbol);
        break;
      case 'STOP':
        this.stop();
        break;
    }
  }

  private init(
    symbols: string[],
    activeSymbol: string,
    timeframe: Timeframe,
  ): void {
    this.disposed = false;
    this.activeSymbol = activeSymbol;
    this.activeTimeframe = timeframe;
    this.rebuildSymbolMaps(symbols);
    this.tickers = seedAllTickers(this.symbols);

    void this.fetchServerClockOffset();
    this.attachActiveBook(activeSymbol);
    this.attachActiveCandles(activeSymbol, timeframe);
    this.connectWs();
    this.scheduleWatchdog();
    this.scheduleSimTickerLoop();
    this.scheduleSimBookLoop();
    this.scheduleSimCandleLoop();
    this.emitTelemetry();
  }

  private stop(): void {
    this.disposed = true;
    this.clearTimers();
    this.abortFetches();
    this.closeWs();
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.openGuardTimer) {
      clearTimeout(this.openGuardTimer);
      this.openGuardTimer = null;
    }
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.simTickerTimer) {
      clearTimeout(this.simTickerTimer);
      this.simTickerTimer = null;
    }
    if (this.simBookTimer) {
      clearTimeout(this.simBookTimer);
      this.simBookTimer = null;
    }
    if (this.simCandleTimer) {
      clearTimeout(this.simCandleTimer);
      this.simCandleTimer = null;
    }
  }

  private abortFetches(): void {
    if (this.depthFetchController) {
      this.depthFetchController.abort();
      this.depthFetchController = null;
      this.depthFetchInFlight = false;
    }
    if (this.klineFetchController) {
      this.klineFetchController.abort();
      this.klineFetchController = null;
    }
  }

  private rebuildSymbolMaps(symbols: string[]): void {
    const merged = Array.from(new Set([...symbols, this.activeSymbol]));
    this.symbols = merged;
    this.binanceToApp.clear();
    this.nonBinanceSymbols = [];

    for (const appSym of merged) {
      if (!this.tickers.has(appSym)) {
        const seeded = seedInitialTicker(appSym);
        if (seeded) this.tickers.set(appSym, seeded);
      }
      if (!hasBinanceFeed(appSym)) {
        this.nonBinanceSymbols.push(appSym);
        continue;
      }
      const bSym = toBinanceSymbol(appSym);
      const list = this.binanceToApp.get(bSym);
      if (list) {
        list.push(appSym);
      } else {
        this.binanceToApp.set(bSym, [appSym]);
      }
    }
  }

  private computeDesiredStreams(): string[] {
    const set = new Set<string>();
    for (const bSym of this.binanceToApp.keys()) {
      set.add(`${bSym.toLowerCase()}@ticker`);
    }
    if (hasBinanceFeed(this.activeSymbol)) {
      const activeBSym = toBinanceSymbol(this.activeSymbol).toLowerCase();
      const interval = BINANCE_INTERVAL[this.activeTimeframe];
      set.add(`${activeBSym}@depth@100ms`);
      set.add(`${activeBSym}@aggTrade`);
      set.add(`${activeBSym}@kline_${interval}`);
    }
    return Array.from(set);
  }

  private syncWsSubscriptions(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const desired = new Set(this.computeDesiredStreams());
    const toUnsub: string[] = [];
    const toSub: string[] = [];

    for (const s of this.activeStreams) {
      if (!desired.has(s)) toUnsub.push(s);
    }
    for (const s of desired) {
      if (!this.activeStreams.has(s)) toSub.push(s);
    }

    if (toUnsub.length > 0) {
      this.sendWsRpc('UNSUBSCRIBE', toUnsub);
      for (const s of toUnsub) this.activeStreams.delete(s);
    }
    if (toSub.length > 0) {
      this.sendWsRpc('SUBSCRIBE', toSub);
      for (const s of toSub) this.activeStreams.add(s);
    }
  }

  private sendWsRpc(method: string, params?: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const payload = params
      ? { method, params, id: this.rpcSeq++ }
      : { method, id: this.rpcSeq++ };
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      /* ignore transient socket send error */
    }
  }

  private setSymbols(symbols: string[]): void {
    this.rebuildSymbolMaps(symbols);
    this.syncWsSubscriptions();
  }

  private setActiveMarket(symbol: string, timeframe?: Timeframe): void {
    const prevSym = this.activeSymbol;
    const prevTf = this.activeTimeframe;
    this.activeSymbol = symbol;
    if (timeframe) {
      this.activeTimeframe = timeframe;
    }
    if (!this.symbols.includes(symbol)) {
      this.rebuildSymbolMaps(this.symbols);
    }

    if (prevSym !== this.activeSymbol) {
      this.attachActiveBook(this.activeSymbol);
      this.attachActiveCandles(this.activeSymbol, this.activeTimeframe);
    } else if (prevTf !== this.activeTimeframe) {
      this.attachActiveCandles(this.activeSymbol, this.activeTimeframe);
    }

    this.syncWsSubscriptions();
    this.emitTelemetry();
  }

  private setCandleTimeframe(symbol: string, timeframe: Timeframe): void {
    const changed =
      this.activeSymbol !== symbol || this.activeTimeframe !== timeframe;
    this.activeSymbol = symbol;
    this.activeTimeframe = timeframe;
    if (!this.symbols.includes(symbol)) {
      this.rebuildSymbolMaps(this.symbols);
    }
    if (changed) {
      this.attachActiveCandles(symbol, timeframe);
      this.syncWsSubscriptions();
      this.emitTelemetry();
    }
  }

  private forceBookResync(symbol: string): void {
    if (!hasBinanceFeed(symbol)) {
      const buf = this.getOrCreateBookBuffer(symbol, 'simulated');
      buf.resyncCount += 1;
      const mid =
        this.tickers.get(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price ?? 0;
      const state = stepSimOrderBookState(
        symbol,
        mid,
        buf.trades,
        Date.now(),
        buf.gapsDetected,
        buf.resyncCount,
      );
      this.postOut({ type: 'BOOK_SNAPSHOT', state });
      this.emitTelemetry();
      return;
    }

    const buf = this.getOrCreateBookBuffer(symbol, 'resyncing');
    buf.resyncCount += 1;
    buf.syncState = 'resyncing';
    buf.needsResync = false;
    buf.lastUpdateId = 0;
    buf.hasBridged = false;
    buf.bufferedDeltas = [];
    this.emitTelemetry();
    void this.fetchDepthSnapshot(symbol);
  }

  private getOrCreateBookBuffer(
    symbol: string,
    defaultState: BookSyncState = 'idle',
  ): OrderBookBuffer {
    let buf = this.bookBuffers.get(symbol);
    if (!buf) {
      buf = createOrderBookBuffer(symbol, defaultState);
      const mid =
        this.tickers.get(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price ?? 0;
      buf.trades = genInitialTrades(symbol, mid);
      this.bookBuffers.set(symbol, buf);
    }
    return buf;
  }

  private attachActiveBook(symbol: string): void {
    const mid =
      this.tickers.get(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price ?? 0;
    if (!hasBinanceFeed(symbol)) {
      const buf = this.getOrCreateBookBuffer(symbol, 'simulated');
      buf.syncState = 'simulated';
      const state = stepSimOrderBookState(
        symbol,
        mid,
        buf.trades,
        Date.now(),
        buf.gapsDetected,
        buf.resyncCount,
      );
      this.postOut({ type: 'BOOK_SNAPSHOT', state });
      return;
    }

    const buf = this.getOrCreateBookBuffer(symbol, 'syncing');
    buf.syncState = 'syncing';
    buf.lastUpdateId = 0;
    buf.hasBridged = false;
    buf.needsResync = false;
    buf.bufferedDeltas = [];

    // Emit immediate simulated placeholder while snapshot REST call resolves
    const initial = stepSimOrderBookState(
      symbol,
      mid,
      buf.trades,
      Date.now(),
      buf.gapsDetected,
      buf.resyncCount,
    );
    this.postOut({
      type: 'BOOK_SNAPSHOT',
      state: { ...initial, syncState: 'syncing' },
    });

    void this.fetchDepthSnapshot(symbol);
  }

  private attachActiveCandles(symbol: string, tf: Timeframe): void {
    const key = `${symbol}|${tf}`;
    const anchor =
      this.tickers.get(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price;
    const existing = this.candleCaches.get(key);

    if (existing && existing.source === 'binance' && existing.candles.length > 0) {
      this.postOut({ type: 'CANDLES_SNAPSHOT', state: existing });
      return;
    }

    const fallbackCandles = generateCandleHistory(symbol, tf, anchor);
    const initialState: CandlesState = {
      symbol,
      timeframe: tf,
      candles: fallbackCandles,
      indicators: computeIndicators(fallbackCandles),
      livePrice:
        anchor ?? fallbackCandles[fallbackCandles.length - 1]?.close ?? 0,
      source: 'simulated',
      loading: hasBinanceFeed(symbol),
      updatedAt: Date.now(),
    };
    this.candleCaches.set(key, initialState);
    this.postOut({ type: 'CANDLES_SNAPSHOT', state: initialState });

    if (hasBinanceFeed(symbol)) {
      void this.fetchKlinesSnapshot(symbol, tf);
    }
  }

  private async fetchServerClockOffset(): Promise<void> {
    try {
      const t0 = Date.now();
      const res = await fetch(`${REST_BASE}/api/v3/time`);
      const t1 = Date.now();
      if (!res.ok || this.disposed) return;
      const data = (await res.json()) as { serverTime?: number };
      if (typeof data.serverTime === 'number' && Number.isFinite(data.serverTime)) {
        const rtt = t1 - t0;
        const localMid = t0 + Math.round(rtt / 2);
        this.clockOffsetMs = data.serverTime - localMid;
        if (this.latencyMs === 0) {
          this.latencyMs = Math.max(1, Math.round(rtt / 2));
        }
        this.emitTelemetry();
      }
    } catch {
      /* offline or blocked — keep local clock */
    }
  }

  private async fetchDepthSnapshot(symbol: string): Promise<void> {
    if (this.disposed || !hasBinanceFeed(symbol)) return;
    if (this.depthFetchController) {
      this.depthFetchController.abort();
    }
    const controller = new AbortController();
    this.depthFetchController = controller;
    this.depthFetchInFlight = true;

    const bSym = toBinanceSymbol(symbol);
    try {
      const url = `${REST_BASE}/api/v3/depth?symbol=${encodeURIComponent(bSym)}&limit=1000`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const snapshot = (await res.json()) as BinanceDepthSnapshot;
      if (
        this.disposed ||
        controller.signal.aborted ||
        this.activeSymbol !== symbol
      ) {
        return;
      }
      const buf = this.getOrCreateBookBuffer(symbol, 'syncing');
      applyDepthSnapshot(buf, snapshot);
      if (buf.needsResync) {
        buf.resyncCount += 1;
        this.depthFetchInFlight = false;
        this.emitTelemetry();
        void this.fetchDepthSnapshot(symbol);
        return;
      }
      this.postOut({
        type: 'BOOK_SNAPSHOT',
        state: buildOrderBookState(buf),
      });
      this.emitTelemetry();
    } catch {
      /* offline / aborted — simulated fallback loop covers UI */
    } finally {
      if (this.depthFetchController === controller) {
        this.depthFetchInFlight = false;
      }
    }
  }

  private async fetchKlinesSnapshot(symbol: string, tf: Timeframe): Promise<void> {
    if (this.disposed || !hasBinanceFeed(symbol)) return;
    if (this.klineFetchController) {
      this.klineFetchController.abort();
    }
    const controller = new AbortController();
    this.klineFetchController = controller;

    const bSym = toBinanceSymbol(symbol);
    const interval = BINANCE_INTERVAL[tf];
    const key = `${symbol}|${tf}`;
    try {
      const url = `${REST_BASE}/api/v3/klines?symbol=${encodeURIComponent(bSym)}&interval=${interval}&limit=${HISTORY_CANDLE_COUNT}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Array<
        [number, string, string, string, string, string]
      >;
      if (
        this.disposed ||
        controller.signal.aborted ||
        !Array.isArray(raw) ||
        raw.length === 0
      ) {
        return;
      }

      const parsed: Candle[] = raw.map((k) => ({
        time: alignUtcBucket(k[0], TF_SECONDS[tf]),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      }));

      const live =
        this.upstreamPrices[symbol] ??
        this.tickers.get(symbol)?.price ??
        parsed[parsed.length - 1].close;
      if (live > 0 && parsed.length > 0) {
        const last = parsed[parsed.length - 1];
        parsed[parsed.length - 1] = {
          ...last,
          high: Math.max(last.high, live),
          low: Math.min(last.low, live),
          close: live,
        };
      }

      const nextState: CandlesState = {
        symbol,
        timeframe: tf,
        candles: parsed,
        indicators: computeIndicators(parsed),
        livePrice: live,
        source: 'binance',
        loading: false,
        updatedAt: Date.now(),
      };
      this.candleCaches.set(key, nextState);
      if (this.activeSymbol === symbol && this.activeTimeframe === tf) {
        this.postOut({ type: 'CANDLES_SNAPSHOT', state: nextState });
      }
    } catch {
      const existing = this.candleCaches.get(key);
      if (existing && existing.loading) {
        const cleared = { ...existing, loading: false };
        this.candleCaches.set(key, cleared);
        if (this.activeSymbol === symbol && this.activeTimeframe === tf) {
          this.postOut({ type: 'CANDLES_SNAPSHOT', state: cleared });
        }
      }
    }
  }

  private closeWs(): void {
    if (this.openGuardTimer) {
      clearTimeout(this.openGuardTimer);
      this.openGuardTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        /* noop */
      }
      this.ws = null;
    }
    this.wsOpen = false;
    this.activeStreams.clear();
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    if (this.binanceToApp.size === 0) return;

    const exp = Math.min(
      MAX_RECONNECT_MS,
      Math.round(INITIAL_RECONNECT_MS * Math.pow(1.8, this.reconnectAttempt)),
    );
    const jitter = Math.floor(Math.random() * 350);
    this.reconnectAttempt += 1;
    this.status = 'reconnecting';
    this.emitTelemetry();

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.disposed) {
        this.reconnectCount += 1;
        this.connectWs();
      }
    }, exp + jitter);
  }

  private connectWs(): void {
    if (this.disposed) return;
    const streams = this.computeDesiredStreams();
    if (streams.length === 0) {
      this.status = 'live';
      this.emitTelemetry();
      return;
    }

    this.closeWs();
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${WS_COMBINED_BASE}${streams.join('/')}`);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;
    this.activeStreams = new Set(streams);
    this.status = 'reconnecting';
    this.emitTelemetry();

    this.openGuardTimer = setTimeout(() => {
      if (!this.disposed && socket.readyState !== WebSocket.OPEN) {
        this.closeWs();
        this.scheduleReconnect();
      }
    }, 4500);

    socket.onopen = () => {
      if (this.disposed) return;
      if (this.openGuardTimer) {
        clearTimeout(this.openGuardTimer);
        this.openGuardTimer = null;
      }
      this.wsOpen = true;
      this.reconnectAttempt = 0;
      this.lastMessageAt = Date.now();
      this.pingSentForDelay = false;
      this.status = 'live';
      this.syncWsSubscriptions();

      if (hasBinanceFeed(this.activeSymbol)) {
        void this.fetchDepthSnapshot(this.activeSymbol);
        void this.fetchKlinesSnapshot(this.activeSymbol, this.activeTimeframe);
      }
      this.emitTelemetry();
    };

    socket.onmessage = (evt) => {
      if (this.disposed) return;
      this.handleWsFrame(evt.data as string);
    };

    socket.onerror = () => {
      if (this.disposed) return;
      this.closeWs();
      this.scheduleReconnect();
    };

    socket.onclose = () => {
      if (this.disposed) return;
      this.closeWs();
      this.scheduleReconnect();
    };
  }

  private updateLatencyFromEvent(eventTimeMs?: number): void {
    const now = Date.now();
    this.lastMessageAt = now;
    this.pingSentForDelay = false;
    if (this.status !== 'live') {
      this.status = 'live';
    }
    if (typeof eventTimeMs === 'number' && Number.isFinite(eventTimeMs)) {
      const sample = Math.max(1, now + this.clockOffsetMs - eventTimeMs);
      if (sample < 15_000) {
        this.latencyMs =
          this.latencyMs === 0
            ? Math.round(sample)
            : Math.round(this.latencyMs * 0.75 + sample * 0.25);
      }
    }
  }

  private handleWsFrame(raw: string): void {
    let parsed: BinanceCombinedFrame;
    try {
      parsed = JSON.parse(raw) as BinanceCombinedFrame;
    } catch {
      return;
    }

    // Response to SUBSCRIBE / UNSUBSCRIBE / LIST_SUBSCRIPTIONS ping
    if ('result' in parsed && !parsed.stream) {
      this.lastMessageAt = Date.now();
      this.pingSentForDelay = false;
      if (this.status !== 'live') {
        this.status = 'live';
        this.emitTelemetry();
      }
      return;
    }

    if (!parsed.stream || !parsed.data) return;
    const stream = parsed.stream;

    if (stream.endsWith('@ticker')) {
      this.handleTickerMessage(parsed.data as unknown as BinanceTickerData);
    } else if (stream.includes('@depth')) {
      this.handleDepthMessage(stream, parsed.data as unknown as BinanceDepthDelta);
    } else if (stream.endsWith('@aggTrade')) {
      this.handleAggTradeMessage(parsed.data as unknown as BinanceAggTradeData);
    } else if (stream.includes('@kline_')) {
      this.handleKlineMessage(parsed.data as unknown as BinanceKlineData);
    }
  }

  private handleTickerMessage(d: BinanceTickerData): void {
    if (!d.s || !d.c) return;
    const bSym = d.s.toUpperCase();
    const targets = this.binanceToApp.get(bSym);
    if (!targets || targets.length === 0) return;

    const newPrice = parseFloat(d.c);
    if (!Number.isFinite(newPrice) || newPrice <= 0) return;

    this.updateLatencyFromEvent(d.E);
    const changePct = parseFloat(d.P ?? '');
    const change24h = parseFloat(d.p ?? '');
    const high24h = parseFloat(d.h ?? '');
    const low24h = parseFloat(d.l ?? '');
    const volume24h = parseFloat(d.q ?? '');
    const now = Date.now();

    const updates: TickerPrice[] = [];
    const upstreamUpdates: Record<string, number> = {};

    for (const sym of targets) {
      const coin = COIN_BY_SYMBOL[sym];
      const cur = this.tickers.get(sym);
      const prevPrice = cur?.price ?? coin?.price ?? newPrice;
      const next: TickerPrice = {
        symbol: sym,
        price: newPrice,
        prevPrice,
        changePct24h: Number.isFinite(changePct)
          ? changePct
          : (cur?.changePct24h ?? coin?.changePct24h ?? 0),
        change24h: Number.isFinite(change24h)
          ? change24h
          : (cur?.change24h ?? coin?.change24h ?? 0),
        high24h: Number.isFinite(high24h)
          ? high24h
          : (cur?.high24h ?? coin?.high24h ?? newPrice),
        low24h: Number.isFinite(low24h)
          ? low24h
          : (cur?.low24h ?? coin?.low24h ?? newPrice),
        volume24h: Number.isFinite(volume24h)
          ? volume24h
          : (cur?.volume24h ?? coin?.volume24h ?? 0),
        trend:
          newPrice === prevPrice
            ? (cur?.trend ?? trendOf(coin?.changePct24h ?? 0))
            : newPrice > prevPrice
              ? 'up'
              : 'down',
        updatedAt: now,
      };
      this.tickers.set(sym, next);
      this.upstreamPrices[sym] = newPrice;
      upstreamUpdates[sym] = newPrice;
      updates.push(next);
    }

    if (updates.length > 0) {
      this.postOut({
        type: 'TICKER_BATCH',
        updates,
        upstreamPrices: upstreamUpdates,
        lastMessageAt: now,
      });
    }
  }

  private handleDepthMessage(stream: string, delta: BinanceDepthDelta): void {
    const activeBSym = toBinanceSymbol(this.activeSymbol).toLowerCase();
    if (!stream.startsWith(`${activeBSym}@depth`)) return;
    if (typeof delta.U !== 'number' || typeof delta.u !== 'number') return;

    this.updateLatencyFromEvent(delta.E);
    const buf = this.getOrCreateBookBuffer(this.activeSymbol, 'syncing');
    const applied = processDepthDelta(buf, delta);

    if (buf.needsResync && !this.depthFetchInFlight) {
      buf.resyncCount += 1;
      buf.needsResync = false;
      this.emitTelemetry();
      void this.fetchDepthSnapshot(this.activeSymbol);
      return;
    }

    if (applied) {
      this.postOut({
        type: 'BOOK_SNAPSHOT',
        state: buildOrderBookState(buf),
      });
    }
  }

  private handleAggTradeMessage(t: BinanceAggTradeData): void {
    if (!t.s || !t.p || !t.q) return;
    const activeBSym = toBinanceSymbol(this.activeSymbol);
    if (t.s.toUpperCase() !== activeBSym) return;

    const price = parseFloat(t.p);
    const amount = parseFloat(t.q);
    if (!Number.isFinite(price) || !Number.isFinite(amount) || amount <= 0) {
      return;
    }

    this.updateLatencyFromEvent(t.E ?? t.T);
    const now = Date.now();
    const buf = this.getOrCreateBookBuffer(this.activeSymbol, 'syncing');
    const trade: MarketTrade = {
      id: `agg_${t.a ?? t.T ?? now}`,
      price,
      amount: roundTick(amount, 4),
      side: t.m ? 'sell' : 'buy',
      time: t.T ?? now,
    };
    pushMarketTrade(buf, trade);

    // Real-time trade price also feeds the active symbol critical tick
    const cur = this.tickers.get(this.activeSymbol);
    if (cur && cur.price !== price) {
      const next: TickerPrice = {
        ...cur,
        prevPrice: cur.price,
        price,
        high24h: cur.high24h !== undefined ? Math.max(cur.high24h, price) : price,
        low24h: cur.low24h !== undefined ? Math.min(cur.low24h, price) : price,
        trend: price >= cur.price ? 'up' : 'down',
        updatedAt: now,
      };
      this.tickers.set(this.activeSymbol, next);
      this.upstreamPrices[this.activeSymbol] = price;
      this.postOut({
        type: 'TICKER_BATCH',
        updates: [next],
        upstreamPrices: { [this.activeSymbol]: price },
        lastMessageAt: now,
      });
    }

    if (buf.syncState === 'synced') {
      this.postOut({
        type: 'BOOK_SNAPSHOT',
        state: buildOrderBookState(buf),
      });
    }
  }

  private handleKlineMessage(msg: BinanceKlineData): void {
    const k = msg.k;
    if (!k || !msg.s) return;
    const activeBSym = toBinanceSymbol(this.activeSymbol);
    if (msg.s.toUpperCase() !== activeBSym) return;

    const open = parseFloat(k.o);
    const high = parseFloat(k.h);
    const low = parseFloat(k.l);
    const close = parseFloat(k.c);
    const volume = parseFloat(k.v);
    if (!Number.isFinite(open) || !Number.isFinite(close) || close <= 0) return;

    this.updateLatencyFromEvent(msg.E);
    const tf = this.activeTimeframe;
    const key = `${this.activeSymbol}|${tf}`;
    const existing = this.candleCaches.get(key);
    const baseCandles =
      existing?.candles ??
      generateCandleHistory(this.activeSymbol, tf, close);

    const incoming: Candle = {
      time: alignUtcBucket(k.t, TF_SECONDS[tf]),
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
    };

    const nextCandles = mergeKlineUpdate(baseCandles, incoming);
    const nextState: CandlesState = {
      symbol: this.activeSymbol,
      timeframe: tf,
      candles: nextCandles,
      indicators: computeIndicators(nextCandles),
      livePrice: close,
      source: 'binance',
      loading: false,
      updatedAt: Date.now(),
    };
    this.candleCaches.set(key, nextState);
    this.postOut({ type: 'CANDLES_SNAPSHOT', state: nextState });
  }

  private scheduleWatchdog(): void {
    if (this.disposed) return;
    this.watchdogTimer = setTimeout(() => {
      if (this.disposed) return;
      const now = Date.now();
      if (this.wsOpen && this.binanceToApp.size > 0) {
        const silentFor = now - this.lastMessageAt;
        if (silentFor >= STALE_RECONNECT_MS) {
          this.closeWs();
          this.scheduleReconnect();
        } else if (silentFor >= DELAYED_THRESHOLD_MS) {
          if (this.status !== 'delayed') {
            this.status = 'delayed';
            this.emitTelemetry();
          }
          if (!this.pingSentForDelay) {
            this.pingSentForDelay = true;
            this.sendWsRpc('LIST_SUBSCRIPTIONS');
          }
        } else if (this.status !== 'live') {
          this.status = 'live';
          this.emitTelemetry();
        } else {
          this.emitTelemetry();
        }
      }
      this.scheduleWatchdog();
    }, WATCHDOG_STEP_MS);
  }

  private scheduleSimTickerLoop(): void {
    if (this.disposed) return;
    this.simTickerTimer = setTimeout(() => {
      if (this.disposed) return;
      const targets = this.wsOpen ? this.nonBinanceSymbols : this.symbols;
      if (targets.length > 0) {
        const now = Date.now();
        const updates: TickerPrice[] = [];
        const upstreamUpdates: Record<string, number> = {};
        for (const sym of targets) {
          const next = stepSimTicker(sym, this.tickers.get(sym), now);
          if (next) {
            this.tickers.set(sym, next);
            if (!hasBinanceFeed(sym)) {
              this.upstreamPrices[sym] = next.price;
              upstreamUpdates[sym] = next.price;
            }
            updates.push(next);
          }
        }
        if (updates.length > 0) {
          this.postOut({
            type: 'TICKER_BATCH',
            updates,
            upstreamPrices: upstreamUpdates,
            lastMessageAt: this.wsOpen ? this.lastMessageAt : now,
          });
        }
      }
      this.scheduleSimTickerLoop();
    }, SIM_TICKER_STEP_MS);
  }

  private scheduleSimBookLoop(): void {
    if (this.disposed) return;
    this.simBookTimer = setTimeout(() => {
      if (this.disposed) return;
      const sym = this.activeSymbol;
      const activeIsBinance = hasBinanceFeed(sym);
      const buf = this.getOrCreateBookBuffer(
        sym,
        activeIsBinance ? 'syncing' : 'simulated',
      );
      const needsSimBook =
        !activeIsBinance || !this.wsOpen || buf.syncState !== 'synced';

      if (needsSimBook) {
        const now = Date.now();
        const mid =
          this.tickers.get(sym)?.price ?? COIN_BY_SYMBOL[sym]?.price ?? 0;
        if (mid > 0) {
          this.simTradeSeq += 1;
          if (this.simTradeSeq % 2 === 0) {
            pushMarketTrade(
              buf,
              genSimulatedTrade(sym, mid, this.simTradeSeq, now),
            );
          }
          const state = stepSimOrderBookState(
            sym,
            mid,
            buf.trades,
            now,
            buf.gapsDetected,
            buf.resyncCount,
          );
          if (activeIsBinance && !this.wsOpen) {
            state.syncState = 'simulated';
          } else if (activeIsBinance) {
            state.syncState = buf.syncState;
          }
          this.postOut({ type: 'BOOK_SNAPSHOT', state });
        }
      }
      this.scheduleSimBookLoop();
    }, SIM_BOOK_STEP_MS);
  }

  private scheduleSimCandleLoop(): void {
    if (this.disposed) return;
    this.simCandleTimer = setTimeout(() => {
      if (this.disposed) return;
      const sym = this.activeSymbol;
      const tf = this.activeTimeframe;
      const key = `${sym}|${tf}`;
      const existing = this.candleCaches.get(key);
      const activeIsBinance = hasBinanceFeed(sym);

      if (!activeIsBinance || !this.wsOpen || existing?.source !== 'binance') {
        const now = Date.now();
        const live = this.tickers.get(sym)?.price;
        const baseCandles =
          existing?.candles ?? generateCandleHistory(sym, tf, live, HISTORY_CANDLE_COUNT, now);
        const nextCandles = stepSimCandle(sym, tf, baseCandles, live, now);
        const nextState: CandlesState = {
          symbol: sym,
          timeframe: tf,
          candles: nextCandles,
          indicators: computeIndicators(nextCandles),
          livePrice:
            live ?? nextCandles[nextCandles.length - 1]?.close ?? 0,
          source: 'simulated',
          loading: false,
          updatedAt: now,
        };
        this.candleCaches.set(key, nextState);
        this.postOut({ type: 'CANDLES_SNAPSHOT', state: nextState });
      }
      this.scheduleSimCandleLoop();
    }, SIM_CANDLE_STEP_MS);
  }

  private resolveSourceMode(): FeedSourceMode {
    if (!this.wsOpen || this.binanceToApp.size === 0) {
      return 'worker-sim';
    }
    return hasBinanceFeed(this.activeSymbol) ? 'ws-live' : 'hybrid';
  }

  private emitTelemetry(): void {
    const buf = this.bookBuffers.get(this.activeSymbol);
    const activeUpstream =
      this.upstreamPrices[this.activeSymbol] ??
      this.tickers.get(this.activeSymbol)?.price ??
      0;

    this.postOut({
      type: 'TELEMETRY',
      telemetry: {
        status:
          this.binanceToApp.size === 0
            ? 'live'
            : this.wsOpen
              ? this.status
              : 'reconnecting',
        sourceMode: this.resolveSourceMode(),
        latencyMs: this.latencyMs,
        clockOffsetMs: this.clockOffsetMs,
        lastMessageAt: this.lastMessageAt,
        reconnectCount: this.reconnectCount,
        upstreamPrice: activeUpstream,
        activeSymbol: this.activeSymbol,
        bookSyncState: buf?.syncState ?? (hasBinanceFeed(this.activeSymbol) ? 'syncing' : 'simulated'),
        bookSeqId: buf ? (buf.prevU || buf.lastUpdateId) : 0,
        gapsDetected: buf?.gapsDetected ?? 0,
        resyncCount: buf?.resyncCount ?? 0,
      },
    });
  }
}
