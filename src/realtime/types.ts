import type { CandlestickData, UTCTimestamp } from 'lightweight-charts';
import type {
  MarketTrade,
  OrderBook,
  TickerPrice,
  Timeframe,
  Trend,
} from '@/types';

export type StreamStatus = 'live' | 'delayed' | 'reconnecting';

export type FeedSourceMode = 'ws-live' | 'hybrid' | 'worker-sim';

export type BookSyncState =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'resyncing'
  | 'simulated';

export interface StreamTelemetry {
  status: StreamStatus;
  sourceMode: FeedSourceMode;
  latencyMs: number;
  clockOffsetMs: number;
  lastMessageAt: number;
  reconnectCount: number;
  workerActive: boolean;
  upstreamPrice: number;
  displayedPrice: number;
  upstreamDriftPct: number;
  integrityOk: boolean;
  activeSymbol: string;
  bookSyncState: BookSyncState;
  bookSeqId: number;
  gapsDetected: number;
  resyncCount: number;
}

export type IndicatorKey = 'MA' | 'EMA' | 'BB' | 'VWAP' | 'RSI' | 'MACD';

export interface TimeSeriesPoint {
  time: UTCTimestamp;
  value: number;
}

export interface BollingerPoint {
  time: UTCTimestamp;
  upper: number;
  middle: number;
  lower: number;
}

export interface MacdPoint {
  time: UTCTimestamp;
  macd: number;
  signal: number;
  histogram: number;
}

export interface CandleIndicators {
  ma7: TimeSeriesPoint[];
  ma25: TimeSeriesPoint[];
  ema12: TimeSeriesPoint[];
  ema26: TimeSeriesPoint[];
  bb: BollingerPoint[];
  vwap: TimeSeriesPoint[];
  rsi14: TimeSeriesPoint[];
  macd: MacdPoint[];
}

export interface ChartPriceLineSpec {
  id: string;
  price: number;
  title: string;
  color: string;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  lineWidth?: number;
  axisLabelVisible?: boolean;
  kind?: 'order' | 'position' | 'tp' | 'sl' | 'liquidation' | 'entry';
}

export interface DepthPoint {
  price: number;
  amount: number;
  cumulative: number;
  side: 'bid' | 'ask';
}

export interface OrderBookState {
  symbol: string;
  book: OrderBook;
  spread: number;
  spreadPct: number;
  bestBid: number;
  bestAsk: number;
  trades: MarketTrade[];
  seqId: number;
  syncState: BookSyncState;
  gapsDetected: number;
  resyncCount: number;
  depthCurve: DepthPoint[];
  updatedAt: number;
}

export interface Candle extends CandlestickData<UTCTimestamp> {
  volume: number;
}

export interface CandlesState {
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  indicators: CandleIndicators;
  livePrice: number;
  source: 'binance' | 'simulated';
  loading: boolean;
  updatedAt: number;
}

export interface TopOfBookSnapshot {
  symbol: string;
  price: number;
  prevPrice: number;
  trend: Trend;
  bestBid: number;
  bestAsk: number;
  spread: number;
  spreadPct: number;
  updatedAt: number;
}

export interface BinanceDepthDelta {
  U: number;
  u: number;
  b: Array<[string, string]>;
  a: Array<[string, string]>;
  E?: number;
}

export interface BinanceDepthSnapshot {
  lastUpdateId: number;
  bids: Array<[string, string]>;
  asks: Array<[string, string]>;
}

export type WorkerInMessage =
  | {
      type: 'INIT';
      symbols: string[];
      activeSymbol: string;
      timeframe: Timeframe;
    }
  | {
      type: 'SET_ACTIVE_MARKET';
      symbol: string;
      timeframe?: Timeframe;
    }
  | {
      type: 'SET_CANDLE_TF';
      symbol: string;
      timeframe: Timeframe;
    }
  | {
      type: 'SET_SYMBOLS';
      symbols: string[];
    }
  | {
      type: 'FORCE_BOOK_RESYNC';
      symbol: string;
    }
  | {
      type: 'STOP';
    };

export type WorkerOutMessage =
  | {
      type: 'TICKER_BATCH';
      updates: TickerPrice[];
      upstreamPrices: Record<string, number>;
      lastMessageAt: number;
    }
  | {
      type: 'BOOK_SNAPSHOT';
      state: OrderBookState;
    }
  | {
      type: 'CANDLES_SNAPSHOT';
      state: CandlesState;
    }
  | {
      type: 'TELEMETRY';
      telemetry: Partial<StreamTelemetry>;
    };
