import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, TouchEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, GripVertical, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { Coin, OrderSide, TickerPrice, Timeframe } from '@/types';
import type { ChartPriceLineSpec } from '@/realtime/types';
import { COIN_BY_SYMBOL, SPOT_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';
import { useOrders } from '@/context/OrdersContext';
import { useTheme } from '@/context/ThemeContext';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { OrderPanel, type ExternalOrderAmount } from '@/components/OrderPanel';
import { OrdersHistory } from '@/components/OrdersHistory';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import { WorkspaceModeBar, type WorkspaceModeId } from '@/components/WorkspaceModeBar';
import { ForexToolsPanel } from '@/components/forex/ForexToolsPanel';
import { EASE_APPLE, PRESS_TAP, SPRING_APPLE } from '@/motion/tokens';

interface TradePageProps {
  selectedSymbol: string;
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

type MobileProTab = 'chart' | 'book' | 'order' | 'orders' | 'forex';

const MOBILE_PRO_TABS: { id: MobileProTab; label: string }[] = [
  { id: 'chart', label: 'Chart' },
  { id: 'book', label: 'Book' },
  { id: 'order', label: 'Order' },
  { id: 'orders', label: 'Orders' },
  { id: 'forex', label: 'Forex' },
];

const SPLIT_STORAGE_KEY = 'coinance.trade.split.v1';
const DEFAULT_RIGHT_SPLIT_PX = 606;
const MIN_RIGHT_SPLIT_PX = 480;
const MAX_RIGHT_SPLIT_PX = 860;
const MIN_LEFT_SPLIT_PX = 420;

function readSavedSplitWidth(): number {
  if (typeof window === 'undefined') return DEFAULT_RIGHT_SPLIT_PX;
  try {
    const raw = window.localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return DEFAULT_RIGHT_SPLIT_PX;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return DEFAULT_RIGHT_SPLIT_PX;
    return Math.min(Math.max(parsed, MIN_RIGHT_SPLIT_PX), MAX_RIGHT_SPLIT_PX);
  } catch {
    return DEFAULT_RIGHT_SPLIT_PX;
  }
}

function saveSplitWidth(width: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(width)));
  } catch {
    /* ignore storage write errors */
  }
}

export function TradePage({ selectedSymbol, prices, onSelectCoin }: TradePageProps) {
  const coinIndex = Math.max(
    SPOT_COINS.findIndex((c) => c.symbol === selectedSymbol),
    0,
  );
  const coin = SPOT_COINS[coinIndex] ?? SPOT_COINS[0];
  const prevCoin = SPOT_COINS[(coinIndex - 1 + SPOT_COINS.length) % SPOT_COINS.length];
  const nextCoin = SPOT_COINS[(coinIndex + 1) % SPOT_COINS.length];

  const { workspaceMode, toggleWorkspaceMode } = useTheme();
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [mobileTab, setMobileTab] = useState<MobileProTab>('chart');
  const [forexOpen, setForexOpen] = useState(false);
  const [externalOrderSize, setExternalOrderSize] = useState<ExternalOrderAmount | undefined>(
    undefined,
  );
  const [rightSplitWidth, setRightSplitWidth] = useState<number>(readSavedSplitWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [bookPriceClick, setBookPriceClick] = useState<number | undefined>(undefined);
  const priceResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const splitDragCleanupRef = useRef<(() => void) | null>(null);

  const symbolPrice = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const fallbackTp = prices?.[coin.symbol];
  const liveTickerPrice =
    topOfBook.price > 0
      ? topOfBook.price
      : (symbolPrice?.price ?? fallbackTp?.price ?? coin.price);

  const {
    candles,
    livePrice: candleLive,
    indicators,
  } = useCandles(coin.symbol, timeframe, liveTickerPrice);

  const livePrice =
    topOfBook.price > 0
      ? topOfBook.price
      : (symbolPrice?.price ?? fallbackTp?.price ?? (candleLive > 0 ? candleLive : coin.price));

  const {
    book,
    spread,
    spreadPct,
    trades,
    seqId,
    syncState,
    gapsDetected,
    resyncCount,
    depthCurve,
    forceResync,
  } = useOrderBook(coin.symbol, livePrice);
  const { orders, matchOrders } = useOrders();

  const bestBid = topOfBook.bestBid > 0 ? topOfBook.bestBid : book.bids[0]?.price;
  const bestAsk = topOfBook.bestAsk > 0 ? topOfBook.bestAsk : book.asks[0]?.price;

  const openOrderCount = useMemo(
    () =>
      orders.filter(
        (o) => o.symbol === coin.symbol && (o.status === 'open' || o.status === 'partial'),
      ).length,
    [orders, coin.symbol],
  );

  const priceLines = useMemo<ChartPriceLineSpec[]>(() => {
    const lines: ChartPriceLineSpec[] = [];
    for (const order of orders) {
      if (
        order.symbol !== coin.symbol ||
        (order.status !== 'open' && order.status !== 'partial')
      ) {
        continue;
      }
      if (!Number.isFinite(order.price) || order.price <= 0) continue;

      const isBuy = order.side === 'buy';
      lines.push({
        id: `spot-order-${order.id}`,
        price: order.price,
        title: `${order.type === 'oco' ? 'TP' : isBuy ? 'Limit Buy' : 'Limit Sell'} ${order.amount}`,
        color: isBuy ? '#00C076' : '#F6465D',
        lineStyle: 'dashed',
        lineWidth: 1,
        axisLabelVisible: true,
        kind: 'order',
      });
      if (
        order.type === 'stop-limit' &&
        order.stopPrice &&
        Number.isFinite(order.stopPrice) &&
        order.stopPrice > 0 &&
        order.stopPrice !== order.price
      ) {
        lines.push({
          id: `spot-stop-${order.id}`,
          price: order.stopPrice,
          title: `Stop ${isBuy ? 'Buy' : 'Sell'}`,
          color: '#F59E0B',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'order',
        });
      }
      if (
        order.type === 'oco' &&
        order.ocoStopPrice &&
        Number.isFinite(order.ocoStopPrice) &&
        order.ocoStopPrice > 0
      ) {
        lines.push({
          id: `spot-oco-trig-${order.id}`,
          price: order.ocoStopPrice,
          title: `OCO Trig`,
          color: '#F59E0B',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'order',
        });
        if (
          order.stopPrice &&
          Number.isFinite(order.stopPrice) &&
          order.stopPrice > 0 &&
          order.stopPrice !== order.ocoStopPrice &&
          order.stopPrice !== order.price
        ) {
          lines.push({
            id: `spot-oco-sl-${order.id}`,
            price: order.stopPrice,
            title: `OCO SL`,
            color: '#F6465D',
            lineStyle: 'dotted',
            lineWidth: 1,
            axisLabelVisible: true,
            kind: 'order',
          });
        }
      }
    }
    return lines;
  }, [orders, coin.symbol]);

  // Simulated matching engine: check open orders against the latest price.
  useEffect(() => {
    matchOrders(coin.symbol, livePrice);
  }, [livePrice, coin.symbol, matchOrders]);

  useEffect(() => {
    return () => {
      if (priceResetTimerRef.current) clearTimeout(priceResetTimerRef.current);
      splitDragCleanupRef.current?.();
    };
  }, []);

  const stepPair = useCallback(
    (delta: number) => {
      const nextIdx = (coinIndex + delta + SPOT_COINS.length) % SPOT_COINS.length;
      const target = SPOT_COINS[nextIdx];
      if (target) onSelectCoin(target);
    },
    [coinIndex, onSelectCoin],
  );

  const handleTouchStart = useCallback((e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const ignore = Boolean(
      target?.closest('.tv-lightweight-charts, input[type="range"], [data-no-swipe="true"]'),
    );
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      ignore,
    };
  }, []);

  const handleTouchEnd = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || start.ignore || e.changedTouches.length === 0) return;
      const deltaX = e.changedTouches[0].clientX - start.x;
      const deltaY = e.changedTouches[0].clientY - start.y;
      if (Math.abs(deltaX) > 64 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
        stepPair(deltaX < 0 ? 1 : -1);
      }
    },
    [stepPair],
  );

  const handlePriceClick = useCallback((price: number) => {
    setBookPriceClick(price);
    setMobileTab('order');
    if (priceResetTimerRef.current) clearTimeout(priceResetTimerRef.current);
    priceResetTimerRef.current = setTimeout(() => {
      setBookPriceClick(undefined);
      priceResetTimerRef.current = null;
    }, 50);
  }, []);

  const handleTimeframeChange = useCallback((tf: Timeframe) => {
    setTimeframe(tf);
  }, []);

  const handleSelectCoin = useCallback(
    (next: Coin) => {
      onSelectCoin(next);
    },
    [onSelectCoin],
  );

  const ensureForexPairSelected = useCallback(() => {
    if (coin.category !== 'Forex' && coin.category !== 'Metals & Commodities') {
      const eurusd = COIN_BY_SYMBOL.EURUSD ?? SPOT_COINS.find((c) => c.symbol === 'EURUSD');
      if (eurusd) onSelectCoin(eurusd);
    }
  }, [coin.category, onSelectCoin]);

  const handleWorkspaceModeSelect = useCallback(
    (mode: WorkspaceModeId) => {
      if (mode === 'spot') {
        setForexOpen(false);
        setMobileTab((prev) => (prev === 'forex' ? 'chart' : prev));
        return;
      }

      if (mode === 'forex') {
        setForexOpen((prev) => {
          const next = !prev;
          if (next) {
            ensureForexPairSelected();
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              setMobileTab('forex');
            }
          } else {
            setMobileTab((tab) => (tab === 'forex' ? 'chart' : tab));
          }
          return next;
        });
        return;
      }

      const targetPage =
        mode === 'futures'
          ? 'futures'
          : mode === 'p2p'
            ? 'p2p'
            : mode === 'wallet'
              ? 'assets'
              : 'trade';

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('coinance:navigate', {
            detail: { page: targetPage, mode },
          }),
        );
      }
    },
    [ensureForexPairSelected],
  );

  const handleApplyForexOrderSize = useCallback(
    (amountInBase: number, side: OrderSide) => {
      setExternalOrderSize({
        amount: amountInBase,
        side,
        nonce: Date.now() + Math.random(),
      });
      setMobileTab('order');
    },
    [],
  );

  const handleMobileTabClick = useCallback(
    (nextTab: MobileProTab) => {
      setMobileTab(nextTab);
      if (nextTab === 'forex') {
        setForexOpen(true);
        ensureForexPairSelected();
      }
    },
    [ensureForexPairSelected],
  );

  const handleSplitPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    splitDragCleanupRef.current?.();

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    setIsResizing(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const maxAllowed = Math.max(
        MIN_RIGHT_SPLIT_PX,
        Math.min(MAX_RIGHT_SPLIT_PX, rect.width - MIN_LEFT_SPLIT_PX),
      );
      const rawRight = rect.right - moveEvent.clientX;
      const clamped = Math.round(Math.min(Math.max(rawRight, MIN_RIGHT_SPLIT_PX), maxAllowed));
      setRightSplitWidth(clamped);
      saveSplitWidth(clamped);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setIsResizing(false);
      splitDragCleanupRef.current = null;
    };

    splitDragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }, []);

  const handleSplitReset = useCallback(() => {
    setRightSplitWidth(DEFAULT_RIGHT_SPLIT_PX);
    saveSplitWidth(DEFAULT_RIGHT_SPLIT_PX);
  }, []);

  const isPro = workspaceMode === 'pro';
  const activeWorkspaceBar: WorkspaceModeId =
    forexOpen || mobileTab === 'forex' ? 'forex' : 'spot';

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="mx-auto max-w-[1680px] px-1.5 pb-nav pt-1.5 safe-left safe-right md:px-2 md:pt-2"
    >
      {/* Top Terminal Bar: Workspace Mode Bar + Pair Prev/Next + Pro | Simple Toggle */}
      <div className="mb-1.5 flex flex-col gap-1.5 px-0.5">
        <div className="flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between">
          <WorkspaceModeBar
            active={activeWorkspaceBar}
            onSelect={handleWorkspaceModeSelect}
            layoutId="trade-workspace-mode"
            compact
            className="lg:w-auto"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => stepPair(-1)}
                title={`Previous pair (${prevCoin.symbol})`}
                aria-label={`Previous pair ${prevCoin.symbol}`}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-sm border border-line bg-bg-card px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{prevCoin.base}</span>
              </motion.button>
              <span className="tabular rounded-sm border border-line bg-bg-elevate px-2 py-1 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#121316]">
                {coinIndex + 1}/{SPOT_COINS.length}
              </span>
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => stepPair(1)}
                title={`Next pair (${nextCoin.symbol})`}
                aria-label={`Next pair ${nextCoin.symbol}`}
                className="inline-flex min-h-[32px] items-center gap-0.5 rounded-sm border border-line bg-bg-card px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
              >
                <span className="hidden sm:inline">{nextCoin.base}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </motion.button>
              <span className="text-[10px] text-muted md:hidden">Swipe pair</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="md:hidden">
                <StreamStatusBadge compact />
              </div>
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={toggleWorkspaceMode}
                aria-label={`Switch workspace mode (current: ${workspaceMode})`}
                className="inline-flex items-center gap-0.5 rounded-sm border border-line bg-bg-card p-0.5 text-[11px] font-semibold dark:border-[#22252C] dark:bg-[#121316]"
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 transition-colors ${
                    isPro ? 'bg-brand text-onBrand' : 'text-muted hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Pro
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 transition-colors ${
                    !isPro ? 'bg-brand text-onBrand' : 'text-muted hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Simple
                </span>
              </motion.button>
            </div>
          </div>
        </div>
      </div>

      {/* Pair selector header */}
      <PairSelectorHeader
        current={coin}
        prices={prices}
        onSelect={handleSelectCoin}
        coins={SPOT_COINS}
        marketLabel="Spot, Metals & Forex"
      />

      {/* Inline Collapsible Forex & Metals Desk (Desktop & Tablet) */}
      <AnimatePresence initial={false}>
        {forexOpen && (
          <motion.div
            key="forex-desk-drawer"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_APPLE }}
            data-lenis-prevent
            className="mt-1.5 hidden md:block"
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setForexOpen(false)}
                aria-label="Close Forex Desk"
                title="Close Forex Desk"
                className="absolute right-3 top-3 z-20 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-bg-elevate text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#17191E]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <ForexToolsPanel
                selectedSymbol={coin.symbol}
                onSelectCoin={handleSelectCoin}
                onApplyOrderSize={handleApplyForexOrderSize}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!isPro ? (
        /* ─── Simple Mode: Clean Streamlined Chart + Instant OrderPanel + Open Orders ─── */
        <div className="mt-[1px] grid grid-cols-1 gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] lg:grid-cols-[minmax(0,1fr)_350px]">
          <div className="flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C]">
            <div className="bg-bg-card dark:bg-[#0A0B0D]">
              <CandleChart
                candles={candles}
                timeframe={timeframe}
                onTimeframeChange={handleTimeframeChange}
                symbol={coin.symbol}
                indicators={indicators}
                depthCurve={depthCurve}
                midPrice={livePrice}
                priceLines={priceLines}
              />
            </div>
            <div data-lenis-prevent className="hidden bg-bg-card dark:bg-[#0A0B0D] lg:block">
              <OrdersHistory symbol={coin.symbol} />
            </div>
          </div>

          <div className="bg-bg-card dark:bg-[#0A0B0D] lg:sticky lg:top-16 lg:self-start">
            <OrderPanel
              coin={coin}
              prices={prices}
              externalPrice={bookPriceClick}
              externalAmount={externalOrderSize}
              bestBid={bestBid}
              bestAsk={bestAsk}
            />
          </div>

          <div data-lenis-prevent className="bg-bg-card dark:bg-[#0A0B0D] lg:hidden">
            <OrdersHistory symbol={coin.symbol} />
          </div>
        </div>
      ) : (
        /* ─── Pro Mode: Resizable 3-Column Desktop / 2-Column Tablet / Tabbed Mobile ─── */
        <>
          {/* Desktop: dense OKX 3-column layout with draggable split handle */}
          <div
            ref={splitContainerRef}
            style={{ gridTemplateColumns: `minmax(0, 1fr) 6px ${rightSplitWidth}px` }}
            className="mt-[1px] hidden border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] lg:grid"
          >
            <div className="flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C]">
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <CandleChart
                  candles={candles}
                  timeframe={timeframe}
                  onTimeframeChange={handleTimeframeChange}
                  symbol={coin.symbol}
                  indicators={indicators}
                  depthCurve={depthCurve}
                  midPrice={livePrice}
                  priceLines={priceLines}
                />
              </div>
              <div data-lenis-prevent className="flex-1 bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            </div>

            {/* Resizable Split Handle (drag to resize, double-click to reset) */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Chart and Order Book terminal split (double-click to reset)"
              aria-valuenow={rightSplitWidth}
              aria-valuemin={MIN_RIGHT_SPLIT_PX}
              aria-valuemax={MAX_RIGHT_SPLIT_PX}
              tabIndex={0}
              data-no-swipe="true"
              title="Drag to resize panels · Double-click to reset"
              onPointerDown={handleSplitPointerDown}
              onDoubleClick={handleSplitReset}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const next = Math.min(rightSplitWidth + 16, MAX_RIGHT_SPLIT_PX);
                  setRightSplitWidth(next);
                  saveSplitWidth(next);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = Math.max(rightSplitWidth - 16, MIN_RIGHT_SPLIT_PX);
                  setRightSplitWidth(next);
                  saveSplitWidth(next);
                } else if (e.key === 'Home' || e.key === '0') {
                  e.preventDefault();
                  handleSplitReset();
                }
              }}
              className={`group relative flex cursor-col-resize touch-none select-none items-center justify-center transition-colors focus:outline-none focus-visible:bg-brand/30 ${
                isResizing
                  ? 'bg-brand/25 dark:bg-[#B8FF00]/25'
                  : 'bg-line hover:bg-brand/20 dark:bg-[#22252C] dark:hover:bg-[#B8FF00]/20'
              }`}
            >
              <span
                className={`pointer-events-none flex h-10 w-3.5 items-center justify-center rounded-full border transition-all ${
                  isResizing
                    ? 'border-brand/60 bg-bg-card text-brand shadow-sm dark:border-[#B8FF00]/60 dark:text-[#B8FF00]'
                    : 'border-line bg-bg-elevate text-muted opacity-0 group-hover:opacity-100 dark:border-[#22252C] dark:bg-[#17191E]'
                }`}
              >
                <GripVertical className="h-3 w-3" />
              </span>
            </div>

            <div className="grid min-w-0 grid-cols-[minmax(216px,0.488fr)_minmax(256px,0.512fr)] gap-[1px] bg-line dark:bg-[#22252C]">
              <div data-lenis-prevent className="min-w-0 bg-bg-card dark:bg-[#0A0B0D]">
                <OrderBook
                  book={book}
                  spread={spread}
                  spreadPct={spreadPct}
                  midPrice={livePrice}
                  base={coin.base}
                  quote={coin.quote}
                  symbol={coin.symbol}
                  trades={trades}
                  onPriceClick={handlePriceClick}
                  seqId={seqId}
                  syncState={syncState}
                  gapsDetected={gapsDetected}
                  resyncCount={resyncCount}
                  onForceResync={forceResync}
                />
              </div>

              <div className="min-w-0 bg-bg-card dark:bg-[#0A0B0D] lg:sticky lg:top-16 lg:self-start">
                <OrderPanel
                  coin={coin}
                  prices={prices}
                  externalPrice={bookPriceClick}
                  externalAmount={externalOrderSize}
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                />
              </div>
            </div>
          </div>

          {/* Tablet: 2-column 1px-hairline layout */}
          <div className="mt-[1px] hidden gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] md:grid md:grid-cols-[minmax(0,1fr)_310px] lg:hidden">
            <div className="flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C]">
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <CandleChart
                  candles={candles}
                  timeframe={timeframe}
                  onTimeframeChange={handleTimeframeChange}
                  symbol={coin.symbol}
                  indicators={indicators}
                  depthCurve={depthCurve}
                  midPrice={livePrice}
                  priceLines={priceLines}
                />
              </div>
              <div data-lenis-prevent className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C]">
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrderPanel
                  coin={coin}
                  prices={prices}
                  externalPrice={bookPriceClick}
                  externalAmount={externalOrderSize}
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                />
              </div>
              <div data-lenis-prevent className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrderBook
                  book={book}
                  spread={spread}
                  spreadPct={spreadPct}
                  midPrice={livePrice}
                  base={coin.base}
                  quote={coin.quote}
                  symbol={coin.symbol}
                  trades={trades}
                  onPriceClick={handlePriceClick}
                  seqId={seqId}
                  syncState={syncState}
                  gapsDetected={gapsDetected}
                  resyncCount={resyncCount}
                  onForceResync={forceResync}
                />
              </div>
            </div>
          </div>

          {/* Mobile Pro: Chart | Book | Order | Orders | Forex tabs */}
          <div className="mt-[1px] flex flex-col gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] md:hidden">
            <div
              role="tablist"
              aria-label="Mobile terminal panels"
              className="grid grid-cols-5 gap-1 bg-bg-card p-1 dark:bg-[#121316]"
            >
              {MOBILE_PRO_TABS.map((t) => {
                const active = mobileTab === t.id;
                return (
                  <motion.button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    key={t.id}
                    whileTap={PRESS_TAP}
                    onClick={() => handleMobileTabClick(t.id)}
                    className={`relative flex min-h-[44px] items-center justify-center gap-1 rounded-sm px-1 text-xs font-semibold transition-colors ${
                      active ? 'text-white' : 'text-muted hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="trade-mobile-tab"
                        transition={SPRING_APPLE}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-sm bg-bg-elevate dark:bg-[#1E2026]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1">
                      <span>{t.label}</span>
                      {t.id === 'orders' && openOrderCount > 0 && (
                        <span className="tabular rounded-sm bg-brand/20 px-1.5 text-[10px] font-bold text-brand">
                          {openOrderCount}
                        </span>
                      )}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            {mobileTab === 'chart' && (
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <CandleChart
                  candles={candles}
                  timeframe={timeframe}
                  onTimeframeChange={handleTimeframeChange}
                  symbol={coin.symbol}
                  indicators={indicators}
                  depthCurve={depthCurve}
                  midPrice={livePrice}
                  priceLines={priceLines}
                />
              </div>
            )}

            {mobileTab === 'book' && (
              <div data-lenis-prevent className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrderBook
                  book={book}
                  spread={spread}
                  spreadPct={spreadPct}
                  midPrice={livePrice}
                  base={coin.base}
                  quote={coin.quote}
                  symbol={coin.symbol}
                  trades={trades}
                  onPriceClick={handlePriceClick}
                  seqId={seqId}
                  syncState={syncState}
                  gapsDetected={gapsDetected}
                  resyncCount={resyncCount}
                  onForceResync={forceResync}
                />
              </div>
            )}

            {mobileTab === 'order' && (
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrderPanel
                  coin={coin}
                  prices={prices}
                  externalPrice={bookPriceClick}
                  externalAmount={externalOrderSize}
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                />
              </div>
            )}

            {mobileTab === 'orders' && (
              <div data-lenis-prevent className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            )}

            {mobileTab === 'forex' && (
              <div data-lenis-prevent className="bg-bg-card p-2 dark:bg-[#0A0B0D]">
                <ForexToolsPanel
                  selectedSymbol={coin.symbol}
                  onSelectCoin={handleSelectCoin}
                  onApplyOrderSize={handleApplyForexOrderSize}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
