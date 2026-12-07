import type { Timeframe } from '@/types';
import type { Candle, CandleIndicators } from '@/realtime/types';
import { useCandlesStore } from './useMarketStore';

export type { Candle } from '@/realtime/types';

export interface UseCandlesResult {
  candles: Candle[];
  livePrice: number;
  source: 'binance' | 'simulated';
  indicators: CandleIndicators;
}

/**
 * UTC-aligned historical + live klines and worker-computed technical indicators,
 * backed by the multiplexed Web Worker + `useSyncExternalStore` market store.
 */
export function useCandles(
  symbol: string,
  tf: Timeframe,
  livePrice?: number,
): UseCandlesResult {
  const state = useCandlesStore(symbol, tf);
  return {
    candles: state.candles,
    livePrice: state.livePrice > 0 ? state.livePrice : (livePrice ?? 0),
    source: state.source,
    indicators: state.indicators,
  };
}
