import type { TickerPrice, Timeframe } from '@/types';
import { COIN_BY_SYMBOL, COINS, hasBinanceFeed } from '@/data/coins';
import {
  computeIndicators,
  computeIntegrity,
  EMPTY_INDICATORS,
  generateCandleHistory,
  genInitialTrades,
  RealtimeFeedRunner,
  seedAllTickers,
  seedInitialTicker,
  stepSimOrderBookState,
  syncCandlesWithPrice,
} from './engineCore';
import type {
  CandlesState,
  OrderBookState,
  StreamTelemetry,
  TopOfBookSnapshot,
  WorkerInMessage,
  WorkerOutMessage,
} from './types';

type Listener = () => void;

const THROTTLED_FLUSH_MS = 80; // ~12.5fps for non-critical tables, book rows & telemetry
const DEFAULT_SYMBOL = 'BTCUSDT';
const DEFAULT_TIMEFRAME: Timeframe = '15m';

function scheduleNextFrame(cb: (ts: number) => void): number {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(cb);
  }
  return setTimeout(() => cb(Date.now()), 16) as unknown as number;
}

function cancelScheduledFrame(id: number): void {
  if (typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(id);
  } else {
    clearTimeout(id);
  }
}

function nowTime(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function buildTopOfBook(
  symbol: string,
  ticker: TickerPrice | undefined,
  bookState: OrderBookState | undefined,
): TopOfBookSnapshot {
  const coin = COIN_BY_SYMBOL[symbol];
  const price = ticker?.price ?? coin?.price ?? 0;
  const prevPrice = ticker?.prevPrice ?? price;
  const trend = ticker?.trend ?? (price >= prevPrice ? 'up' : 'down');
  const bestBid = bookState?.bestBid ?? bookState?.book.bids[0]?.price ?? 0;
  const bestAsk = bookState?.bestAsk ?? bookState?.book.asks[0]?.price ?? 0;
  const spread =
    bestAsk > 0 && bestBid > 0
      ? Math.max(bestAsk - bestBid, 0)
      : (bookState?.spread ?? 0);
  const spreadPct =
    price > 0 ? (spread / price) * 100 : (bookState?.spreadPct ?? 0);

  return {
    symbol,
    price,
    prevPrice,
    trend,
    bestBid,
    bestAsk,
    spread,
    spreadPct,
    updatedAt: Math.max(ticker?.updatedAt ?? 0, bookState?.updatedAt ?? 0),
  };
}

function topOfBookEqual(a: TopOfBookSnapshot, b: TopOfBookSnapshot): boolean {
  return (
    a.symbol === b.symbol &&
    a.price === b.price &&
    a.prevPrice === b.prevPrice &&
    a.trend === b.trend &&
    a.bestBid === b.bestBid &&
    a.bestAsk === b.bestAsk &&
    a.spread === b.spread &&
    a.spreadPct === b.spreadPct
  );
}

function telemetryEqual(a: StreamTelemetry, b: StreamTelemetry): boolean {
  return (
    a.status === b.status &&
    a.sourceMode === b.sourceMode &&
    a.latencyMs === b.latencyMs &&
    a.clockOffsetMs === b.clockOffsetMs &&
    a.lastMessageAt === b.lastMessageAt &&
    a.reconnectCount === b.reconnectCount &&
    a.workerActive === b.workerActive &&
    a.upstreamPrice === b.upstreamPrice &&
    a.displayedPrice === b.displayedPrice &&
    a.upstreamDriftPct === b.upstreamDriftPct &&
    a.integrityOk === b.integrityOk &&
    a.activeSymbol === b.activeSymbol &&
    a.bookSyncState === b.bookSyncState &&
    a.bookSeqId === b.bookSeqId &&
    a.gapsDetected === b.gapsDetected &&
    a.resyncCount === b.resyncCount
  );
}

class MarketExternalStore {
  private started = false;
  private worker: Worker | null = null;
  private fallbackRunner: RealtimeFeedRunner | null = null;
  private workerActive = false;

  private trackedSymbols: string[] = COINS.map((c) => c.symbol);
  private activeSymbol = DEFAULT_SYMBOL;
  private activeTimeframe: Timeframe = DEFAULT_TIMEFRAME;

  // Committed snapshots read by useSyncExternalStore (referentially stable between flushes)
  private committedTickers: Map<string, TickerPrice>;
  private committedTickersSnapshot: Map<string, TickerPrice>;
  private committedPricesRecord: Record<string, TickerPrice>;
  private committedBooks = new Map<string, OrderBookState>();
  private committedCandles = new Map<string, CandlesState>();
  private topOfBookSnapshots = new Map<string, TopOfBookSnapshot>();
  private committedTelemetry: StreamTelemetry;

  // Pending buffers populated by Worker / fallback runner and drained on rAF lanes
  private pendingTickers = new Map<string, TickerPrice>();
  private pendingMapSymbols = new Set<string>();
  private pendingUpstreamPrices: Record<string, number> = {};
  private pendingBooks = new Map<string, OrderBookState>();
  private pendingCandles = new Map<string, CandlesState>();
  private pendingTelemetry: Partial<StreamTelemetry> = {};

  private criticalDirty = false;
  private throttledDirty = false;
  private telemetryUrgent = false;
  private rafId: number | null = null;
  private lastThrottledFlushTs = -THROTTLED_FLUSH_MS;

  // Subscriber registries
  private symbolListeners = new Map<string, Set<Listener>>();
  private topOfBookListeners = new Map<string, Set<Listener>>();
  private orderBookListeners = new Map<string, Set<Listener>>();
  private candlesListeners = new Map<string, Set<Listener>>();
  private marketsMapListeners = new Set<Listener>();
  private telemetryListeners = new Set<Listener>();

  constructor() {
    const initialMap = seedAllTickers(this.trackedSymbols);
    this.committedTickers = initialMap;
    this.committedTickersSnapshot = new Map(initialMap);
    this.committedPricesRecord = Object.fromEntries(initialMap);

    const activeSeed = initialMap.get(this.activeSymbol)?.price ?? 0;
    this.committedTelemetry = {
      status: hasBinanceFeed(this.activeSymbol) ? 'reconnecting' : 'live',
      sourceMode: 'worker-sim',
      latencyMs: 0,
      clockOffsetMs: 0,
      lastMessageAt: 0,
      reconnectCount: 0,
      workerActive: false,
      upstreamPrice: activeSeed,
      displayedPrice: activeSeed,
      upstreamDriftPct: 0,
      integrityOk: true,
      activeSymbol: this.activeSymbol,
      bookSyncState: hasBinanceFeed(this.activeSymbol) ? 'syncing' : 'simulated',
      bookSeqId: 0,
      gapsDetected: 0,
      resyncCount: 0,
    };
  }

  /* ───────────────────────── Lifecycle & Worker Boot ───────────────────────── */

  public ensureStarted(): void {
    if (this.started) return;
    this.started = true;

    const initMsg: WorkerInMessage = {
      type: 'INIT',
      symbols: this.trackedSymbols,
      activeSymbol: this.activeSymbol,
      timeframe: this.activeTimeframe,
    };

    if (typeof Worker !== 'undefined') {
      try {
        const w = new Worker(new URL('./feedWorker.ts', import.meta.url), {
          type: 'module',
        });
        w.onmessage = (evt: MessageEvent<WorkerOutMessage>) => {
          if (evt.data) {
            this.handleEngineMessage(evt.data);
          }
        };
        w.onerror = () => {
          this.switchToMainThreadFallback();
        };
        w.onmessageerror = () => {
          this.switchToMainThreadFallback();
        };
        this.worker = w;
        this.workerActive = true;
        this.pendingTelemetry.workerActive = true;
        this.telemetryUrgent = true;
        this.scheduleRaf();
        w.postMessage(initMsg);
        return;
      } catch {
        /* Worker unavailable or blocked by CSP — fall back seamlessly */
      }
    }

    this.bootFallbackRunner(initMsg);
  }

  private switchToMainThreadFallback(): void {
    if (this.fallbackRunner) return;
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        /* noop */
      }
      this.worker = null;
    }
    this.workerActive = false;
    this.bootFallbackRunner({
      type: 'INIT',
      symbols: this.trackedSymbols,
      activeSymbol: this.activeSymbol,
      timeframe: this.activeTimeframe,
    });
  }

  private bootFallbackRunner(initMsg: WorkerInMessage): void {
    this.workerActive = false;
    this.pendingTelemetry.workerActive = false;
    this.telemetryUrgent = true;
    this.scheduleRaf();
    const runner = new RealtimeFeedRunner((msg) => {
      this.handleEngineMessage(msg);
    });
    this.fallbackRunner = runner;
    runner.handleMessage(initMsg);
  }

  private postToEngine(msg: WorkerInMessage): void {
    if (!this.started) {
      this.ensureStarted();
    }
    if (this.worker) {
      try {
        this.worker.postMessage(msg);
        return;
      } catch {
        this.switchToMainThreadFallback();
      }
    }
    this.fallbackRunner?.handleMessage(msg);
  }

  /* ───────────────────────── Public Control API ───────────────────────── */

  public ensureSymbols = (symbols: string[]): void => {
    let added = false;
    const set = new Set(this.trackedSymbols);
    for (const sym of symbols) {
      if (!set.has(sym)) {
        set.add(sym);
        added = true;
        const seeded = seedInitialTicker(sym);
        if (seeded && !this.committedTickers.has(sym)) {
          this.committedTickers.set(sym, seeded);
          this.pendingMapSymbols.add(sym);
          this.throttledDirty = true;
        }
      }
    }
    if (added) {
      this.trackedSymbols = Array.from(set);
      if (this.started) {
        this.postToEngine({ type: 'SET_SYMBOLS', symbols: this.trackedSymbols });
      }
      this.scheduleRaf();
    } else if (!this.started) {
      this.ensureStarted();
    }
  };

  public setActiveMarket = (symbol: string, timeframe?: Timeframe): void => {
    const nextTf = timeframe ?? this.activeTimeframe;
    const symChanged = this.activeSymbol !== symbol;
    const tfChanged = this.activeTimeframe !== nextTf;

    if (!this.trackedSymbols.includes(symbol)) {
      this.trackedSymbols = [...this.trackedSymbols, symbol];
      const seeded = seedInitialTicker(symbol);
      if (seeded && !this.committedTickers.has(symbol)) {
        this.committedTickers.set(symbol, seeded);
      }
    }

    if (!this.started) {
      this.activeSymbol = symbol;
      this.activeTimeframe = nextTf;
      this.ensureStarted();
      return;
    }

    if (!symChanged && !tfChanged) return;
    this.activeSymbol = symbol;
    this.activeTimeframe = nextTf;
    this.postToEngine({
      type: 'SET_ACTIVE_MARKET',
      symbol,
      timeframe: nextTf,
    });
  };

  public setCandleSubscription = (symbol: string, timeframe: Timeframe): void => {
    if (!this.trackedSymbols.includes(symbol)) {
      this.trackedSymbols = [...this.trackedSymbols, symbol];
    }
    if (!this.started) {
      this.activeSymbol = symbol;
      this.activeTimeframe = timeframe;
      this.ensureStarted();
      return;
    }
    if (this.activeSymbol === symbol && this.activeTimeframe === timeframe) {
      return;
    }
    this.activeSymbol = symbol;
    this.activeTimeframe = timeframe;
    this.postToEngine({
      type: 'SET_CANDLE_TF',
      symbol,
      timeframe,
    });
  };

  public forceBookResync = (symbol?: string): void => {
    const target = symbol ?? this.activeSymbol;
    this.postToEngine({ type: 'FORCE_BOOK_RESYNC', symbol: target });
  };

  /* ───────────────────────── Engine Message Ingestion ───────────────────────── */

  private handleEngineMessage(msg: WorkerOutMessage): void {
    switch (msg.type) {
      case 'TICKER_BATCH': {
        for (let i = 0; i < msg.updates.length; i++) {
          const t = msg.updates[i];
          this.pendingTickers.set(t.symbol, t);
          this.pendingMapSymbols.add(t.symbol);
          if (t.symbol === this.activeSymbol) {
            this.criticalDirty = true;
          }
          this.throttledDirty = true;
        }
        for (const [sym, price] of Object.entries(msg.upstreamPrices)) {
          this.pendingUpstreamPrices[sym] = price;
        }
        if (msg.lastMessageAt > (this.pendingTelemetry.lastMessageAt ?? 0)) {
          this.pendingTelemetry.lastMessageAt = msg.lastMessageAt;
        }
        this.scheduleRaf();
        break;
      }

      case 'BOOK_SNAPSHOT': {
        const { state } = msg;
        this.pendingBooks.set(state.symbol, state);
        if (
          state.symbol === this.activeSymbol ||
          !this.committedBooks.has(state.symbol)
        ) {
          this.criticalDirty = true;
        }
        this.throttledDirty = true;
        this.scheduleRaf();
        break;
      }

      case 'CANDLES_SNAPSHOT': {
        const key = `${msg.state.symbol}|${msg.state.timeframe}`;
        this.pendingCandles.set(key, msg.state);
        this.criticalDirty = true;
        this.scheduleRaf();
        break;
      }

      case 'TELEMETRY': {
        const next = msg.telemetry;
        if (
          (next.status && next.status !== this.committedTelemetry.status) ||
          (next.sourceMode &&
            next.sourceMode !== this.committedTelemetry.sourceMode) ||
          (next.activeSymbol &&
            next.activeSymbol !== this.committedTelemetry.activeSymbol) ||
          (next.bookSyncState &&
            next.bookSyncState !== this.committedTelemetry.bookSyncState)
        ) {
          this.telemetryUrgent = true;
          this.criticalDirty = true;
        }
        this.pendingTelemetry = {
          ...this.pendingTelemetry,
          ...next,
          workerActive: this.workerActive,
        };
        this.throttledDirty = true;
        this.scheduleRaf();
        break;
      }
    }
  }

  /* ───────────────────────── Dual-Lane rAF Scheduler ───────────────────────── */

  private scheduleRaf(): void {
    if (this.rafId !== null) return;
    this.rafId = scheduleNextFrame(this.flushRaf);
  }

  private flushRaf = (ts: number): void => {
    this.rafId = null;
    const frameTime = Number.isFinite(ts) ? ts : nowTime();

    if (this.criticalDirty) {
      this.criticalDirty = false;
      this.flushCriticalLane();
    }

    const shouldFlushThrottled =
      this.throttledDirty &&
      (this.telemetryUrgent ||
        frameTime - this.lastThrottledFlushTs >= THROTTLED_FLUSH_MS);

    if (shouldFlushThrottled) {
      this.throttledDirty = false;
      this.telemetryUrgent = false;
      this.lastThrottledFlushTs = frameTime;
      this.flushThrottledLane();
    }

    if (this.criticalDirty || this.throttledDirty) {
      this.scheduleRaf();
    }
  };

  private commitTickerEntry(incoming: TickerPrice): boolean {
    const prev = this.committedTickers.get(incoming.symbol);
    if (
      prev &&
      prev.price === incoming.price &&
      prev.changePct24h === incoming.changePct24h &&
      prev.volume24h === incoming.volume24h &&
      prev.high24h === incoming.high24h &&
      prev.low24h === incoming.low24h
    ) {
      return false;
    }

    const prevPrice = prev ? prev.price : incoming.prevPrice;
    const trend =
      incoming.price === prevPrice
        ? (prev?.trend ?? incoming.trend)
        : incoming.price > prevPrice
          ? 'up'
          : 'down';

    this.committedTickers.set(incoming.symbol, {
      ...incoming,
      prevPrice,
      trend,
    });
    return true;
  }

  private flushCriticalLane(): void {
    const active = this.activeSymbol;
    const activePending = this.pendingTickers.get(active);
    let activePriceChanged = false;

    if (activePending) {
      this.pendingTickers.delete(active);
      activePriceChanged = this.commitTickerEntry(activePending);
      if (activePriceChanged) {
        this.notifySet(this.symbolListeners.get(active));
      }
    }

    // Flush pending candle snapshots immediately on critical lane
    const activeCandleKey = `${active}|${this.activeTimeframe}`;
    let activeCandleReplaced = false;

    if (this.pendingCandles.size > 0) {
      for (const [key, state] of this.pendingCandles.entries()) {
        if (key === activeCandleKey) {
          activeCandleReplaced = true;
        }
        this.committedCandles.set(key, state);
        this.notifySet(this.candlesListeners.get(key));
      }
      this.pendingCandles.clear();
    }

    // Keep the active forming candle close aligned at full rAF rate when price moves
    if (activePriceChanged && !activeCandleReplaced) {
      const activeTicker = this.committedTickers.get(active);
      const existingCandles = this.committedCandles.get(activeCandleKey);
      if (
        activeTicker &&
        activeTicker.price > 0 &&
        existingCandles &&
        existingCandles.candles.length > 0
      ) {
        const synced = syncCandlesWithPrice(
          existingCandles.candles,
          this.activeTimeframe,
          activeTicker.price,
          activeTicker.updatedAt || Date.now(),
        );
        if (synced !== existingCandles.candles) {
          const updatedState: CandlesState = {
            ...existingCandles,
            candles: synced,
            livePrice: activeTicker.price,
            updatedAt: activeTicker.updatedAt || Date.now(),
          };
          this.committedCandles.set(activeCandleKey, updatedState);
          this.notifySet(this.candlesListeners.get(activeCandleKey));
        }
      }
    }

    // Flush initial book immediately if symbol has no committed book yet
    for (const [sym, bookState] of this.pendingBooks.entries()) {
      if (!this.committedBooks.has(sym)) {
        this.committedBooks.set(sym, bookState);
        this.pendingBooks.delete(sym);
        this.notifySet(this.orderBookListeners.get(sym));
      }
    }

    // Update active top-of-book snapshot at full animation frame rate
    const latestActiveBook =
      this.pendingBooks.get(active) ?? this.committedBooks.get(active);
    const nextTop = buildTopOfBook(
      active,
      this.committedTickers.get(active),
      latestActiveBook,
    );
    const prevTop = this.topOfBookSnapshots.get(active);
    if (!prevTop || !topOfBookEqual(prevTop, nextTop)) {
      this.topOfBookSnapshots.set(active, nextTop);
      this.notifySet(this.topOfBookListeners.get(active));
    }

    if (this.telemetryUrgent) {
      this.commitAndNotifyTelemetry();
    }
  }

  private flushThrottledLane(): void {
    let anyTickerChanged = this.pendingMapSymbols.size > 0;

    if (this.pendingTickers.size > 0) {
      for (const [sym, incoming] of this.pendingTickers.entries()) {
        const changed = this.commitTickerEntry(incoming);
        if (changed) {
          anyTickerChanged = true;
          this.notifySet(this.symbolListeners.get(sym));
        }
      }
      this.pendingTickers.clear();
    }

    if (anyTickerChanged) {
      this.pendingMapSymbols.clear();
      this.committedTickersSnapshot = new Map(this.committedTickers);
      this.committedPricesRecord = Object.fromEntries(this.committedTickers);
      this.notifySet(this.marketsMapListeners);
    }

    if (this.pendingBooks.size > 0) {
      for (const [sym, bookState] of this.pendingBooks.entries()) {
        this.committedBooks.set(sym, bookState);
        this.notifySet(this.orderBookListeners.get(sym));

        const nextTop = buildTopOfBook(
          sym,
          this.committedTickers.get(sym),
          bookState,
        );
        const prevTop = this.topOfBookSnapshots.get(sym);
        if (!prevTop || !topOfBookEqual(prevTop, nextTop)) {
          this.topOfBookSnapshots.set(sym, nextTop);
          this.notifySet(this.topOfBookListeners.get(sym));
        }
      }
      this.pendingBooks.clear();
    }

    this.commitAndNotifyTelemetry();
  }

  private commitAndNotifyTelemetry(): void {
    const active = this.activeSymbol;
    const displayedPrice =
      this.committedTickers.get(active)?.price ??
      COIN_BY_SYMBOL[active]?.price ??
      0;
    const upstreamPrice =
      this.pendingUpstreamPrices[active] ??
      this.pendingTelemetry.upstreamPrice ??
      (this.committedTelemetry.activeSymbol === active
        ? this.committedTelemetry.upstreamPrice
        : displayedPrice);

    const integrity = computeIntegrity(upstreamPrice, displayedPrice);

    const nextTelemetry: StreamTelemetry = {
      ...this.committedTelemetry,
      ...this.pendingTelemetry,
      workerActive: this.workerActive,
      activeSymbol: active,
      upstreamPrice,
      displayedPrice,
      upstreamDriftPct: integrity.upstreamDriftPct,
      integrityOk: integrity.integrityOk,
    };

    this.pendingTelemetry = {};

    if (!telemetryEqual(this.committedTelemetry, nextTelemetry)) {
      this.committedTelemetry = nextTelemetry;
      this.notifySet(this.telemetryListeners);
    }
  }

  private notifySet(set: Set<Listener> | undefined): void {
    if (!set || set.size === 0) return;
    for (const listener of set) {
      listener();
    }
  }

  /* ───────────────────────── useSyncExternalStore Contracts ───────────────────────── */

  public subscribeSymbol = (symbol: string, listener: Listener): (() => void) => {
    this.ensureStarted();
    let set = this.symbolListeners.get(symbol);
    if (!set) {
      set = new Set<Listener>();
      this.symbolListeners.set(symbol, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.symbolListeners.delete(symbol);
      }
    };
  };

  public getSymbolPrice = (symbol: string): TickerPrice | undefined => {
    let val = this.committedTickers.get(symbol);
    if (!val) {
      const seeded = seedInitialTicker(symbol);
      if (seeded) {
        this.committedTickers.set(symbol, seeded);
        val = seeded;
      }
    }
    return val;
  };

  public subscribeTopOfBook = (
    symbol: string,
    listener: Listener,
  ): (() => void) => {
    this.ensureStarted();
    let set = this.topOfBookListeners.get(symbol);
    if (!set) {
      set = new Set<Listener>();
      this.topOfBookListeners.set(symbol, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.topOfBookListeners.delete(symbol);
      }
    };
  };

  public getTopOfBook = (symbol: string): TopOfBookSnapshot => {
    let snap = this.topOfBookSnapshots.get(symbol);
    if (!snap) {
      snap = buildTopOfBook(
        symbol,
        this.getSymbolPrice(symbol),
        this.committedBooks.get(symbol),
      );
      this.topOfBookSnapshots.set(symbol, snap);
    }
    return snap;
  };

  public subscribeTelemetry = (listener: Listener): (() => void) => {
    this.ensureStarted();
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  };

  public getTelemetrySnapshot = (): StreamTelemetry => {
    return this.committedTelemetry;
  };

  public subscribeMarketsMap = (listener: Listener): (() => void) => {
    this.ensureStarted();
    this.marketsMapListeners.add(listener);
    return () => {
      this.marketsMapListeners.delete(listener);
    };
  };

  public getMarketsMapSnapshot = (): Map<string, TickerPrice> => {
    return this.committedTickersSnapshot;
  };

  public getPricesRecordSnapshot = (): Record<string, TickerPrice> => {
    return this.committedPricesRecord;
  };

  public subscribeOrderBook = (
    symbol: string,
    listener: Listener,
  ): (() => void) => {
    this.ensureStarted();
    let set = this.orderBookListeners.get(symbol);
    if (!set) {
      set = new Set<Listener>();
      this.orderBookListeners.set(symbol, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.orderBookListeners.delete(symbol);
      }
    };
  };

  public getOrderBookSnapshot = (symbol: string): OrderBookState => {
    let state = this.committedBooks.get(symbol);
    if (!state) {
      const mid =
        this.getSymbolPrice(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price ?? 0;
      const trades = genInitialTrades(symbol, mid);
      state = stepSimOrderBookState(symbol, mid, trades, Date.now());
      if (hasBinanceFeed(symbol)) {
        state.syncState = 'syncing';
      }
      this.committedBooks.set(symbol, state);
    }
    return state;
  };

  public subscribeCandles = (
    symbol: string,
    tf: Timeframe,
    listener: Listener,
  ): (() => void) => {
    this.ensureStarted();
    const key = `${symbol}|${tf}`;
    let set = this.candlesListeners.get(key);
    if (!set) {
      set = new Set<Listener>();
      this.candlesListeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.candlesListeners.delete(key);
      }
    };
  };

  public getCandlesSnapshot = (symbol: string, tf: Timeframe): CandlesState => {
    const key = `${symbol}|${tf}`;
    let state = this.committedCandles.get(key);
    if (!state) {
      const anchor =
        this.getSymbolPrice(symbol)?.price ?? COIN_BY_SYMBOL[symbol]?.price;
      const candles = generateCandleHistory(symbol, tf, anchor);
      state = {
        symbol,
        timeframe: tf,
        candles,
        indicators: candles.length > 0 ? computeIndicators(candles) : EMPTY_INDICATORS,
        livePrice: anchor ?? candles[candles.length - 1]?.close ?? 0,
        source: 'simulated',
        loading: hasBinanceFeed(symbol),
        updatedAt: Date.now(),
      };
      this.committedCandles.set(key, state);
    }
    return state;
  };

  /** Cleanly stops worker/timers (primarily for tests or teardown). */
  public dispose(): void {
    if (this.rafId !== null) {
      cancelScheduledFrame(this.rafId);
      this.rafId = null;
    }
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'STOP' } satisfies WorkerInMessage);
        this.worker.terminate();
      } catch {
        /* noop */
      }
      this.worker = null;
    }
    if (this.fallbackRunner) {
      this.fallbackRunner.handleMessage({ type: 'STOP' });
      this.fallbackRunner = null;
    }
    this.started = false;
  }
}

export const marketStore = new MarketExternalStore();
