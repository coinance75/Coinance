import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, AlertCircle, Settings2, Wallet, X, Clock } from 'lucide-react';
import type {
  Coin,
  FuturesOrderType,
  MarginMode,
  PositionSide,
  TickerPrice,
} from '@/types';
import { useFutures } from '@/context/FuturesContext';
import { useWallet } from '@/context/WalletContext';
import { formatPrice, quotePrefix } from '@/utils/format';
import { MarginModeModal } from '@/components/futures/MarginModeModal';
import { LeverageSlider } from '@/components/futures/LeverageSlider';
import {
  useActiveTopOfBook,
  useMarketPricesMap,
  useSymbolPrice,
} from '@/hooks/useMarketStore';

export interface PendingFuturesLimitOrder {
  id: string;
  symbol: string;
  base: string;
  quote: string;
  side: PositionSide;
  marginMode: MarginMode;
  leverage: number;
  margin: number;
  limitPrice: number;
  tp: number;
  sl: number;
  createdAt: number;
}

interface FuturesOrderPanelProps {
  coin: Coin;
  prices?: Record<string, TickerPrice>;
  bestBid?: number;
  bestAsk?: number;
  selectedPrice?: { price: number; nonce: number } | null;
  pendingOrders?: PendingFuturesLimitOrder[];
  onQueueLimitOrder?: (order: PendingFuturesLimitOrder) => void;
  onCancelLimitOrder?: (id: string) => void;
}

const PCT_BUTTONS = [25, 50, 75, 100];
const MAINTENANCE_MARGIN_RATE = 0.005;

function PendingLimitExecutor({
  orders,
  prices,
  executingLimitIdsRef,
  pendingTpSlRef,
  onRemoveOrder,
  openPosition,
}: {
  orders: PendingFuturesLimitOrder[];
  prices?: Record<string, TickerPrice>;
  executingLimitIdsRef: React.MutableRefObject<Set<string>>;
  pendingTpSlRef: React.MutableRefObject<
    Array<{ symbol: string; side: PositionSide; tp: number; sl: number; ts: number }>
  >;
  onRemoveOrder: (id: string) => void;
  openPosition: ReturnType<typeof useFutures>['openPosition'];
}) {
  const marketPrices = useMarketPricesMap();

  useEffect(() => {
    for (const order of orders) {
      if (executingLimitIdsRef.current.has(order.id)) continue;
      const symPrice =
        marketPrices.get(order.symbol)?.price ?? prices?.[order.symbol]?.price;
      if (!symPrice || symPrice <= 0) continue;
      const crossed =
        order.side === 'long' ? symPrice <= order.limitPrice : symPrice >= order.limitPrice;
      if (!crossed) continue;

      executingLimitIdsRef.current.add(order.id);
      onRemoveOrder(order.id);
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
        executingLimitIdsRef.current.delete(order.id);
      });
    }
  }, [
    orders,
    marketPrices,
    prices,
    executingLimitIdsRef,
    pendingTpSlRef,
    onRemoveOrder,
    openPosition,
  ]);

  return null;
}

export const FuturesOrderPanel = memo(function FuturesOrderPanel({
  coin,
  prices,
  bestBid,
  bestAsk,
  selectedPrice,
  pendingOrders: externalPendingOrders,
  onQueueLimitOrder,
  onCancelLimitOrder,
}: FuturesOrderPanelProps) {
  const {
    marginMode,
    leverage,
    setMarginMode,
    setLeverage,
    availableMargin,
    positions,
    openPosition,
    updateTPSL,
  } = useFutures();
  const { settings } = useWallet();

  const [marginOpen, setMarginOpen] = useState(false);
  const [orderType, setOrderType] = useState<FuturesOrderType>('market');
  const [previewSide, setPreviewSide] = useState<PositionSide>('long');
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [marginInput, setMarginInput] = useState<string>('');
  const [tpInput, setTpInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [sliderPct, setSliderPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const [internalPendingOrders, setInternalPendingOrders] = useState<PendingFuturesLimitOrder[]>([]);
  const pendingOrders = externalPendingOrders ?? internalPendingOrders;
  const isExternalQueue = Boolean(onQueueLimitOrder);

  const pendingTpSlRef = useRef<
    Array<{ symbol: string; side: PositionSide; tp: number; sl: number; ts: number }>
  >([]);
  const executingLimitIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ticker = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const tp = ticker ?? prices?.[coin.symbol];
  const livePrice =
    topOfBook.price > 0 ? topOfBook.price : (tp?.price ?? coin.price);
  const bidPrice =
    bestBid && bestBid > 0
      ? bestBid
      : topOfBook.bestBid > 0
        ? topOfBook.bestBid
        : livePrice * 0.9998;
  const askPrice =
    bestAsk && bestAsk > 0
      ? bestAsk
      : topOfBook.bestAsk > 0
        ? topOfBook.bestAsk
        : livePrice * 1.0002;
  const prefix = quotePrefix(coin.quote);

  const showToast = useCallback((kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Reset price input when switching symbols
  useEffect(() => {
    setLimitPriceInput(livePrice > 0 ? String(Number(livePrice.toPrecision(7))) : '');
    setTpInput('');
    setSlInput('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin.symbol]);

  // Populate limit price when user clicks a price level in the OrderBook
  useEffect(() => {
    if (!selectedPrice || selectedPrice.price <= 0) return;
    setOrderType('limit');
    setLimitPriceInput(String(Number(selectedPrice.price.toPrecision(7))));
  }, [selectedPrice]);

  // Attach pending TP/SL after openPosition creates the new position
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

  const handleRemoveInternalOrder = useCallback((id: string) => {
    setInternalPendingOrders((prev) => prev.filter((o) => o.id !== id));
  }, []);

  const parsedLimitPrice = parseFloat(limitPriceInput) || 0;
  const orderPrice = orderType === 'limit' ? parsedLimitPrice : livePrice;
  const margin = parseFloat(marginInput) || 0;
  const notional = margin * leverage;
  const qty = orderPrice > 0 ? notional / orderPrice : 0;

  const feeRate = orderType === 'limit' ? settings.futuresMakerFee : settings.futuresTakerFee;
  const estFee = notional * feeRate;

  const reservedPendingMargin = useMemo(
    () => pendingOrders.reduce((sum, o) => sum + o.margin, 0),
    [pendingOrders],
  );
  const freeUsableMargin = Math.max(availableMargin - reservedPendingMargin, 0);

  const estLiqPrice = useMemo(() => {
    if (orderPrice <= 0) return 0;
    const move = (orderPrice * (1 - MAINTENANCE_MARGIN_RATE)) / Math.max(leverage, 1);
    return previewSide === 'long' ? Math.max(orderPrice - move, 0) : orderPrice + move;
  }, [orderPrice, leverage, previewSide]);

  const estMarginRatio = useMemo(() => {
    if (margin <= 0) return 0;
    if (marginMode === 'isolated') return MAINTENANCE_MARGIN_RATE * 100;
    const denom = Math.max(availableMargin, margin);
    return Math.min(99.9, ((margin * MAINTENANCE_MARGIN_RATE) / denom) * 100);
  }, [margin, marginMode, availableMargin]);

  const handlePct = (pct: number) => {
    setSliderPct(pct);
    const maxSafeMargin = freeUsableMargin / (1 + leverage * feeRate);
    const m = (maxSafeMargin * pct) / 100;
    setMarginInput(m > 0 ? (Math.floor(m * 100) / 100).toFixed(2) : '0.00');
  };

  const handleFillBbo = () => {
    const target = previewSide === 'long' ? bidPrice : askPrice;
    setLimitPriceInput(String(Number(target.toPrecision(7))));
  };

  const handleFillLast = () => {
    setLimitPriceInput(String(Number(livePrice.toPrecision(7))));
  };

  const canSubmit = useMemo(() => {
    if (submitting) return false;
    if (orderType === 'limit' && parsedLimitPrice <= 0) return false;
    if (orderPrice <= 0) return false;
    return (
      margin > 0 &&
      margin + estFee <= freeUsableMargin + 1e-6 &&
      leverage >= 1 &&
      leverage <= 125
    );
  }, [submitting, orderType, parsedLimitPrice, orderPrice, margin, estFee, freeUsableMargin, leverage]);

  const handleSubmit = async (side: PositionSide) => {
    setPreviewSide(side);
    const tpVal = Math.max(parseFloat(tpInput) || 0, 0);
    const slVal = Math.max(parseFloat(slInput) || 0, 0);

    if (orderType === 'limit') {
      if (parsedLimitPrice <= 0) {
        showToast('err', 'Enter a valid limit entry price');
        return;
      }
      if (margin + estFee > freeUsableMargin + 1e-6) {
        showToast('err', 'Insufficient available margin for limit order');
        return;
      }

      const limitOrder: PendingFuturesLimitOrder = {
        id: `flim_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        symbol: coin.symbol,
        base: coin.base,
        quote: coin.quote,
        side,
        marginMode,
        leverage,
        margin,
        limitPrice: parsedLimitPrice,
        tp: tpVal,
        sl: slVal,
        createdAt: Date.now(),
      };

      if (onQueueLimitOrder) {
        onQueueLimitOrder(limitOrder);
      } else {
        setInternalPendingOrders((prev) => [limitOrder, ...prev]);
      }

      showToast(
        'ok',
        `Limit ${side === 'long' ? 'Long' : 'Short'} ${coin.base} queued @ ${prefix}${formatPrice(
          parsedLimitPrice,
          coin.symbol,
        )}`,
      );
      setMarginInput('');
      setSliderPct(0);
      return;
    }

    setSubmitting(true);
    if (tpVal > 0 || slVal > 0) {
      pendingTpSlRef.current.push({
        symbol: coin.symbol,
        side,
        tp: tpVal,
        sl: slVal,
        ts: Date.now(),
      });
    }

    const res = await openPosition({
      symbol: coin.symbol,
      base: coin.base,
      side,
      marginMode,
      leverage,
      margin,
      entryPrice: livePrice,
    });
    setSubmitting(false);

    if (res.ok) {
      showToast('ok', `${side === 'long' ? 'Long' : 'Short'} ${coin.base} opened at ${leverage}x`);
      setMarginInput('');
      setSliderPct(0);
    } else {
      pendingTpSlRef.current = pendingTpSlRef.current.filter((item) => item.symbol !== coin.symbol);
      showToast('err', res.error ?? 'Order failed');
    }
  };

  const handleCancelOrder = (id: string) => {
    if (onCancelLimitOrder) {
      onCancelLimitOrder(id);
    } else {
      setInternalPendingOrders((prev) => prev.filter((o) => o.id !== id));
    }
    showToast('ok', 'Pending limit order cancelled');
  };

  return (
    <div className="okx-panel-elevated relative flex flex-col overflow-hidden rounded-2xl">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
          previewSide === 'long' ? 'via-bull/65' : 'via-brand/65'
        } to-transparent`}
      />

      {/* Margin mode + leverage header + Long/Short direction preview */}
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <button
          type="button"
          onClick={() => setMarginOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-line bg-bg-elevate px-2.5 py-1.5 text-xs font-bold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
        >
          <Settings2 className="h-3.5 w-3.5 text-brand" />
          <span>{marginMode === 'cross' ? 'Cross' : 'Isolated'}</span>
          <span className="tabular text-brand">· {leverage}x</span>
        </button>

        <div className="grid grid-cols-2 gap-0.5 rounded-lg border border-line bg-bg-input p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setPreviewSide('long')}
            className={`rounded-md px-2.5 py-1 font-bold transition-colors ${
              previewSide === 'long'
                ? 'bg-bull text-onBrand'
                : 'text-muted hover:text-white'
            }`}
          >
            Long
          </button>
          <button
            type="button"
            onClick={() => setPreviewSide('short')}
            className={`rounded-md px-2.5 py-1 font-bold transition-colors ${
              previewSide === 'short'
                ? 'bg-bear text-onBrand'
                : 'text-muted hover:text-white'
            }`}
          >
            Short
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 p-3">
        {/* Limit / Market tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-input p-1">
          {(['limit', 'market'] as FuturesOrderType[]).map((t) => {
            const active = orderType === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setOrderType(t)}
                className={`rounded-lg py-1.5 text-xs font-bold capitalize transition-colors ${
                  active
                    ? 'border border-line bg-bg-card text-white shadow-sm'
                    : 'text-muted hover:text-white'
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>

        {/* Leverage slider & presets */}
        <LeverageSlider
          leverage={leverage}
          onChange={setLeverage}
          entryPrice={orderPrice}
          side={previewSide}
          symbol={coin.symbol}
          quote={coin.quote}
          showLiqPreview={false}
        />

        {/* Entry Limit Price (Limit mode) or Market Execution Price banner */}
        {orderType === 'limit' ? (
          <div className="rounded-xl border border-line bg-bg-input px-3 py-2 focus-within:border-brand">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted">
                Limit Price ({coin.quote})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleFillBbo}
                  className="rounded border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:border-brand/50"
                >
                  BBO
                </button>
                <button
                  type="button"
                  onClick={handleFillLast}
                  className="rounded border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-bold text-muted transition-colors hover:border-brand/50 hover:text-white"
                >
                  Last
                </button>
              </div>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              value={limitPriceInput}
              onChange={(e) => setLimitPriceInput(e.target.value)}
              placeholder={formatPrice(livePrice, coin.symbol)}
              className="tabular mt-1 w-full bg-transparent text-sm font-bold text-white placeholder:text-muted focus:outline-none"
            />
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line bg-bg-elevate px-3 py-2 text-xs">
            <span className="text-muted">Market Price</span>
            <span className="tabular font-bold text-white">
              {prefix}
              {formatPrice(livePrice, coin.symbol)}
            </span>
          </div>
        )}

        {/* Margin input */}
        <div className="rounded-xl border border-line bg-bg-input px-3 py-2 focus-within:border-brand">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted">Margin (USDT)</span>
            <span className="tabular text-[11px] font-medium text-muted">
              Max {freeUsableMargin.toFixed(2)}
            </span>
          </div>
          <input
            type="number"
            step="any"
            min="0"
            value={marginInput}
            onChange={(e) => {
              setMarginInput(e.target.value);
              setSliderPct(0);
            }}
            placeholder="0.00"
            className="tabular mt-1 w-full bg-transparent text-sm font-bold text-white placeholder:text-muted focus:outline-none"
          />
        </div>

        {/* Margin % slider + presets */}
        <div className="px-0.5">
          <input
            type="range"
            min={0}
            max={100}
            value={sliderPct}
            onChange={(e) => handlePct(Number(e.target.value))}
            aria-label="Margin percentage slider"
            className="w-full cursor-pointer"
            style={{ accentColor: previewSide === 'long' ? '#0ECB81' : '#FB5577' }}
          />
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <button
                  type="button"
                  key={p}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded-lg border py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-brand/50 bg-brand/15 text-brand'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
                  }`}
                >
                  {p}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional inline TP / SL */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-xl border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-bull">
            <div className="text-[10px] font-semibold text-bull">TP (Optional)</div>
            <input
              type="number"
              step="any"
              min="0"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              placeholder="Take Profit"
              className="tabular mt-0.5 w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted/70 focus:outline-none"
            />
          </div>
          <div className="rounded-xl border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-bear">
            <div className="text-[10px] font-semibold text-bear">SL (Optional)</div>
            <input
              type="number"
              step="any"
              min="0"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              placeholder="Stop Loss"
              className="tabular mt-0.5 w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted/70 focus:outline-none"
            />
          </div>
        </div>

        {/* Live Pre-Trade Preview */}
        <div className="space-y-1.5 rounded-xl border border-line bg-bg-elevate p-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-muted">Position Size (USDT)</span>
            <span className="tabular font-bold text-white">{notional.toFixed(2)} USDT</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Size ({coin.base})</span>
            <span className="tabular font-bold text-white">
              {qty.toFixed(4)} {coin.base}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">
              Est. Liq. Price ({previewSide === 'long' ? 'Long' : 'Short'})
            </span>
            <span className="tabular font-bold text-bear">
              {estLiqPrice > 0 ? `${prefix}${formatPrice(estLiqPrice, coin.symbol)}` : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Est. Margin Ratio</span>
            <span className="tabular font-semibold text-white">
              {estMarginRatio.toFixed(2)}%
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">
              Est. Fee ({orderType === 'limit' ? 'Maker' : 'Taker'})
            </span>
            <span className="tabular font-semibold text-white">{estFee.toFixed(4)} USDT</span>
          </div>
          <div className="flex items-center justify-between border-t border-line/70 pt-1.5">
            <span className="flex items-center gap-1 text-muted">
              <Wallet className="h-3 w-3 text-brand" /> Available
            </span>
            <span className="tabular font-bold text-white">
              {freeUsableMargin.toFixed(2)} USDT
            </span>
          </div>
        </div>

        {/* Long / Short Submit Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!canSubmit}
            onMouseEnter={() => setPreviewSide('long')}
            onFocus={() => setPreviewSide('long')}
            onClick={() => void handleSubmit('long')}
            className="rounded-xl bg-bull py-2.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {orderType === 'limit' ? 'Limit Long' : 'Open Long'}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onMouseEnter={() => setPreviewSide('short')}
            onFocus={() => setPreviewSide('short')}
            onClick={() => void handleSubmit('short')}
            className="rounded-xl bg-bear py-2.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {orderType === 'limit' ? 'Limit Short' : 'Open Short'}
          </button>
        </div>

        {/* Pending Limit Orders List */}
        {pendingOrders.length > 0 && (
          <div className="rounded-xl border border-line bg-bg-elevate p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 font-bold text-white">
                <Clock className="h-3 w-3 text-brand" />
                Pending Limit Orders
              </span>
              <span className="tabular rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                {pendingOrders.length}
              </span>
            </div>
            <div className="thin-scroll max-h-40 space-y-1.5 overflow-y-auto">
              {pendingOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line/80 bg-bg-card px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-bold ${
                          order.side === 'long' ? 'text-bull' : 'text-bear'
                        }`}
                      >
                        {order.side === 'long' ? 'Long' : 'Short'}
                      </span>
                      <span className="font-bold text-white">{order.base}</span>
                      <span className="tabular text-[10px] text-muted">{order.leverage}x</span>
                    </div>
                    <div className="tabular truncate text-[10px] text-muted">
                      @ {quotePrefix(order.quote)}
                      {formatPrice(order.limitPrice, order.symbol)} · {order.margin.toFixed(2)} USDT
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCancelOrder(order.id)}
                    aria-label={`Cancel ${order.base} limit order`}
                    className="flex shrink-0 items-center gap-0.5 rounded-md border border-line bg-bg-elevate px-1.5 py-1 text-[10px] font-semibold text-muted transition-colors hover:border-bear/50 hover:text-bear"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <MarginModeModal
        open={marginOpen}
        current={marginMode}
        onClose={() => setMarginOpen(false)}
        onSelect={setMarginMode}
      />

      {!isExternalQueue && internalPendingOrders.length > 0 && (
        <PendingLimitExecutor
          orders={internalPendingOrders}
          prices={prices}
          executingLimitIdsRef={executingLimitIdsRef}
          pendingTpSlRef={pendingTpSlRef}
          onRemoveOrder={handleRemoveInternalOrder}
          openPosition={openPosition}
        />
      )}

      {toast && (
        <div
          className={`modal-panel-in absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg ${
            toast.kind === 'ok'
              ? 'border-bull/45 bg-bg-card text-bull'
              : 'border-bear/45 bg-bg-card text-bear'
          }`}
        >
          {toast.kind === 'ok' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="truncate">{toast.msg}</span>
        </div>
      )}
    </div>
  );
});
