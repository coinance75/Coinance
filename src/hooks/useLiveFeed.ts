import { useEffect, useMemo } from 'react';
import type { TickerPrice } from '@/types';
import { marketStore } from '@/realtime/marketStore';
import { useMarketPricesMap, useStreamTelemetry } from './useMarketStore';

export interface LiveFeedState {
  prices: Record<string, TickerPrice>;
  source: 'binance' | 'simulated';
}

/**
 * Live price feed for a set of symbols, backed by the multiplexed
 * Web Worker + `useSyncExternalStore` external market store.
 */
export function useLiveFeed(symbols: string[]): LiveFeedState {
  const symbolsKey = symbols.join('|');

  useEffect(() => {
    if (symbols.length > 0) {
      marketStore.ensureSymbols(symbols);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey]);

  const pricesMap = useMarketPricesMap();
  const telemetry = useStreamTelemetry();

  const prices = useMemo(() => {
    const out: Record<string, TickerPrice> = {};
    for (let i = 0; i < symbols.length; i++) {
      const sym = symbols[i];
      const entry = pricesMap.get(sym);
      if (entry) {
        out[sym] = entry;
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricesMap, symbolsKey]);

  const source: 'binance' | 'simulated' =
    telemetry.sourceMode === 'worker-sim' ? 'simulated' : 'binance';

  return { prices, source };
}
