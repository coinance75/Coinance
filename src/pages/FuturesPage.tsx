import type { ReactNode } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, TrendingUp, Wallet, Users, ShieldAlert, Clock, X } from 'lucide-react';
import type { Coin, CopyTrader, FuturesTab, PositionSide, TickerPrice, Timeframe } from '@/types';
import type { ChartPriceLineSpec } from '@/realtime/types';
import { FUTURES_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import {
  useActiveTopOfBook,
  useMarketPricesMap,
  useSymbolPrice,
} from '@/hooks/useMarketStore';
import { useFutures } from '@/context/FuturesContext';
import { formatPrice, quotePrefix } from '@/utils/format';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import {
  FuturesOrderPanel,
  type PendingFuturesLimitOrder,
} from '@/components/futures/FuturesOrderPanel';
import { PositionsTable } from '@/components/futures/PositionsTable';
import { CopyTraderGrid } from '@/components/futures/CopyTraderGrid';
import { CopyModal } from '@/components/futures/CopyModal';
import { ActiveCopies } from '@/components/futures/ActiveCopies';

interface FuturesPageProps {
  selectedSymbol: string;
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

const TABS: { id: FuturesTab; label: string; icon: typeof Coins }[] = [
  { id: 'trading', label: 'Trading', icon: TrendingUp },
  { id: 'positions', label: 'Positions', icon: Coins },
  { id: 'copy', label: 'Copy Trading', icon: Users },
];

export function FuturesPage({ selectedSymbol, prices, onSelectCoin }: FuturesPageProps) {
  const coin = useMemo(
    () => FUTURES_COINS.find((c) => c.symbol === selectedSymbol) ?? FUTURES_COINS[0],
    [selectedSymbol],
  );

  const [tab, setTab] = useState<FuturesTab>('trading');
  const [bottomTab, setBottomTab] = useState<'positions' | 'orders'>('positions');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [copyTarget, setCopyTarget] = useState<CopyTrader | null>(null);
  const [selectedPrice, setSelectedPrice] = useState<{ price: number; nonce: number } | null>(null);
  const [pendingOrders, setPendingOrders] = useState<PendingFuturesLimitOrder[]>([]);

  const executingOrderIdsRef = useRef<Set<string>>(new Set());
  const pendingTpSlRef = useRef<
    Array<{ symbol: string; side: PositionSide; tp: number; sl: number; ts: number }>
  >([]);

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
    copies,
    addCopy,
    openPosition,
    updateTPSL,
    computeMetrics,
  } = useFutures();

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

  // Attach pending TP/SL from auto-filled limit orders
  useEffect(() => {
    if (pendingTpSlRef.current.length === 0 || positions.length === 0) return;
    const remaining: typeof pendingTpSlRef.current = [];
    for (const item of pendingTpSlRef.current) {
      const match = positions.find(
        (p) =>
          p.symbol === item.symbol &&
          p.side === item.side &&
          p.tp === 0 &&
          p.sl === 0 &&
          Math.abs(p.openedAt - item.ts) < 30_000,
      );
      if (match) {
        updateTPSL(match.id, item.tp, item.sl);
      } else {
        remaining.push(item);
      }
    }
    pendingTpSlRef.current = remaining;
  }, [positions, updateTPSL]);

  // Auto-execute pending futures limit orders when live price crosses limitPrice
  useEffect(() => {
    if (pendingOrders.length === 0) return;
    for (const order of pendingOrders) {
      if (executingOrderIdsRef.current.has(order.id)) continue;
      const symPrice =
        pricesMap.get(order.symbol)?.price ?? prices?.[order.symbol]?.price;
      if (!symPrice || symPrice <= 0) continue;

      const crossed =
        order.side === 'long' ? symPrice <= order.limitPrice : symPrice >= order.limitPrice;
      if (!crossed) continue;

      executingOrderIdsRef.current.add(order.id);
      setPendingOrders((prev) => prev.filter((o) => o.id !== order.id));

      if (order.tp > 0 || order.sl > 0) {
        pendingTpSlRef.current.push({
          symbol: order.symbol,
          side: order.side,
          tp: order.tp,
          sl: order.sl,
          ts: Date.now(),
        });
      }

      void openPosition({
        symbol: order.symbol,
        base: order.base,
        side: order.side,
        marginMode: order.marginMode,
        leverage: order.leverage,
        margin: order.margin,
        entryPrice: order.limitPrice,
      }).finally(() => {
        executingOrderIdsRef.current.delete(order.id);
      });
    }
  }, [pendingOrders, pricesMap, prices, openPosition]);

  const handlePriceClick = useCallback((price: number) => {
    setSelectedPrice({ price, nonce: Date.now() });
  }, []);

  const handleQueueLimitOrder = useCallback((order: PendingFuturesLimitOrder) => {
    setPendingOrders((prev) => [order, ...prev]);
  }, []);

  const handleCancelLimitOrder = useCallback((id: string) => {
    setPendingOrders((prev) => prev.filter((o) => o.id !== id));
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
          color: isLong ? '#0ECB81' : '#F6465D',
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
          color: '#0ECB81',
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

    for (const order of pendingOrders) {
      if (order.symbol !== coin.symbol) continue;
      if (!Number.isFinite(order.limitPrice) || order.limitPrice <= 0) continue;
      const isLong = order.side === 'long';
      lines.push({
        id: `fut-limit-${order.id}`,
        price: order.limitPrice,
        title: `Limit ${isLong ? 'Long' : 'Short'} ${order.leverage}x`,
        color: isLong ? '#0ECB81' : '#F6465D',
        lineStyle: 'dashed',
        lineWidth: 1,
        axisLabelVisible: true,
        kind: 'order',
      });
      if (Number.isFinite(order.tp) && order.tp > 0) {
        lines.push({
          id: `fut-limit-tp-${order.id}`,
          price: order.tp,
          title: 'Order TP',
          color: '#0ECB81',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'tp',
        });
      }
      if (Number.isFinite(order.sl) && order.sl > 0) {
        lines.push({
          id: `fut-limit-sl-${order.id}`,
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
  }, [positions, pendingOrders, coin.symbol, computeMetrics]);

  return (
    <div className="mx-auto max-w-[1600px] px-2 pb-nav pt-2 safe-left safe-right md:px-4 md:pt-3">
      {/* Dense OKX Account Summary Bar */}
      <div className="mb-2.5 grid grid-cols-2 gap-2 md:grid-cols-4">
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

      {/* Sub-tabs */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="okx-panel flex items-center gap-1 overflow-x-auto rounded-xl p-1 no-scrollbar">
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
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-brand text-onBrand shadow-sm'
                    : 'text-muted hover:bg-bg-hover hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {count !== undefined && count > 0 && (
                  <span
                    className={`tabular rounded-full px-1.5 text-[10px] font-bold ${
                      active ? 'bg-white/25 text-onBrand' : 'bg-brand/15 text-brand'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted">
          <StreamStatusBadge compact className="md:hidden" />
          <span className="tabular hidden sm:inline">
            Wallet: <strong className="text-white">{futuresBalance.toFixed(2)} USDT</strong>
          </span>
          {pendingOrders.length > 0 && (
            <span className="tabular hidden rounded-md border border-brand/30 bg-brand/10 px-2 py-0.5 font-semibold text-brand sm:inline-flex">
              {pendingOrders.length} pending limit
            </span>
          )}
        </div>
      </div>

      {tab === 'trading' && (
        <div className="page-fade-in">
          <PairSelectorHeader
            current={coin}
            prices={prices}
            onSelect={onSelectCoin}
            coins={FUTURES_COINS}
            marketLabel="USDT-M & Commodity Perps"
            markPrice={livePrice}
          />

          {/* Single-instance responsive 3-col layout: [Chart + Positions/Open Orders | OrderBook | FuturesOrderPanel] */}
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_292px_336px] lg:items-start">
            {/* Chart */}
            <div className="okx-panel overflow-hidden rounded-2xl p-1 sm:col-span-2 lg:col-span-1 lg:col-start-1 lg:row-start-1">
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

            {/* OrderBook */}
            <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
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

            {/* Futures Order Panel */}
            <div className="lg:sticky lg:top-20 lg:col-start-3 lg:row-span-2 lg:row-start-1">
              <FuturesOrderPanel
                coin={coin}
                prices={prices}
                bestBid={bestBid}
                bestAsk={bestAsk}
                selectedPrice={selectedPrice}
                pendingOrders={pendingOrders}
                onQueueLimitOrder={handleQueueLimitOrder}
                onCancelLimitOrder={handleCancelLimitOrder}
              />
            </div>

            {/* Positions / Open Orders below Chart */}
            <div className="sm:col-span-2 lg:col-span-1 lg:col-start-1 lg:row-start-2">
              <div className="okx-panel overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between border-b border-line px-3.5 py-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBottomTab('positions')}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        bottomTab === 'positions'
                          ? 'bg-bg-elevate text-white border border-line'
                          : 'text-muted hover:text-white'
                      }`}
                    >
                      Positions
                      <span className="tabular rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                        {positions.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab('orders')}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        bottomTab === 'orders'
                          ? 'bg-bg-elevate text-white border border-line'
                          : 'text-muted hover:text-white'
                      }`}
                    >
                      Open Orders
                      <span className="tabular rounded bg-bg-elevate px-1.5 py-0.5 text-[10px] font-bold text-muted">
                        {pendingOrders.length}
                      </span>
                    </button>
                  </div>
                  <span className="hidden text-[11px] text-muted sm:inline">
                    {bottomTab === 'positions' ? 'MMR 0.50%' : 'Auto-fills on price cross'}
                  </span>
                </div>

                {bottomTab === 'positions' ? (
                  <div className="p-0">
                    <PositionsTable prices={prices} hideHeader />
                  </div>
                ) : (
                  <OpenFuturesOrdersPanel
                    orders={pendingOrders}
                    prices={prices}
                    onCancel={handleCancelLimitOrder}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'positions' && (
        <div className="page-fade-in flex flex-col gap-3">
          <PositionsTable prices={prices} />
          {pendingOrders.length > 0 && (
            <div className="okx-panel overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white">
                  Pending Limit Orders ({pendingOrders.length})
                </h3>
                <span className="text-[11px] text-muted">Auto-executes when price crosses</span>
              </div>
              <OpenFuturesOrdersPanel
                orders={pendingOrders}
                prices={prices}
                onCancel={handleCancelLimitOrder}
              />
            </div>
          )}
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
    <div className="okx-panel flex flex-col justify-between rounded-xl px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
        <span className="text-brand">{icon}</span>
        <span className="truncate">{label}</span>
      </div>
      <div className={`tabular mt-1 text-sm font-bold tracking-tight md:text-base ${valueClass}`}>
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
    <div className="okx-panel flex flex-col justify-between rounded-xl px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-muted">
        <span className="flex items-center gap-1.5 truncate">
          <ShieldAlert className="h-3.5 w-3.5 text-brand" />
          Margin Ratio
        </span>
        <span className={`text-[10px] font-bold ${textColor}`}>{riskLabel}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-2.5">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg-input">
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
}: {
  order: PendingFuturesLimitOrder;
  fallbackPrice?: number;
  onCancel: (id: string) => void;
}) {
  const ticker = useSymbolPrice(order.symbol);
  const mark = ticker?.price ?? fallbackPrice ?? order.limitPrice;
  const prefix = quotePrefix(order.quote);

  return (
    <tr className="border-b border-line/55 last:border-b-0 hover:bg-bg-hover/60">
      <td className="px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="font-display font-bold text-white">
            {order.base}/{order.quote}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              order.side === 'long'
                ? 'bg-bull/15 text-bull'
                : 'bg-bear/15 text-bear'
            }`}
          >
            {order.side === 'long' ? 'Long' : 'Short'}
          </span>
          <span className="rounded border border-line bg-bg-elevate px-1 py-0.5 text-[10px] text-muted">
            {order.marginMode === 'cross' ? 'Cross' : 'Iso'}
          </span>
        </div>
      </td>
      <td className="tabular px-2.5 py-2.5 text-right font-bold text-white">
        {prefix}
        {formatPrice(order.limitPrice, order.symbol)}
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
        <button
          type="button"
          onClick={() => onCancel(order.id)}
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2.5 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-bear/50 hover:text-bear"
        >
          <X className="h-3 w-3" /> Cancel
        </button>
      </td>
    </tr>
  );
});

const OpenFuturesOrdersPanel = memo(function OpenFuturesOrdersPanel({
  orders,
  prices,
  onCancel,
}: {
  orders: PendingFuturesLimitOrder[];
  prices?: Record<string, TickerPrice>;
  onCancel: (id: string) => void;
}) {
  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-muted">
        <Clock className="h-5 w-5 text-brand/80" />
        <div className="text-xs font-semibold text-white">No open futures limit orders</div>
        <div className="text-[11px] text-muted">
          Switch the order ticket to Limit to queue an entry order.
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-line/80 bg-bg-elevate/60 text-[11px] font-medium text-muted">
            <th className="px-3.5 py-2 text-left font-medium">Contract</th>
            <th className="px-2.5 py-2 text-right font-medium">Limit Price</th>
            <th className="px-2.5 py-2 text-right font-medium">Mark Price</th>
            <th className="px-2.5 py-2 text-right font-medium">Margin / Lev</th>
            <th className="px-2.5 py-2 text-right font-medium">TP / SL</th>
            <th className="px-3.5 py-2 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <OpenFuturesOrderRow
              key={order.id}
              order={order}
              fallbackPrice={prices?.[order.symbol]?.price}
              onCancel={onCancel}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
});
