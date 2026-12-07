import { useCallback } from 'react';
import type { MarketTrade, OrderBook } from '@/types';
import type { BookSyncState, DepthPoint } from '@/realtime/types';
import { useForceBookResync, useOrderBookStore } from './useMarketStore';

export interface UseOrderBookResult {
  book: OrderBook;
  spread: number;
  spreadPct: number;
  trades: MarketTrade[];
  seqId: number;
  syncState: BookSyncState;
  gapsDetected: number;
  resyncCount: number;
  depthCurve: DepthPoint[];
  forceResync: () => void;
}

/**
 * Sequence-validated live order book + recent market trades tape,
 * backed by the multiplexed Web Worker + `useSyncExternalStore` market store.
 */
export function useOrderBook(
  symbol: string,
  midPrice = 0,
): UseOrderBookResult {
  const state = useOrderBookStore(symbol);
  const triggerResync = useForceBookResync();

  const forceResync = useCallback(() => {
    triggerResync(symbol);
  }, [triggerResync, symbol]);

  const spreadPct =
    state.spreadPct > 0 || midPrice <= 0
      ? state.spreadPct
      : (state.spread / midPrice) * 100;

  return {
    book: state.book,
    spread: state.spread,
    spreadPct,
    trades: state.trades,
    seqId: state.seqId,
    syncState: state.syncState,
    gapsDetected: state.gapsDetected,
    resyncCount: state.resyncCount,
    depthCurve: state.depthCurve,
    forceResync,
  };
}
