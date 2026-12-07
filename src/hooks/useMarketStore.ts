import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { TickerPrice, Timeframe } from '@/types';
import { marketStore } from '@/realtime/marketStore';
import type {
  CandlesState,
  OrderBookState,
  StreamTelemetry,
  TopOfBookSnapshot,
} from '@/realtime/types';

/** Cell-level selector for a single symbol's latest ticker price. */
export function useSymbolPrice(symbol: string): TickerPrice | undefined {
  const subscribe = useCallback(
    (listener: () => void) => marketStore.subscribeSymbol(symbol, listener),
    [symbol],
  );
  const getSnapshot = useCallback(
    () => marketStore.getSymbolPrice(symbol),
    [symbol],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Critical-lane selector for the active symbol's last price and best bid/ask. */
export function useActiveTopOfBook(symbol: string): TopOfBookSnapshot {
  const subscribe = useCallback(
    (listener: () => void) => marketStore.subscribeTopOfBook(symbol, listener),
    [symbol],
  );
  const getSnapshot = useCallback(
    () => marketStore.getTopOfBook(symbol),
    [symbol],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Stream health, latency, clock offset, sequence sync, and integrity telemetry. */
export function useStreamTelemetry(): StreamTelemetry {
  return useSyncExternalStore(
    marketStore.subscribeTelemetry,
    marketStore.getTelemetrySnapshot,
    marketStore.getTelemetrySnapshot,
  );
}

/** Throttled (~12.5fps) snapshot Map of all tracked market tickers. */
export function useMarketPricesMap(): Map<string, TickerPrice> {
  return useSyncExternalStore(
    marketStore.subscribeMarketsMap,
    marketStore.getMarketsMapSnapshot,
    marketStore.getMarketsMapSnapshot,
  );
}

/** Throttled (~12.5fps) sequence-validated order book, depth curve, and trades. */
export function useOrderBookStore(symbol: string): OrderBookState {
  useEffect(() => {
    marketStore.setActiveMarket(symbol);
  }, [symbol]);

  const subscribe = useCallback(
    (listener: () => void) => marketStore.subscribeOrderBook(symbol, listener),
    [symbol],
  );
  const getSnapshot = useCallback(
    () => marketStore.getOrderBookSnapshot(symbol),
    [symbol],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Historical + live UTC-aligned candles and worker-computed indicators. */
export function useCandlesStore(symbol: string, tf: Timeframe): CandlesState {
  useEffect(() => {
    marketStore.setCandleSubscription(symbol, tf);
  }, [symbol, tf]);

  const subscribe = useCallback(
    (listener: () => void) => marketStore.subscribeCandles(symbol, tf, listener),
    [symbol, tf],
  );
  const getSnapshot = useCallback(
    () => marketStore.getCandlesSnapshot(symbol, tf),
    [symbol, tf],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Stable callback to trigger an explicit REST snapshot resync for a book. */
export function useForceBookResync(): (symbol?: string) => void {
  return useCallback((symbol?: string) => {
    marketStore.forceBookResync(symbol);
  }, []);
}
