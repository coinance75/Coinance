import type { ReactNode } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Coins,
  TrendingUp,
  Wallet,
  Users,
  ShieldAlert,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Check,
  History,
  ListChecks,
  Receipt,
  Sparkles,
  Sliders,
} from 'lucide-react';
import type {
  Coin,
  CopyTrader,
  FuturesFillRecord,
  FuturesOrder,
  FuturesTab,
  TickerPrice,
  Timeframe,
} from '@/types';
import type { ChartPriceLineSpec } from '@/realtime/types';
import { FUTURES_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import {
  useActiveTopOfBook,
  useMarketPricesMap,
  useSymbolPrice,
} from '@/hooks/useMarketStore';
import { useFutures, type AmendFuturesOrderPatch } from '@/context/FuturesContext';
import { useTheme } from '@/context/ThemeContext';
import {
  computeIndexPrice,
  formatFundingCountdown,
  formatPrice,
  quotePrefix,
} from '@/utils/format';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import { WorkspaceModeBar, type WorkspaceModeId } from '@/components/WorkspaceModeBar';
import { FuturesOrderPanel } from '@/components/futures/FuturesOrderPanel';
import { PositionsTable } from '@/components/futures/PositionsTable';
import { CopyTraderGrid } from '@/components/futures/CopyTraderGrid';
import { CopyModal } from '@/components/futures/CopyModal';
import { ActiveCopies } from '@/components/futures/ActiveCopies';
import { PRESS_TAP, SPRING_SNAPPY } from '@/motion/tokens';

interface FuturesPageProps {
  selectedSymbol: string;
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

type BottomWorkspaceTab = 'positions' | 'open-orders' | 'order-history' | 'trade-history' | 'fills';

const TABS: { id: FuturesTab; label: string; icon: typeof Coins }[] = [
  { id: 'trading', label: 'Trading', icon: TrendingUp },
  { id: 'positions', label: 'Positions', icon: Coins },
  { id: 'copy', label: 'Copy Trading', icon: Users },
];

function formatTimeShort(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function FuturesPage({ selectedSymbol, prices, onSelectCoin }: FuturesPageProps) {
  const coin = useMemo(
    () => FUTURES_COINS.find((c) => c.symbol === selectedSymbol) ?? FUTURES_COINS[0],
    [selectedSymbol],
  );
  const coinIndex = useMemo(
    () => Math.max(0, FUTURES_COINS.findIndex((c) => c.symbol === coin.symbol)),
    [coin.symbol],
  );

  const { workspaceMode, setWorkspaceMode } = useTheme();
  const isSimpleMode = workspaceMode === 'simple';

  const [tab, setTab] = useState<FuturesTab>('trading');
  const [bottomTab, setBottomTab] = useState<BottomWorkspaceTab>('positions');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [copyTarget, setCopyTarget] = useState<CopyTrader | null>(null);
  const [selectedPrice, setSelectedPrice] = useState<{ price: number; nonce: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const stepPair = useCallback(
    (delta: number) => {
      if (FUTURES_COINS.length === 0) return;
      const nextIdx = (coinIndex + delta + FUTURES_COINS.length) % FUTURES_COINS.length;
      onSelectCoin(FUTURES_COINS[nextIdx]);
    },
    [coinIndex, onSelectCoin],
  );

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
      const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
      swipeStartRef.current = null;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        stepPair(dx < 0 ? 1 : -1);
      }
    },
    [stepPair],
  );

  const symbolPrice = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const pricesMap = useMarketPricesMap();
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

  const indexPrice = useMemo(
    () => computeIndexPrice(coin.symbol, livePrice),
    [coin.symbol, livePrice],
  );
  const fundingRate = coin.fundingRate ?? 0.0001;
  const fundingCountdown = formatFundingCountdown(nowMs);
  const prefix = quotePrefix(coin.quote);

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

  const {
    futuresBalance,
    availableMargin,
    positions,
    futuresOrders,
    futuresFills,
    copies,
    addCopy,
    cancelFuturesOrder,
    amendFuturesOrder,
    cancelAllFuturesOrders,
    matchFuturesOrders,
    computeMetrics,
  } = useFutures();

  const openOrders = useMemo(
    () => futuresOrders.filter((o) => o.status === 'open'),
    [futuresOrders],
  );
  const orderHistory = useMemo(
    () => futuresOrders.filter((o) => o.status !== 'open'),
    [futuresOrders],
  );
  const tradeHistory = useMemo(
    () => futuresFills.filter((f) => f.action !== 'open'),
    [futuresFills],
  );

  // Match open futures orders (limit, stop, trigger) on live markPrice ticks
  useEffect(() => {
    if (openOrders.length === 0) return;
    const symbols = new Set(openOrders.map((o) => o.symbol));
    for (const sym of symbols) {
      const mp =
        sym === coin.symbol
          ? livePrice
          : (pricesMap.get(sym)?.price ?? prices?.[sym]?.price);
      if (mp && mp > 0) {
        matchFuturesOrders(sym, mp);
      }
    }
  }, [openOrders, coin.symbol, livePrice, pricesMap, prices, matchFuturesOrders]);

  const { totalPnl, accountMarginRatio } = useMemo(() => {
    if (positions.length === 0) {
      return { totalPnl: 0, accountMarginRatio: 0 };
    }
    let pnlSum = 0;
    let maintSum = 0;
    let maxPosRatio = 0;
    for (const p of positions) {
      const mark =
        pricesMap.get(p.symbol)?.price ?? prices?.[p.symbol]?.price ?? p.entryPrice;
      const metrics = computeMetrics(p, mark);
      pnlSum += metrics.pnl;
      maintSum += p.margin * 0.005;
      if (metrics.marginRatio > maxPosRatio) {
        maxPosRatio = metrics.marginRatio;
      }
    }
    const eq = Math.max(futuresBalance + pnlSum, 1e-6);
    const ratio = Math.min(Math.max(maintSum / eq, maxPosRatio), 1);
    return { totalPnl: pnlSum, accountMarginRatio: ratio };
  }, [positions, pricesMap, prices, computeMetrics, futuresBalance]);

  const equity = futuresBalance + totalPnl;

  const handlePriceClick = useCallback((price: number) => {
    setSelectedPrice({ price, nonce: Date.now() });
  }, []);

  const handleWorkspaceModeSelect = useCallback((mode: WorkspaceModeId) => {
    if (mode === 'futures') {
      setTab('trading');
      return;
    }
    const targetPage =
      mode === 'p2p'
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
  }, []);

  const bestBid = topOfBook.bestBid > 0 ? topOfBook.bestBid : book.bids[0]?.price;
  const bestAsk = topOfBook.bestAsk > 0 ? topOfBook.bestAsk : book.asks[0]?.price;
  const activeTraderIds = useMemo(() => copies.map((c) => c.traderId), [copies]);

  const priceLines = useMemo<ChartPriceLineSpec[]>(() => {
    const lines: ChartPriceLineSpec[] = [];
    for (const pos of positions) {
      if (pos.symbol !== coin.symbol) continue;
      const isLong = pos.side === 'long';

      if (Number.isFinite(pos.entryPrice) && pos.entryPrice > 0) {
        lines.push({
          id: `pos-entry-${pos.id}`,
          price: pos.entryPrice,
          title: `${isLong ? 'Long' : 'Short'} ${pos.leverage}x Entry`,
          color: isLong ? '#00C076' : '#F6465D',
          lineStyle: 'solid',
          lineWidth: 2,
          axisLabelVisible: true,
          kind: 'entry',
        });
      }

      if (Number.isFinite(pos.tp) && pos.tp > 0) {
        lines.push({
          id: `pos-tp-${pos.id}`,
          price: pos.tp,
          title: 'TP',
          color: '#00C076',
          lineStyle: 'dashed',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'tp',
        });
      }

      if (Number.isFinite(pos.sl) && pos.sl > 0) {
        lines.push({
          id: `pos-sl-${pos.id}`,
          price: pos.sl,
          title: 'SL',
          color: '#F6465D',
          lineStyle: 'dashed',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'sl',
        });
      }

      const { liquidationPrice } = computeMetrics(pos, pos.entryPrice);
      if (Number.isFinite(liquidationPrice) && liquidationPrice > 0) {
        lines.push({
          id: `pos-liq-${pos.id}`,
          price: liquidationPrice,
          title: 'Est. Liq',
          color: '#F59E0B',
          lineStyle: 'dashed',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'liquidation',
        });
      }
    }

    for (const order of openOrders) {
      if (order.symbol !== coin.symbol) continue;
      const linePrice =
        order.type === 'stop' || order.type === 'trigger'
          ? (order.triggerPrice ?? order.price)
          : order.price;
      if (!Number.isFinite(linePrice) || linePrice <= 0) continue;
      const isLong = order.side === 'long';
      const typeTag =
        order.type === 'limit' ? 'Limit' : order.type === 'stop' ? 'Stop' : 'Trigger';
      const roTag = order.reduceOnly ? 'RO ' : '';
      lines.push({
        id: `fut-order-${order.id}`,
        price: linePrice,
        title: `${roTag}${typeTag} ${isLong ? 'Long' : 'Short'} ${order.leverage}x`,
        color:
          order.type === 'stop' || order.type === 'trigger'
            ? '#F59E0B'
            : isLong
              ? '#00C076'
              : '#F6465D',
        lineStyle: 'dashed',
        lineWidth: 1,
        axisLabelVisible: true,
        kind: 'order',
      });
      if (Number.isFinite(order.tp) && order.tp > 0) {
        lines.push({
          id: `fut-order-tp-${order.id}`,
          price: order.tp,
          title: 'Order TP',
          color: '#00C076',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'tp',
        });
      }
      if (Number.isFinite(order.sl) && order.sl > 0) {
        lines.push({
          id: `fut-order-sl-${order.id}`,
          price: order.sl,
          title: 'Order SL',
          color: '#F6465D',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'sl',
        });
      }
    }
    return lines;
  }, [positions, openOrders, coin.symbol, computeMetrics]);

  return (
    <div className="mx-auto max-w-[1680px] px-1.5 pb-nav pt-1.5 safe-left safe-right md:px-2 md:pt-2">
      {/* Workspace Mode Switcher */}
      <div className="mb-1.5">
        <WorkspaceModeBar
          active="futures"
          onSelect={handleWorkspaceModeSelect}
          layoutId="futures-workspace-mode"
          compact
        />
      </div>

      {/* Dense OKX Account Summary Bar */}
      <div className="mb-1.5 grid grid-cols-2 gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] md:grid-cols-4">
        <SummaryCard
          icon={<Wallet className="h-3.5 w-3.5" />}
          label="Account Equity"
          value={equity.toFixed(2)}
          suffix="USDT"
        />
        <SummaryCard
          icon={<Coins className="h-3.5 w-3.5" />}
          label="Available Margin"
          value={availableMargin.toFixed(2)}
          suffix="USDT"
        />
        <SummaryCard
          icon={<TrendingUp className="h-3.5 w-3.5" />}
          label="Unrealized PnL"
          value={`${totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}`}
          suffix="USDT"
          valueClass={totalPnl >= 0 ? 'text-bull' : 'text-bear'}
        />
        <MarginRatioSummaryCard ratio={accountMarginRatio} positionsCount={positions.length} />
      </div>

      {/* Sub-tabs + Pro/Simple Workspace Toggle */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 overflow-x-auto border border-line bg-bg-card p-0.5 no-scrollbar dark:border-[#22252C] dark:bg-[#121316]">
          {TABS.map((t) => {
            const active = tab === t.id;
            const Icon = t.icon;
            const count =
              t.id === 'positions'
                ? positions.length
                : t.id === 'copy'
                  ? copies.length
                  : undefined;
            return (
              <motion.button
                type="button"
                key={t.id}
                whileTap={PRESS_TAP}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 py-1 text-xs font-bold transition-colors ${
                  active
                    ? 'text-onBrand'
                    : 'text-muted hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="futures-top-tab"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-sm bg-brand"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  {count !== undefined && count > 0 && (
                    <span
                      className={`tabular rounded-sm px-1.5 text-[10px] font-bold ${
                        active ? 'bg-black/15 text-onBrand dark:bg-black/20' : 'bg-brand/15 text-brand'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </motion.button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted">
          <StreamStatusBadge compact className="md:hidden" />

          {/* Pro / Simple Workspace Mode Toggle */}
          <div
            className="flex items-center border border-line bg-bg-card p-0.5 dark:border-[#22252C] dark:bg-[#121316]"
            role="group"
            aria-label="Workspace Mode"
          >
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => setWorkspaceMode('pro')}
              className={`flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold transition-colors ${
                !isSimpleMode
                  ? 'bg-brand text-onBrand'
                  : 'text-muted hover:text-white'
              }`}
            >
              <Sliders className="h-3 w-3" />
              Pro
            </motion.button>
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => setWorkspaceMode('simple')}
              className={`flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold transition-colors ${
                isSimpleMode
                  ? 'bg-brand text-onBrand'
                  : 'text-muted hover:text-white'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Simple
            </motion.button>
          </div>

          <span className="tabular hidden sm:inline">
            Wallet: <strong className="text-white">{futuresBalance.toFixed(2)} USDT</strong>
          </span>
          {openOrders.length > 0 && (
            <span className="tabular hidden rounded-sm border border-line bg-bg-card px-2 py-0.5 font-semibold text-white dark:border-[#22252C] dark:bg-[#121316] sm:inline-flex">
              {openOrders.length} open orders
            </span>
          )}
        </div>
      </div>

      {tab === 'trading' && (
        <div className="page-fade-in">
          {/* Swipeable Pair Header + Prev/Next Pair Controls + Live Funding / Mark vs Index Ribbon */}
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="flex items-stretch gap-[1px] bg-line dark:bg-[#22252C]">
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => stepPair(-1)}
                aria-label="Previous futures contract"
                title="Previous contract"
                className="flex shrink-0 items-center justify-center border border-line bg-bg-card px-1.5 text-muted transition-colors hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
              <div className="min-w-0 flex-1">
                <PairSelectorHeader
                  current={coin}
                  prices={prices}
                  onSelect={onSelectCoin}
                  coins={FUTURES_COINS}
                  marketLabel="USDT-M, FX & Commodity Perps"
                  markPrice={livePrice}
                />
              </div>
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => stepPair(1)}
                aria-label="Next futures contract"
                title="Next contract"
                className="flex shrink-0 items-center justify-center border border-line bg-bg-card px-1.5 text-muted transition-colors hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            </div>

            {/* Sleek OKX Funding Rate + Mark/Index Hairline Ribbon */}
            <div className="mt-[1px] flex flex-wrap items-center justify-between gap-2 border border-line bg-bg-elevate px-3 py-1 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted">Mark</span>
                  <span className="tabular font-bold text-white">
                    {prefix}
                    {formatPrice(livePrice, coin.symbol)}
                  </span>
                  <span className="text-muted/50">/</span>
                  <span className="text-[10px] font-medium text-muted">Index</span>
                  <span className="tabular font-semibold text-muted">
                    {prefix}
                    {formatPrice(indexPrice, coin.symbol)}
                  </span>
                </div>

                <div className="hidden h-3.5 w-px bg-line dark:bg-[#22252C] sm:block" />

                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted">Funding (8h)</span>
                  <span className="tabular font-bold text-amber-400">
                    {fundingRate >= 0 ? '+' : ''}
                    {(fundingRate * 100).toFixed(4)}%
                  </span>
                  <span className="text-muted/50">·</span>
                  <span className="tabular font-semibold text-white">{fundingCountdown}</span>
                </div>

                <span className="tabular rounded-sm border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand dark:border-[#B8FF00]/35 dark:bg-[#B8FF00]/10 dark:text-[#B8FF00]">
                  Max {coin.maxLeverage}x
                </span>
              </div>

              <div className="flex items-center gap-2 text-[10px] text-muted">
                <span className="hidden sm:inline">{coin.tradingHours}</span>
                <span className="tabular rounded-sm border border-line bg-bg-card px-1.5 py-0.5 font-medium dark:border-[#22252C] dark:bg-[#0A0B0D]">
                  {coinIndex + 1}/{FUTURES_COINS.length} · Swipe on mobile
                </span>
              </div>
            </div>
          </div>

          {/* Responsive Hairline Grid: 3-col in Pro mode, streamlined 2-col in Simple mode */}
          <div
            className={
              isSimpleMode
                ? 'mt-[1px] grid grid-cols-1 gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] lg:grid-cols-[minmax(0,1fr)_350px] lg:items-stretch'
                : 'mt-[1px] grid grid-cols-1 gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_292px_324px] lg:items-stretch'
            }
          >
            {/* Left Column: Chart + Bottom Workspace */}
            <div
              className={
                isSimpleMode
                  ? 'flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C] lg:col-start-1 lg:row-start-1'
                  : 'flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C] sm:col-span-2 lg:col-span-1 lg:col-start-1 lg:row-start-1'
              }
            >
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <CandleChart
                  candles={candles}
                  timeframe={timeframe}
                  onTimeframeChange={setTimeframe}
                  symbol={coin.symbol}
                  indicators={indicators}
                  depthCurve={depthCurve}
                  midPrice={livePrice}
                  priceLines={priceLines}
                />
              </div>

              <div data-lenis-prevent className="flex-1 bg-bg-card dark:bg-[#0A0B0D]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg-elevate px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#121316]">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <WorkspaceTabButton
                      active={bottomTab === 'positions'}
                      label="Open Positions"
                      count={positions.length}
                      highlightCount
                      onClick={() => setBottomTab('positions')}
                    />
                    <WorkspaceTabButton
                      active={bottomTab === 'open-orders'}
                      label="Open Orders"
                      count={openOrders.length}
                      onClick={() => setBottomTab('open-orders')}
                    />
                    <WorkspaceTabButton
                      active={bottomTab === 'order-history'}
                      label="Order History"
                      count={orderHistory.length}
                      onClick={() => setBottomTab('order-history')}
                    />
                    <WorkspaceTabButton
                      active={bottomTab === 'trade-history'}
                      label="Trade History"
                      count={tradeHistory.length}
                      onClick={() => setBottomTab('trade-history')}
                    />
                    <WorkspaceTabButton
                      active={bottomTab === 'fills'}
                      label="Fills"
                      count={futuresFills.length}
                      onClick={() => setBottomTab('fills')}
                    />
                  </div>

                  {bottomTab === 'open-orders' && openOrders.length > 0 ? (
                    <motion.button
                      type="button"
                      whileTap={PRESS_TAP}
                      onClick={() => cancelAllFuturesOrders()}
                      className="rounded-sm border border-bear/35 bg-bear/10 px-2 py-0.5 text-[11px] font-bold text-bear transition-colors hover:bg-bear hover:text-white"
                    >
                      Cancel All ({openOrders.length})
                    </motion.button>
                  ) : (
                    <span className="hidden text-[11px] text-muted sm:inline">
                      {bottomTab === 'positions'
                        ? 'MMR 0.50%'
                        : bottomTab === 'open-orders'
                          ? 'Live mark-price matching'
                          : 'Session ledger'}
                    </span>
                  )}
                </div>

                {bottomTab === 'positions' && <PositionsTable prices={prices} hideHeader />}
                {bottomTab === 'open-orders' && (
                  <OpenFuturesOrdersPanel
                    orders={openOrders}
                    prices={prices}
                    onCancel={cancelFuturesOrder}
                    onAmend={amendFuturesOrder}
                    onCancelAll={() => cancelAllFuturesOrders()}
                  />
                )}
                {bottomTab === 'order-history' && <OrderHistoryPanel orders={orderHistory} />}
                {bottomTab === 'trade-history' && <TradeHistoryPanel fills={tradeHistory} />}
                {bottomTab === 'fills' && <FillsPanel fills={futuresFills} />}
              </div>
            </div>

            {/* OrderBook (Pro mode) */}
            {!isSimpleMode && (
              <div
                data-lenis-prevent
                className="min-w-0 bg-bg-card dark:bg-[#0A0B0D] lg:col-start-2 lg:row-start-1"
              >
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

            {/* Futures Order Panel */}
            <div
              className={
                isSimpleMode
                  ? 'bg-bg-card dark:bg-[#0A0B0D] lg:col-start-2 lg:row-start-1'
                  : 'bg-bg-card dark:bg-[#0A0B0D] lg:col-start-3 lg:row-start-1'
              }
            >
              <div className="lg:sticky lg:top-16">
                <FuturesOrderPanel
                  coin={coin}
                  prices={prices}
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                  selectedPrice={selectedPrice}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'positions' && (
        <div className="page-fade-in flex flex-col gap-2.5">
          <div
            data-lenis-prevent
            className="border border-line bg-bg-card dark:border-[#22252C] dark:bg-[#0A0B0D]"
          >
            <PositionsTable prices={prices} />
          </div>
          <div
            data-lenis-prevent
            className="overflow-hidden border border-line bg-bg-card dark:border-[#22252C] dark:bg-[#0A0B0D]"
          >
            <div className="flex items-center justify-between border-b border-line bg-bg-elevate px-3.5 py-2 dark:border-[#22252C] dark:bg-[#121316]">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white">
                Open Futures Orders ({openOrders.length})
              </h3>
              {openOrders.length > 0 && (
                <motion.button
                  type="button"
                  whileTap={PRESS_TAP}
                  onClick={() => cancelAllFuturesOrders()}
                  className="rounded-sm border border-bear/35 bg-bear/10 px-2.5 py-1 text-[11px] font-bold text-bear transition-colors hover:bg-bear hover:text-white"
                >
                  Cancel All
                </motion.button>
              )}
            </div>
            <OpenFuturesOrdersPanel
              orders={openOrders}
              prices={prices}
              onCancel={cancelFuturesOrder}
              onAmend={amendFuturesOrder}
              onCancelAll={() => cancelAllFuturesOrders()}
            />
          </div>
        </div>
      )}

      {tab === 'copy' && (
        <div className="page-fade-in flex flex-col gap-4">
          <CopyTraderGrid
            available={availableMargin}
            activeTraderIds={activeTraderIds}
            onCopy={(trader) => setCopyTarget(trader)}
          />
          <ActiveCopies />
        </div>
      )}

      <CopyModal
        trader={copyTarget}
        available={availableMargin}
        onClose={() => setCopyTarget(null)}
        onConfirm={(amount, stopLossPct) =>
          addCopy({
            traderId: copyTarget!.id,
            traderName: copyTarget!.name,
            amount,
            stopLossPct,
          })
        }
      />
    </div>
  );
}

function WorkspaceTabButton({
  active,
  label,
  count,
  highlightCount = false,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  highlightCount?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={PRESS_TAP}
      onClick={onClick}
      className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-2 py-1 text-[11px] font-bold transition-colors ${
        active
          ? 'text-white'
          : 'border border-transparent text-muted hover:text-white'
      }`}
    >
      {active && (
        <motion.span
          layoutId="futures-bottom-tab"
          transition={SPRING_SNAPPY}
          aria-hidden="true"
          className="absolute inset-0 rounded-sm border border-line bg-bg-card dark:border-[#22252C] dark:bg-[#1E2026]"
        />
      )}
      <span className="relative z-10 flex items-center gap-1.5">
        <span>{label}</span>
        <span
          className={`tabular rounded-sm px-1.5 py-0.5 text-[10px] font-bold ${
            highlightCount || (active && count > 0)
              ? 'bg-brand/15 text-brand'
              : 'bg-bg-elevate text-muted dark:bg-[#0A0B0D]'
          }`}
        >
          {count}
        </span>
      </span>
    </motion.button>
  );
}

const SummaryCard = memo(function SummaryCard({
  icon,
  label,
  value,
  suffix,
  valueClass = 'text-white',
}: {
  icon: ReactNode;
  label: string;
  value: string;
  suffix?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex flex-col justify-between bg-bg-card px-3 py-2 dark:bg-[#121316]">
      <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted">
        <span className="text-brand">{icon}</span>
        <span className="truncate">{label}</span>
      </div>
      <div className={`tabular mt-0.5 text-sm font-bold tracking-tight ${valueClass}`}>
        {value}
        {suffix && <span className="ml-1 text-[10px] font-medium text-muted">{suffix}</span>}
      </div>
    </div>
  );
});

const MarginRatioSummaryCard = memo(function MarginRatioSummaryCard({
  ratio,
  positionsCount,
}: {
  ratio: number;
  positionsCount: number;
}) {
  const pct = Math.min(Math.max(ratio * 100, 0), 100);
  const scale = pct / 100;
  const riskLabel =
    positionsCount === 0 ? 'Idle' : pct > 75 ? 'High Risk' : pct > 40 ? 'Elevated' : 'Healthy';
  const barColor = pct > 75 ? 'bg-bear' : pct > 40 ? 'bg-amber-500' : 'bg-bull';
  const textColor =
    positionsCount === 0
      ? 'text-muted'
      : pct > 75
        ? 'text-bear'
        : pct > 40
          ? 'text-amber-500'
          : 'text-bull';

  return (
    <div className="flex flex-col justify-between bg-bg-card px-3 py-2 dark:bg-[#121316]">
      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-muted">
        <span className="flex items-center gap-1.5 truncate">
          <ShieldAlert className="h-3.5 w-3.5 text-brand" />
          Margin Ratio
        </span>
        <span className={`text-[10px] font-bold ${textColor}`}>{riskLabel}</span>
      </div>
      <div className="mt-1 flex items-center gap-2.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-input dark:bg-[#1E2026]">
          <div
            className={`h-full w-full origin-left ${barColor} transition-transform duration-150`}
            style={{ transform: `scaleX(${scale})`, willChange: 'transform' }}
          />
        </div>
        <span className="tabular text-xs font-bold text-white">{pct.toFixed(2)}%</span>
      </div>
    </div>
  );
});

const OpenFuturesOrderRow = memo(function OpenFuturesOrderRow({
  order,
  fallbackPrice,
  onCancel,
  onAmend,
}: {
  order: FuturesOrder;
  fallbackPrice?: number;
  onCancel: (id: string) => void;
  onAmend: (id: string, patch: AmendFuturesOrderPatch) => { ok: boolean; error?: string };
}) {
  const ticker = useSymbolPrice(order.symbol);
  const mark = ticker?.price ?? fallbackPrice ?? order.price;
  const prefix = quotePrefix(order.quote);

  const [editing, setEditing] = useState(false);
  const [priceDraft, setPriceDraft] = useState('');
  const [triggerDraft, setTriggerDraft] = useState('');
  const [marginDraft, setMarginDraft] = useState('');
  const [amendErr, setAmendErr] = useState<string | null>(null);

  const startEdit = () => {
    setPriceDraft(String(order.price));
    setTriggerDraft(order.triggerPrice ? String(order.triggerPrice) : '');
    setMarginDraft(String(order.margin));
    setAmendErr(null);
    setEditing(true);
  };

  const saveEdit = () => {
    const patch: AmendFuturesOrderPatch = {
      price: parseFloat(priceDraft) || 0,
      margin: parseFloat(marginDraft) || 0,
      ...(order.type === 'stop' || order.type === 'trigger'
        ? { triggerPrice: parseFloat(triggerDraft) || 0 }
        : {}),
    };
    const res = onAmend(order.id, patch);
    if (res.ok) {
      setEditing(false);
      setAmendErr(null);
    } else {
      setAmendErr(res.error ?? 'Failed to amend order');
    }
  };

  return (
    <>
      <tr className="border-b border-line/55 last:border-b-0 hover:bg-bg-hover/60">
        <td className="px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-display font-bold text-white">
              {order.base}/{order.quote}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                order.side === 'long' ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
              }`}
            >
              {order.side === 'long' ? 'Long' : 'Short'}
            </span>
            <span className="rounded border border-line bg-bg-elevate px-1 py-0.5 text-[10px] font-bold uppercase text-muted">
              {order.type}
            </span>
            <span className="rounded border border-line bg-bg-elevate px-1 py-0.5 text-[10px] text-muted">
              {order.marginMode === 'cross' ? 'Cross' : 'Iso'}
            </span>
            {order.reduceOnly && (
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1 py-0.5 text-[9px] font-bold text-amber-500">
                Reduce-Only
              </span>
            )}
          </div>
        </td>
        <td className="tabular px-2.5 py-2.5 text-right font-bold text-white">
          {prefix}
          {formatPrice(order.price, order.symbol)}
          {order.triggerPrice ? (
            <div className="text-[10px] font-medium text-amber-500">
              Trig {prefix}
              {formatPrice(order.triggerPrice, order.symbol)}
            </div>
          ) : null}
        </td>
        <td className="tabular px-2.5 py-2.5 text-right text-muted">
          {prefix}
          {formatPrice(mark, order.symbol)}
        </td>
        <td className="tabular px-2.5 py-2.5 text-right">
          <span className="font-semibold text-white">{order.margin.toFixed(2)} USDT</span>
          <span className="ml-1 text-brand">{order.leverage}x</span>
        </td>
        <td className="tabular px-2.5 py-2.5 text-right text-[11px] text-muted">
          {order.tp > 0 || order.sl > 0
            ? `${order.tp > 0 ? formatPrice(order.tp, order.symbol) : '—'} / ${
                order.sl > 0 ? formatPrice(order.sl, order.symbol) : '—'
              }`
            : '—'}
        </td>
        <td className="px-3.5 py-2.5 text-right">
          <div className="flex items-center justify-end gap-1">
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => (editing ? setEditing(false) : startEdit())}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
            >
              <Pencil className="h-3 w-3" /> Amend
            </motion.button>
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={() => onCancel(order.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-bear/50 hover:text-bear"
            >
              <X className="h-3 w-3" /> Cancel
            </motion.button>
          </div>
        </td>
      </tr>
      {editing && (
        <tr className="border-b border-line/55 bg-bg-elevate/55">
          <td colSpan={6} className="px-3.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-muted">
                  Price:
                  <input
                    type="number"
                    step="any"
                    value={priceDraft}
                    onChange={(e) => setPriceDraft(e.target.value)}
                    className="tabular w-24 rounded border border-line bg-bg-input px-2 py-1 font-bold text-white focus:border-brand focus:outline-none"
                  />
                </label>
                {(order.type === 'stop' || order.type === 'trigger') && (
                  <label className="flex items-center gap-1 text-muted">
                    Trigger:
                    <input
                      type="number"
                      step="any"
                      value={triggerDraft}
                      onChange={(e) => setTriggerDraft(e.target.value)}
                      className="tabular w-24 rounded border border-line bg-bg-input px-2 py-1 font-bold text-white focus:border-brand focus:outline-none"
                    />
                  </label>
                )}
                <label className="flex items-center gap-1 text-muted">
                  Margin:
                  <input
                    type="number"
                    step="any"
                    value={marginDraft}
                    onChange={(e) => setMarginDraft(e.target.value)}
                    className="tabular w-20 rounded border border-line bg-bg-input px-2 py-1 font-bold text-white focus:border-brand focus:outline-none"
                  />
                </label>
                {amendErr && <span className="font-semibold text-bear">{amendErr}</span>}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-line bg-bg-card px-2.5 py-1 font-semibold text-muted hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 font-bold text-onBrand"
                >
                  <Check className="h-3 w-3" /> Save
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
});

const OpenFuturesOrdersPanel = memo(function OpenFuturesOrdersPanel({
  orders,
  prices,
  onCancel,
  onAmend,
  onCancelAll,
}: {
  orders: FuturesOrder[];
  prices?: Record<string, TickerPrice>;
  onCancel: (id: string) => void;
  onAmend: (id: string, patch: AmendFuturesOrderPatch) => { ok: boolean; error?: string };
  onCancelAll: () => void;
}) {
  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-muted">
        <Clock className="h-5 w-5 text-brand/80" />
        <div className="text-xs font-semibold text-white">No open futures orders</div>
        <div className="text-[11px] text-muted">
          Queue a Limit, Stop, or Trigger order to manage it here with Amend or Cancel All.
        </div>
      </div>
    );
  }

  return (
    <div data-lenis-prevent className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line/80 bg-bg-elevate/60 text-[11px] font-medium text-muted">
            <th className="px-3.5 py-2 text-left font-medium">Contract / Type</th>
            <th className="px-2.5 py-2 text-right font-medium">Price / Trigger</th>
            <th className="px-2.5 py-2 text-right font-medium">Mark Price</th>
            <th className="px-2.5 py-2 text-right font-medium">Margin / Lev</th>
            <th className="px-2.5 py-2 text-right font-medium">TP / SL</th>
            <th className="px-3.5 py-2 text-right font-medium">
              <button
                type="button"
                onClick={onCancelAll}
                className="text-[10px] font-bold text-bear hover:underline"
              >
                Cancel All
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <OpenFuturesOrderRow
              key={order.id}
              order={order}
              fallbackPrice={prices?.[order.symbol]?.price}
              onCancel={onCancel}
              onAmend={onAmend}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
});

const OrderHistoryPanel = memo(function OrderHistoryPanel({
  orders,
}: {
  orders: FuturesOrder[];
}) {
  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-muted">
        <ListChecks className="h-5 w-5 text-brand/80" />
        <div className="text-xs font-semibold text-white">No futures order history</div>
        <div className="text-[11px] text-muted">
          Filled, triggered, and canceled futures orders will appear here.
        </div>
      </div>
    );
  }

  return (
    <div data-lenis-prevent className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line/80 bg-bg-elevate/60 text-[11px] font-medium text-muted">
            <th className="px-3.5 py-2 text-left font-medium">Time</th>
            <th className="px-2.5 py-2 text-left font-medium">Contract</th>
            <th className="px-2.5 py-2 text-left font-medium">Type / Side</th>
            <th className="px-2.5 py-2 text-right font-medium">Exec Price</th>
            <th className="px-2.5 py-2 text-right font-medium">Margin / Lev</th>
            <th className="px-2.5 py-2 text-right font-medium">Est. Fee</th>
            <th className="px-3.5 py-2 text-right font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const prefix = quotePrefix(o.quote);
            const statusCls =
              o.status === 'filled'
                ? 'border-bull/30 bg-bull/10 text-bull'
                : o.status === 'triggered'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                  : 'border-line bg-bg-elevate text-muted';
            return (
              <tr key={o.id} className="border-b border-line/55 last:border-b-0 hover:bg-bg-hover/60">
                <td className="tabular px-3.5 py-2 text-[11px] text-muted">
                  {formatTimeShort(o.updatedAt)}
                </td>
                <td className="px-2.5 py-2 font-display font-bold text-white">
                  {o.base}/{o.quote}
                </td>
                <td className="px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        o.side === 'long' ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                      }`}
                    >
                      {o.side === 'long' ? 'Long' : 'Short'}
                    </span>
                    <span className="text-[11px] uppercase text-muted">{o.type}</span>
                    {o.reduceOnly && (
                      <span className="rounded border border-amber-500/30 px-1 text-[9px] font-semibold text-amber-500">
                        RO
                      </span>
                    )}
                  </div>
                </td>
                <td className="tabular px-2.5 py-2 text-right font-semibold text-white">
                  {prefix}
                  {formatPrice(o.price, o.symbol)}
                </td>
                <td className="tabular px-2.5 py-2 text-right">
                  <span className="text-white">{o.margin.toFixed(2)}</span>{' '}
                  <span className="text-brand">{o.leverage}x</span>
                </td>
                <td className="tabular px-2.5 py-2 text-right text-muted">
                  {o.fee.toFixed(4)} USDT
                </td>
                <td className="px-3.5 py-2 text-right">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${statusCls}`}
                  >
                    {o.status}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

const TradeHistoryPanel = memo(function TradeHistoryPanel({
  fills,
}: {
  fills: FuturesFillRecord[];
}) {
  const totalRealized = useMemo(
    () => fills.reduce((s, f) => s + f.realizedPnl, 0),
    [fills],
  );

  if (fills.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-muted">
        <History className="h-5 w-5 text-brand/80" />
        <div className="text-xs font-semibold text-white">No realized trade history</div>
        <div className="text-[11px] text-muted">
          Closed, partially closed, reversed, and liquidated positions appear here.
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between border-b border-line/70 bg-bg-elevate/40 px-3.5 py-1.5 text-[11px]">
        <span className="text-muted">Closed & Settled Trades ({fills.length})</span>
        <span className="tabular font-bold">
          Net Realized PnL:{' '}
          <span className={totalRealized >= 0 ? 'text-bull' : 'text-bear'}>
            {totalRealized >= 0 ? '+' : ''}
            {totalRealized.toFixed(2)} USDT
          </span>
        </span>
      </div>
      <div data-lenis-prevent className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line/80 bg-bg-elevate/60 text-[11px] font-medium text-muted">
              <th className="px-3.5 py-2 text-left font-medium">Time</th>
              <th className="px-2.5 py-2 text-left font-medium">Contract</th>
              <th className="px-2.5 py-2 text-left font-medium">Action</th>
              <th className="px-2.5 py-2 text-right font-medium">Exit Price</th>
              <th className="px-2.5 py-2 text-right font-medium">Notional</th>
              <th className="px-2.5 py-2 text-right font-medium">Fee</th>
              <th className="px-3.5 py-2 text-right font-medium">Realized PnL</th>
            </tr>
          </thead>
          <tbody>
            {fills.map((f) => {
              const prefix = quotePrefix(f.quote);
              const pnlPos = f.realizedPnl >= 0;
              return (
                <tr key={f.id} className="border-b border-line/55 last:border-b-0 hover:bg-bg-hover/60">
                  <td className="tabular px-3.5 py-2 text-[11px] text-muted">
                    {formatTimeShort(f.createdAt)}
                  </td>
                  <td className="px-2.5 py-2 font-display font-bold text-white">
                    {f.base}/{f.quote}{' '}
                    <span className={f.side === 'long' ? 'text-bull' : 'text-bear'}>
                      {f.side === 'long' ? 'L' : 'S'}
                    </span>
                  </td>
                  <td className="px-2.5 py-2">
                    <span className="rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                      {f.action}
                    </span>
                  </td>
                  <td className="tabular px-2.5 py-2 text-right font-semibold text-white">
                    {prefix}
                    {formatPrice(f.price, f.symbol)}
                  </td>
                  <td className="tabular px-2.5 py-2 text-right text-white">
                    {f.notional.toFixed(2)} USDT
                  </td>
                  <td className="tabular px-2.5 py-2 text-right text-muted">
                    {f.fee.toFixed(4)}
                  </td>
                  <td
                    className={`tabular px-3.5 py-2 text-right font-bold ${
                      pnlPos ? 'text-bull' : 'text-bear'
                    }`}
                  >
                    {pnlPos ? '+' : ''}
                    {f.realizedPnl.toFixed(2)} USDT
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});

const FillsPanel = memo(function FillsPanel({ fills }: { fills: FuturesFillRecord[] }) {
  if (fills.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-muted">
        <Receipt className="h-5 w-5 text-brand/80" />
        <div className="text-xs font-semibold text-white">No execution fills yet</div>
        <div className="text-[11px] text-muted">
          Every open, partial-close, close, reverse, and liquidation fill is logged here.
        </div>
      </div>
    );
  }

  return (
    <div data-lenis-prevent className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line/80 bg-bg-elevate/60 text-[11px] font-medium text-muted">
            <th className="px-3.5 py-2 text-left font-medium">Time</th>
            <th className="px-2.5 py-2 text-left font-medium">Contract</th>
            <th className="px-2.5 py-2 text-left font-medium">Action / Type</th>
            <th className="px-2.5 py-2 text-right font-medium">Fill Price</th>
            <th className="px-2.5 py-2 text-right font-medium">Qty</th>
            <th className="px-2.5 py-2 text-right font-medium">Fee</th>
            <th className="px-3.5 py-2 text-right font-medium">Realized PnL</th>
          </tr>
        </thead>
        <tbody>
          {fills.map((f) => {
            const prefix = quotePrefix(f.quote);
            const pnlPos = f.realizedPnl >= 0;
            return (
              <tr key={f.id} className="border-b border-line/55 last:border-b-0 hover:bg-bg-hover/60">
                <td className="tabular px-3.5 py-2 text-[11px] text-muted">
                  {formatTimeShort(f.createdAt)}
                </td>
                <td className="px-2.5 py-2 font-display font-bold text-white">
                  {f.base}/{f.quote}{' '}
                  <span className={f.side === 'long' ? 'text-bull' : 'text-bear'}>
                    {f.side === 'long' ? 'Long' : 'Short'}
                  </span>
                </td>
                <td className="px-2.5 py-2">
                  <span className="rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                    {f.action}
                  </span>
                  <span className="ml-1 text-[10px] uppercase text-muted">{f.type}</span>
                </td>
                <td className="tabular px-2.5 py-2 text-right font-semibold text-white">
                  {prefix}
                  {formatPrice(f.price, f.symbol)}
                </td>
                <td className="tabular px-2.5 py-2 text-right text-white">
                  {f.qty.toFixed(4)} {f.base}
                </td>
                <td className="tabular px-2.5 py-2 text-right text-muted">
                  {f.fee.toFixed(4)} USDT
                </td>
                <td
                  className={`tabular px-3.5 py-2 text-right font-semibold ${
                    f.realizedPnl === 0
                      ? 'text-muted'
                      : pnlPos
                        ? 'text-bull'
                        : 'text-bear'
                  }`}
                >
                  {f.realizedPnl === 0
                    ? '—'
                    : `${pnlPos ? '+' : ''}${f.realizedPnl.toFixed(2)} USDT`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});
