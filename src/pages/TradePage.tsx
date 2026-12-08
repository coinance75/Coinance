import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { Coin, TickerPrice, Timeframe } from '@/types';
import type { ChartPriceLineSpec } from '@/realtime/types';
import { SPOT_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';
import { useOrders } from '@/context/OrdersContext';
import { useTheme } from '@/context/ThemeContext';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { OrderPanel } from '@/components/OrderPanel';
import { OrdersHistory } from '@/components/OrdersHistory';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';

interface TradePageProps {
  selectedSymbol: string;
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

type MobileProTab = 'chart' | 'book' | 'order' | 'orders';

const MOBILE_PRO_TABS: { id: MobileProTab; label: string }[] = [
  { id: 'chart', label: 'Chart' },
  { id: 'book', label: 'Book' },
  { id: 'order', label: 'Order' },
  { id: 'orders', label: 'Orders' },
];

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
  const [bookPriceClick, setBookPriceClick] = useState<number | undefined>(undefined);
  const priceResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);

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

  const isPro = workspaceMode === 'pro';

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="mx-auto max-w-[1680px] px-1.5 pb-nav pt-1.5 safe-left safe-right md:px-2 md:pt-2"
    >
      {/* Compact Terminal Bar: Quick Pair Prev/Next + Pro | Simple Mode Toggle + Status */}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => stepPair(-1)}
            title={`Previous pair (${prevCoin.symbol})`}
            aria-label={`Previous pair ${prevCoin.symbol}`}
            className="inline-flex items-center gap-0.5 rounded-sm border border-line bg-bg-card px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{prevCoin.base}</span>
          </button>
          <span className="tabular rounded-sm border border-line bg-bg-elevate px-2 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#121316]">
            {coinIndex + 1}/{SPOT_COINS.length}
          </span>
          <button
            type="button"
            onClick={() => stepPair(1)}
            title={`Next pair (${nextCoin.symbol})`}
            aria-label={`Next pair ${nextCoin.symbol}`}
            className="inline-flex items-center gap-0.5 rounded-sm border border-line bg-bg-card px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
          >
            <span className="hidden sm:inline">{nextCoin.base}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <span className="text-[10px] text-muted md:hidden">Swipe pair</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="md:hidden">
            <StreamStatusBadge compact />
          </div>
          <button
            type="button"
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
          </button>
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
            <div className="hidden bg-bg-card dark:bg-[#0A0B0D] lg:block">
              <OrdersHistory symbol={coin.symbol} />
            </div>
          </div>

          <div className="bg-bg-card dark:bg-[#0A0B0D] lg:sticky lg:top-16 lg:self-start">
            <OrderPanel
              coin={coin}
              prices={prices}
              externalPrice={bookPriceClick}
              bestBid={bestBid}
              bestAsk={bestAsk}
            />
          </div>

          <div className="bg-bg-card dark:bg-[#0A0B0D] lg:hidden">
            <OrdersHistory symbol={coin.symbol} />
          </div>
        </div>
      ) : (
        /* ─── Pro Mode: High-Density 3-Column Desktop / 2-Column Tablet / Tabbed Mobile ─── */
        <>
          {/* Desktop: dense OKX 3-column 1px-hairline layout */}
          <div className="mt-[1px] hidden gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] lg:grid lg:grid-cols-[minmax(0,1fr)_296px_310px]">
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
              <div className="flex-1 bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            </div>

            <div className="min-w-0 bg-bg-card dark:bg-[#0A0B0D]">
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

            <div className="bg-bg-card dark:bg-[#0A0B0D] lg:sticky lg:top-16 lg:self-start">
              <OrderPanel
                coin={coin}
                prices={prices}
                externalPrice={bookPriceClick}
                bestBid={bestBid}
                bestAsk={bestAsk}
              />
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
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-[1px] bg-line dark:bg-[#22252C]">
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrderPanel
                  coin={coin}
                  prices={prices}
                  externalPrice={bookPriceClick}
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                />
              </div>
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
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

          {/* Mobile Pro: Chart | Book | Order | Orders tabs */}
          <div className="mt-[1px] flex flex-col gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] md:hidden">
            <div className="grid grid-cols-4 gap-1 bg-bg-card p-1 dark:bg-[#121316]">
              {MOBILE_PRO_TABS.map((t) => {
                const active = mobileTab === t.id;
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => setMobileTab(t.id)}
                    className={`flex items-center justify-center gap-1 rounded-sm py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-bg-elevate text-white dark:bg-[#1E2026]'
                        : 'text-muted hover:text-white'
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.id === 'orders' && openOrderCount > 0 && (
                      <span className="tabular rounded-sm bg-brand/20 px-1.5 text-[10px] font-bold text-brand">
                        {openOrderCount}
                      </span>
                    )}
                  </button>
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
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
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
                  bestBid={bestBid}
                  bestAsk={bestAsk}
                />
              </div>
            )}

            {mobileTab === 'orders' && (
              <div className="bg-bg-card dark:bg-[#0A0B0D]">
                <OrdersHistory symbol={coin.symbol} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
