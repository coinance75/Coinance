import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  AlertCircle,
  Settings2,
  Wallet,
  X,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  ExternalLink,
  Info,
} from 'lucide-react';
import type {
  Coin,
  FuturesOrderType,
  MarginMode,
  PositionSide,
  TickerPrice,
} from '@/types';
import { useFutures } from '@/context/FuturesContext';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { useTheme } from '@/context/ThemeContext';
import {
  computeIndexPrice,
  formatFundingCountdown,
  formatPrice,
  quotePrefix,
} from '@/utils/format';
import { MarginModeModal } from '@/components/futures/MarginModeModal';
import { LeverageSlider } from '@/components/futures/LeverageSlider';
import {
  useActiveTopOfBook,
  useMarketPricesMap,
  useSymbolPrice,
} from '@/hooks/useMarketStore';
import { PRESS_TAP, SPRING_SNAPPY } from '@/motion/tokens';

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
const PRO_ORDER_TYPES: { id: FuturesOrderType; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
  { id: 'trigger', label: 'Trigger' },
];
const SIMPLE_ORDER_TYPES: { id: FuturesOrderType; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
];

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
    futuresOrders,
    openPosition,
    placeFuturesOrder,
    cancelFuturesOrder,
    updateTPSL,
  } = useFutures();
  const { settings } = useWallet();
  const { user, effectiveKycTier, completeVerifiedKyc } = useAuth();
  const { workspaceMode } = useTheme();
  const isSimpleMode = workspaceMode === 'simple';
  const isKycGated = Boolean(user) && effectiveKycTier < 2;

  const [marginOpen, setMarginOpen] = useState(false);
  const [kycUpgrading, setKycUpgrading] = useState(false);
  const [orderType, setOrderType] = useState<FuturesOrderType>('market');
  const [previewSide, setPreviewSide] = useState<PositionSide>('long');
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [triggerPriceInput, setTriggerPriceInput] = useState<string>('');
  const [execAtMarketOnTrigger, setExecAtMarketOnTrigger] = useState<boolean>(true);
  const [reduceOnly, setReduceOnly] = useState<boolean>(false);
  const [marginInput, setMarginInput] = useState<string>('');
  const [tpInput, setTpInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [sliderPct, setSliderPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [internalPendingOrders, setInternalPendingOrders] = useState<PendingFuturesLimitOrder[]>([]);
  const legacyPendingOrders = externalPendingOrders ?? internalPendingOrders;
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
  const indexPrice = useMemo(
    () => computeIndexPrice(coin.symbol, livePrice),
    [coin.symbol, livePrice],
  );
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
  const maxLeverage = Math.max(1, Math.min(125, coin.maxLeverage || 125));
  const effectiveLeverage = Math.min(leverage, maxLeverage);
  const fundingRate = coin.fundingRate ?? 0.0001;

  // Live 1s countdown clock for 8h funding settlement
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Clamp context leverage whenever switching to a lower-maxLeverage instrument
  useEffect(() => {
    if (leverage > maxLeverage) {
      setLeverage(maxLeverage);
    }
  }, [coin.symbol, maxLeverage, leverage, setLeverage]);

  // Keep orderType within Simple mode options when workspaceMode === 'simple'
  useEffect(() => {
    if (isSimpleMode && (orderType === 'stop' || orderType === 'trigger')) {
      setOrderType('market');
      setReduceOnly(false);
    }
  }, [isSimpleMode, orderType]);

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

  // Reset price inputs when switching symbols
  useEffect(() => {
    const formatted = livePrice > 0 ? String(Number(livePrice.toPrecision(7))) : '';
    setLimitPriceInput(formatted);
    setTriggerPriceInput(formatted);
    setTpInput('');
    setSlInput('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin.symbol]);

  // Populate limit price when user clicks a price level in the OrderBook
  useEffect(() => {
    if (!selectedPrice || selectedPrice.price <= 0) return;
    if (orderType !== 'limit' && orderType !== 'stop' && orderType !== 'trigger') {
      setOrderType('limit');
    }
    const formatted = String(Number(selectedPrice.price.toPrecision(7)));
    setLimitPriceInput(formatted);
    if (orderType === 'stop' || orderType === 'trigger') {
      setTriggerPriceInput(formatted);
    }
  }, [selectedPrice, orderType]);

  // Attach pending TP/SL after legacy openPosition creates the new position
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
  const parsedTriggerPrice = parseFloat(triggerPriceInput) || 0;
  const isConditional = orderType === 'stop' || orderType === 'trigger';
  const orderPrice =
    orderType === 'limit'
      ? parsedLimitPrice
      : isConditional
        ? execAtMarketOnTrigger
          ? parsedTriggerPrice > 0
            ? parsedTriggerPrice
            : livePrice
          : parsedLimitPrice
        : livePrice;

  const margin = parseFloat(marginInput) || 0;
  const notional = margin * effectiveLeverage;
  const qty = orderPrice > 0 ? notional / orderPrice : 0;

  const isMakerOrder =
    orderType === 'limit' || (isConditional && !execAtMarketOnTrigger && parsedLimitPrice > 0);
  const feeRate = isMakerOrder ? settings.futuresMakerFee : settings.futuresTakerFee;
  const estFee = notional * feeRate;

  const legacyReservedMargin = useMemo(
    () => legacyPendingOrders.reduce((sum, o) => sum + o.margin, 0),
    [legacyPendingOrders],
  );
  const freeUsableMargin = Math.max(availableMargin - legacyReservedMargin, 0);

  const oppositePosition = useMemo(
    () => positions.find((p) => p.symbol === coin.symbol && p.side !== previewSide) ?? null,
    [positions, coin.symbol, previewSide],
  );

  const activePositionsForSymbol = useMemo(
    () => positions.filter((p) => p.symbol === coin.symbol),
    [positions, coin.symbol],
  );

  const openContextOrdersForSymbol = useMemo(
    () => futuresOrders.filter((o) => o.status === 'open' && o.symbol === coin.symbol),
    [futuresOrders, coin.symbol],
  );

  const estLiqPrice = useMemo(() => {
    if (orderPrice <= 0) return 0;
    const move = (orderPrice * (1 - MAINTENANCE_MARGIN_RATE)) / Math.max(effectiveLeverage, 1);
    return previewSide === 'long' ? Math.max(orderPrice - move, 0) : orderPrice + move;
  }, [orderPrice, effectiveLeverage, previewSide]);

  const initialMarginRatioPct = useMemo(() => {
    if (effectiveLeverage <= 0) return 0;
    return (1 / effectiveLeverage) * 100;
  }, [effectiveLeverage]);

  const maintenanceMarginUsdt = notional * MAINTENANCE_MARGIN_RATE;

  const estAccountMarginRatio = useMemo(() => {
    if (margin <= 0) return 0;
    if (marginMode === 'isolated') return MAINTENANCE_MARGIN_RATE * 100;
    const denom = Math.max(freeUsableMargin, margin);
    return Math.min(99.9, ((margin * MAINTENANCE_MARGIN_RATE) / denom) * 100);
  }, [margin, marginMode, freeUsableMargin]);

  const tpVal = Math.max(parseFloat(tpInput) || 0, 0);
  const slVal = Math.max(parseFloat(slInput) || 0, 0);

  const estTpSlPreview = useMemo(() => {
    const dir = previewSide === 'long' ? 1 : -1;
    const tpPnl =
      tpVal > 0 && qty > 0 && orderPrice > 0 ? (tpVal - orderPrice) * qty * dir : null;
    const slPnl =
      slVal > 0 && qty > 0 && orderPrice > 0 ? (slVal - orderPrice) * qty * dir : null;
    return {
      tpPnl,
      tpRoe: tpPnl !== null && margin > 0 ? (tpPnl / margin) * 100 : null,
      slPnl,
      slRoe: slPnl !== null && margin > 0 ? (slPnl / margin) * 100 : null,
    };
  }, [previewSide, tpVal, slVal, qty, orderPrice, margin]);

  const validationError = useMemo(() => {
    if (reduceOnly && !oppositePosition && activePositionsForSymbol.length === 0) {
      return `Reduce-Only requires an active position on ${coin.symbol}`;
    }
    if (reduceOnly && margin > 0 && !oppositePosition) {
      return `Reduce-Only ${previewSide === 'long' ? 'Long' : 'Short'} requires an open ${
        previewSide === 'long' ? 'Short' : 'Long'
      } position`;
    }
    if (margin <= 0) return null;
    if (orderType === 'limit' && parsedLimitPrice <= 0) {
      return 'Enter a valid limit price';
    }
    if (isConditional && parsedTriggerPrice <= 0) {
      return 'Enter a valid trigger price';
    }
    if (isConditional && !execAtMarketOnTrigger && parsedLimitPrice <= 0) {
      return 'Enter a valid execution limit price';
    }
    if (notional < coin.minNotional - 1e-6) {
      return `Minimum order notional is ${coin.minNotional} USDT (current: ${notional.toFixed(2)})`;
    }
    if (!reduceOnly && margin + estFee > freeUsableMargin + 1e-6) {
      return `Insufficient available margin (need ${(margin + estFee).toFixed(2)} USDT incl. fee)`;
    }
    return null;
  }, [
    reduceOnly,
    oppositePosition,
    activePositionsForSymbol.length,
    coin.symbol,
    coin.minNotional,
    previewSide,
    margin,
    orderType,
    parsedLimitPrice,
    isConditional,
    parsedTriggerPrice,
    execAtMarketOnTrigger,
    notional,
    estFee,
    freeUsableMargin,
  ]);

  const handlePct = (pct: number) => {
    setSliderPct(pct);
    if (reduceOnly && oppositePosition) {
      const m = (oppositePosition.margin * pct) / 100;
      setMarginInput(m > 0 ? (Math.floor(m * 100) / 100).toFixed(2) : '0.00');
      return;
    }
    const maxSafeMargin = freeUsableMargin / (1 + effectiveLeverage * feeRate);
    const m = (maxSafeMargin * pct) / 100;
    setMarginInput(m > 0 ? (Math.floor(m * 100) / 100).toFixed(2) : '0.00');
  };

  const handleFillBbo = () => {
    const target = previewSide === 'long' ? bidPrice : askPrice;
    setLimitPriceInput(String(Number(target.toPrecision(7))));
  };

  const handleFillLast = (field: 'limit' | 'trigger' = 'limit') => {
    const formatted = String(Number(livePrice.toPrecision(7)));
    if (field === 'trigger') {
      setTriggerPriceInput(formatted);
    } else {
      setLimitPriceInput(formatted);
    }
  };

  const canSubmitSide = (side: PositionSide) => {
    if (isKycGated) return false;
    if (submitting) return false;
    if (margin <= 0 || orderPrice <= 0) return false;
    if (orderType === 'limit' && parsedLimitPrice <= 0) return false;
    if (isConditional && parsedTriggerPrice <= 0) return false;
    if (isConditional && !execAtMarketOnTrigger && parsedLimitPrice <= 0) return false;
    if (notional < coin.minNotional - 1e-6) return false;
    if (effectiveLeverage < 1 || effectiveLeverage > maxLeverage) return false;
    if (reduceOnly) {
      return positions.some((p) => p.symbol === coin.symbol && p.side !== side);
    }
    return margin + estFee <= freeUsableMargin + 1e-6;
  };

  const handleVerifyKycNow = async () => {
    setKycUpgrading(true);
    const res = await completeVerifiedKyc();
    setKycUpgrading(false);
    if (res.ok) {
      showToast('ok', 'Tier 2 Verified KYC activated — Perpetual Futures unlocked');
    } else {
      showToast('err', res.error ?? 'Failed to complete KYC verification');
    }
  };

  const handleOpenProfileKyc = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('coinance:open-profile', { detail: { section: 'kyc' } }));
    }
  };

  const handleSubmit = async (side: PositionSide) => {
    setPreviewSide(side);

    if (isKycGated) {
      showToast('err', 'Verified KYC (Tier 2) required for Perpetual Futures');
      return;
    }

    if (margin <= 0) {
      showToast('err', 'Enter margin amount');
      return;
    }
    if (notional < coin.minNotional - 1e-6) {
      showToast('err', `Minimum notional is ${coin.minNotional} USDT`);
      return;
    }
    if (reduceOnly) {
      const hasOpp = positions.some((p) => p.symbol === coin.symbol && p.side !== side);
      if (!hasOpp) {
        showToast(
          'err',
          `Reduce-Only requires an active ${side === 'long' ? 'Short' : 'Long'} position`,
        );
        return;
      }
    }

    // Legacy external callback path if caller explicitly supplied onQueueLimitOrder
    if (orderType === 'limit' && onQueueLimitOrder && !reduceOnly) {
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
        leverage: effectiveLeverage,
        margin,
        limitPrice: parsedLimitPrice,
        tp: tpVal,
        sl: slVal,
        createdAt: Date.now(),
      };
      onQueueLimitOrder(limitOrder);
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
    const execPrice =
      orderType === 'limit'
        ? parsedLimitPrice
        : isConditional
          ? execAtMarketOnTrigger
            ? livePrice
            : parsedLimitPrice
          : livePrice;

    const res = await placeFuturesOrder({
      symbol: coin.symbol,
      base: coin.base,
      quote: coin.quote,
      side,
      type: orderType,
      marginMode,
      leverage: effectiveLeverage,
      margin,
      price: execPrice,
      ...(isConditional ? { triggerPrice: parsedTriggerPrice } : {}),
      tp: tpVal,
      sl: slVal,
      reduceOnly,
      maxLeverage,
    });
    setSubmitting(false);

    if (res.ok) {
      const sideLabel = side === 'long' ? 'Long' : 'Short';
      if (orderType === 'market') {
        showToast(
          'ok',
          reduceOnly
            ? `Reduced ${side === 'long' ? 'Short' : 'Long'} ${coin.base} @ Market`
            : `${sideLabel} ${coin.base} opened at ${effectiveLeverage}x`,
        );
      } else {
        const refPrice = isConditional ? parsedTriggerPrice : parsedLimitPrice;
        showToast(
          'ok',
          `${orderType.toUpperCase()} ${sideLabel} ${coin.base} queued @ ${prefix}${formatPrice(
            refPrice,
            coin.symbol,
          )}`,
        );
      }
      setMarginInput('');
      setSliderPct(0);
    } else {
      showToast('err', res.error ?? 'Order failed');
    }
  };

  const handleCancelLegacyOrder = (id: string) => {
    if (onCancelLimitOrder) {
      onCancelLimitOrder(id);
    } else {
      setInternalPendingOrders((prev) => prev.filter((o) => o.id !== id));
    }
    showToast('ok', 'Pending limit order cancelled');
  };

  const orderTypes = isSimpleMode ? SIMPLE_ORDER_TYPES : PRO_ORDER_TYPES;
  const countdown = formatFundingCountdown(nowMs);

  return (
    <div className="relative flex flex-col overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      {/* Margin mode inline toggle + leverage modal trigger + Long/Short direction preview */}
      <div className="flex items-center justify-between gap-2 border-b border-line bg-bg-elevate px-2.5 py-2 dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-sm border border-line bg-bg-input p-0.5 text-[11px] dark:border-[#22252C] dark:bg-[#1E2026]">
            {(['cross', 'isolated'] as MarginMode[]).map((mode) => {
              const active = marginMode === mode;
              return (
                <motion.button
                  key={mode}
                  type="button"
                  whileTap={PRESS_TAP}
                  onClick={() => setMarginMode(mode)}
                  className={`relative rounded-sm px-2 py-0.5 font-bold capitalize transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="futures-margin-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-sm bg-bg-card dark:bg-[#121316]"
                    />
                  )}
                  <span className="relative z-10">{mode === 'cross' ? 'Cross' : 'Iso'}</span>
                </motion.button>
              );
            })}
          </div>
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setMarginOpen(true)}
            title="Margin Mode Info & Details"
            className="flex items-center gap-1 rounded-sm border border-brand/35 bg-brand/10 px-2 py-1 text-xs font-bold text-brand transition-colors hover:border-brand/60 dark:border-[#B8FF00]/40 dark:bg-[#B8FF00]/12 dark:text-[#B8FF00]"
          >
            <Settings2 className="h-3 w-3" />
            <span className="tabular">{effectiveLeverage}x</span>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 gap-0.5 rounded-sm border border-line bg-bg-input p-0.5 text-[11px] dark:border-[#22252C] dark:bg-[#1E2026]">
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setPreviewSide('long')}
            data-force-white={previewSide === 'long' ? 'true' : undefined}
            className={`relative rounded-sm px-2.5 py-1 font-bold transition-colors ${
              previewSide === 'long'
                ? 'text-white'
                : 'text-muted hover:text-white'
            }`}
          >
            {previewSide === 'long' && (
              <motion.span
                layoutId="futures-side-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="absolute inset-0 rounded-sm bg-bull"
              />
            )}
            <span className="relative z-10">Long</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setPreviewSide('short')}
            data-force-white={previewSide === 'short' ? 'true' : undefined}
            className={`relative rounded-sm px-2.5 py-1 font-bold transition-colors ${
              previewSide === 'short'
                ? 'text-white'
                : 'text-muted hover:text-white'
            }`}
          >
            {previewSide === 'short' && (
              <motion.span
                layoutId="futures-side-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="absolute inset-0 rounded-sm bg-bear"
              />
            )}
            <span className="relative z-10">Short</span>
          </motion.button>
        </div>
      </div>

      {/* Funding Rate + 8h Countdown + Mark vs Index Price bar */}
      {!isSimpleMode && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-bg-elevate/70 px-2.5 py-1 text-[10px] dark:border-[#22252C] dark:bg-[#121316]">
          <div className="flex items-center gap-2 truncate">
            <span className="text-muted">
              Mark{' '}
              <strong className="tabular text-white">
                {prefix}
                {formatPrice(livePrice, coin.symbol)}
              </strong>
            </span>
            <span className="text-muted">
              Index{' '}
              <strong className="tabular text-white">
                {prefix}
                {formatPrice(indexPrice, coin.symbol)}
              </strong>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span className="tabular font-semibold text-amber-400">
              {fundingRate >= 0 ? '+' : ''}
              {(fundingRate * 100).toFixed(4)}%
            </span>
            <span className="tabular text-muted">/ {countdown}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 p-2.5">
        {/* Order type tabs */}
        <div
          className={`grid gap-0.5 rounded-sm border border-line bg-bg-input p-0.5 dark:border-[#22252C] dark:bg-[#1E2026] ${
            isSimpleMode ? 'grid-cols-2' : 'grid-cols-4'
          }`}
        >
          {orderTypes.map((t) => {
            const active = orderType === t.id;
            return (
              <motion.button
                key={t.id}
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => setOrderType(t.id)}
                className={`relative rounded-sm py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? 'text-white'
                    : 'text-muted hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="futures-order-type-pill"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-sm bg-bg-card dark:bg-[#121316]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </motion.button>
            );
          })}
        </div>

        {/* Leverage slider & instrument-capped presets */}
        <LeverageSlider
          leverage={effectiveLeverage}
          onChange={setLeverage}
          entryPrice={orderPrice}
          side={previewSide}
          symbol={coin.symbol}
          quote={coin.quote}
          maxLeverage={maxLeverage}
          showLiqPreview={false}
        />

        {/* Trigger Price input for Stop / Trigger orders */}
        {isConditional && (
          <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-brand dark:border-[#22252C] dark:bg-[#1E2026]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted">
                {orderType === 'stop' ? 'Stop Trigger' : 'Trigger Price'} ({coin.quote})
              </span>
              <button
                type="button"
                onClick={() => handleFillLast('trigger')}
                className="rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-bold text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
              >
                Last
              </button>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              value={triggerPriceInput}
              onChange={(e) => setTriggerPriceInput(e.target.value)}
              placeholder={formatPrice(livePrice, coin.symbol)}
              className="tabular mt-0.5 w-full bg-transparent text-xs font-bold text-white placeholder:text-muted focus:outline-none"
            />
          </div>
        )}

        {/* Entry Limit Price, Conditional Exec Price, or Market Execution Price banner */}
        {orderType === 'limit' ? (
          <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-brand dark:border-[#22252C] dark:bg-[#1E2026]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted">
                Limit Price ({coin.quote})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleFillBbo}
                  className="rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:border-brand/50 dark:border-[#22252C] dark:bg-[#121316]"
                >
                  BBO
                </button>
                <button
                  type="button"
                  onClick={() => handleFillLast('limit')}
                  className="rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-bold text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#121316]"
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
              className="tabular mt-0.5 w-full bg-transparent text-xs font-bold text-white placeholder:text-muted focus:outline-none"
            />
          </div>
        ) : isConditional ? (
          <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-brand dark:border-[#22252C] dark:bg-[#1E2026]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted">
                Exec Price ({coin.quote})
              </span>
              <button
                type="button"
                onClick={() => setExecAtMarketOnTrigger((v) => !v)}
                className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                  execAtMarketOnTrigger
                    ? 'border-brand/50 bg-brand/15 text-brand'
                    : 'border-line bg-bg-card text-muted hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
                }`}
              >
                {execAtMarketOnTrigger ? 'Market' : 'Limit'}
              </button>
            </div>
            {execAtMarketOnTrigger ? (
              <div className="mt-1 text-xs font-semibold text-white">
                Executes at Market upon trigger
              </div>
            ) : (
              <input
                type="number"
                step="any"
                min="0"
                value={limitPriceInput}
                onChange={(e) => setLimitPriceInput(e.target.value)}
                placeholder={formatPrice(livePrice, coin.symbol)}
                className="tabular mt-0.5 w-full bg-transparent text-xs font-bold text-white placeholder:text-muted focus:outline-none"
              />
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded border border-line bg-bg-elevate px-2.5 py-2 text-xs dark:border-[#22252C] dark:bg-[#121316]">
            <span className="text-muted">Market Price</span>
            <span className="tabular font-bold text-white">
              {prefix}
              {formatPrice(livePrice, coin.symbol)}
            </span>
          </div>
        )}

        {/* Margin input */}
        <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-brand dark:border-[#22252C] dark:bg-[#1E2026]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted">
              {reduceOnly ? 'Close Margin (USDT)' : 'Margin (USDT)'}
            </span>
            <span className="tabular text-[11px] font-medium text-muted">
              {reduceOnly && oppositePosition
                ? `Pos ${oppositePosition.margin.toFixed(2)}`
                : `Max ${freeUsableMargin.toFixed(2)}`}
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
            className="tabular mt-0.5 w-full bg-transparent text-xs font-bold text-white placeholder:text-muted focus:outline-none"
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
            style={{ accentColor: previewSide === 'long' ? '#00C076' : '#F6465D' }}
          />
          <div className="mt-1 grid grid-cols-4 gap-1">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <motion.button
                  type="button"
                  key={p}
                  whileTap={PRESS_TAP}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded-sm border py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-brand bg-brand text-onBrand'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
                  }`}
                >
                  {p}%
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Reduce-Only checkbox (Pro mode) */}
        {!isSimpleMode && (
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded border border-line bg-bg-elevate px-2.5 py-1.5 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
            <span className="flex items-center gap-2 font-semibold text-white">
              <input
                type="checkbox"
                checked={reduceOnly}
                onChange={(e) => {
                  const next = e.target.checked;
                  setReduceOnly(next);
                  if (next && activePositionsForSymbol.length > 0) {
                    const hasOpp = activePositionsForSymbol.some((p) => p.side !== previewSide);
                    if (!hasOpp) {
                      setPreviewSide(activePositionsForSymbol[0].side === 'long' ? 'short' : 'long');
                    }
                  }
                }}
                className="h-3.5 w-3.5 rounded-sm border-line accent-brand"
              />
              Reduce-Only
            </span>
            <span className="flex items-center gap-1 text-[10px] text-muted">
              <Info className="h-3 w-3" />
              {oppositePosition
                ? `Closes ${oppositePosition.side === 'long' ? 'Long' : 'Short'}`
                : 'Close only'}
            </span>
          </label>
        )}

        {/* Optional inline TP / SL */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-bull dark:border-[#22252C] dark:bg-[#1E2026]">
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
          <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 focus-within:border-bear dark:border-[#22252C] dark:bg-[#1E2026]">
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

        {/* Strict Pre-Trade Validation Alert */}
        {validationError && (
          <div className="flex items-center gap-2 rounded border border-bear/40 bg-bear/10 px-2.5 py-1.5 text-[11px] font-semibold text-bear">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Live Pre-Trade Risk Preview Card */}
        <div className="space-y-1.5 rounded border border-line bg-bg-elevate p-2.5 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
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
          {!isSimpleMode && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-muted">Initial Margin Ratio</span>
                <span className="tabular font-semibold text-white">
                  {initialMarginRatioPct.toFixed(2)}%
                  {margin > 0 && (
                    <span className="ml-1 text-[10px] text-muted">
                      (Acct {estAccountMarginRatio.toFixed(2)}%)
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Maint. Margin (MMR 0.5%)</span>
                <span className="tabular font-semibold text-white">
                  {maintenanceMarginUsdt.toFixed(2)} USDT
                </span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between">
            <span className="text-muted">
              Est. Fee ({isMakerOrder ? 'Maker' : 'Taker'})
            </span>
            <span className="tabular font-semibold text-white">{estFee.toFixed(4)} USDT</span>
          </div>
          {!isSimpleMode && (
            <div className="flex items-center justify-between border-t border-line/60 pt-1.5">
              <span className="text-muted">Est. TP / SL PnL</span>
              <span className="tabular font-semibold">
                <span className={estTpSlPreview.tpPnl !== null && estTpSlPreview.tpPnl >= 0 ? 'text-bull' : estTpSlPreview.tpPnl !== null ? 'text-bear' : 'text-muted'}>
                  {estTpSlPreview.tpPnl !== null
                    ? `${estTpSlPreview.tpPnl >= 0 ? '+' : ''}${estTpSlPreview.tpPnl.toFixed(2)}`
                    : '—'}
                </span>
                <span className="mx-1 text-muted">/</span>
                <span className={estTpSlPreview.slPnl !== null && estTpSlPreview.slPnl >= 0 ? 'text-bull' : estTpSlPreview.slPnl !== null ? 'text-bear' : 'text-muted'}>
                  {estTpSlPreview.slPnl !== null
                    ? `${estTpSlPreview.slPnl >= 0 ? '+' : ''}${estTpSlPreview.slPnl.toFixed(2)}`
                    : '—'}
                </span>
              </span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-line/70 pt-1.5">
            <span className="flex items-center gap-1 text-muted">
              <Wallet className="h-3 w-3 text-brand" /> Available
            </span>
            <span className="tabular font-bold text-white">
              {freeUsableMargin.toFixed(2)} USDT
            </span>
          </div>
        </div>

        {/* Tier 1 Basic KYC Gate Notice for signed-in users */}
        {isKycGated && (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px]">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-300" />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-amber-600 dark:text-amber-200">
                  Verified KYC (Tier 2) required for Perpetual Futures
                </div>
                <p className="mt-0.5 leading-snug text-muted">
                  Your account is Tier 1 Basic. Complete Tier 2 verification to enable live futures
                  orders.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pl-5">
              <button
                type="button"
                disabled={kycUpgrading}
                onClick={() => void handleVerifyKycNow()}
                className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
              >
                {kycUpgrading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                Verify KYC Now
              </button>
              <button
                type="button"
                onClick={handleOpenProfileKyc}
                className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-bg-card px-2 py-1 text-[11px] font-semibold text-amber-600 transition-colors hover:bg-bg-hover dark:text-amber-200"
              >
                Profile KYC
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Long / Short Submit Buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <motion.button
            type="button"
            whileTap={canSubmitSide('long') ? PRESS_TAP : undefined}
            disabled={!canSubmitSide('long')}
            onMouseEnter={() => setPreviewSide('long')}
            onFocus={() => setPreviewSide('long')}
            onClick={() => void handleSubmit('long')}
            data-force-white="true"
            className="w-full rounded bg-bull py-2.5 text-xs font-bold text-white transition-colors hover:bg-bullDim disabled:cursor-not-allowed disabled:opacity-40"
          >
            {reduceOnly
              ? 'Reduce Short (Long)'
              : orderType === 'market'
                ? 'Open Long'
                : `${orderType.charAt(0).toUpperCase() + orderType.slice(1)} Long`}
          </motion.button>
          <motion.button
            type="button"
            whileTap={canSubmitSide('short') ? PRESS_TAP : undefined}
            disabled={!canSubmitSide('short')}
            onMouseEnter={() => setPreviewSide('short')}
            onFocus={() => setPreviewSide('short')}
            onClick={() => void handleSubmit('short')}
            data-force-white="true"
            className="w-full rounded bg-bear py-2.5 text-xs font-bold text-white transition-colors hover:bg-bearDim disabled:cursor-not-allowed disabled:opacity-40"
          >
            {reduceOnly
              ? 'Reduce Long (Short)'
              : orderType === 'market'
                ? 'Open Short'
                : `${orderType.charAt(0).toUpperCase() + orderType.slice(1)} Short`}
          </motion.button>
        </div>

        {/* Open Orders quick list (from FuturesContext or legacy props) */}
        {(openContextOrdersForSymbol.length > 0 || legacyPendingOrders.length > 0) && (
          <div className="rounded border border-line bg-bg-elevate p-2 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 font-bold text-white">
                <Clock className="h-3 w-3 text-brand" />
                Open {coin.base} Orders
              </span>
              <span className="tabular rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                {openContextOrdersForSymbol.length + legacyPendingOrders.length}
              </span>
            </div>
            <div data-lenis-prevent className="thin-scroll max-h-40 space-y-1.5 overflow-y-auto">
              {openContextOrdersForSymbol.map((order) => (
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
                      <span className="rounded border border-line bg-bg-elevate px-1 py-0.2 text-[9px] font-bold uppercase text-muted">
                        {order.type}
                      </span>
                      {order.reduceOnly && (
                        <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1 text-[9px] font-semibold text-amber-500">
                          RO
                        </span>
                      )}
                      <span className="tabular text-[10px] text-muted">{order.leverage}x</span>
                    </div>
                    <div className="tabular truncate text-[10px] text-muted">
                      @ {quotePrefix(order.quote)}
                      {formatPrice(order.triggerPrice ?? order.price, order.symbol)} ·{' '}
                      {order.margin.toFixed(2)} USDT
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => cancelFuturesOrder(order.id)}
                    aria-label={`Cancel ${order.base} ${order.type} order`}
                    className="flex shrink-0 items-center gap-0.5 rounded-md border border-line bg-bg-elevate px-1.5 py-1 text-[10px] font-semibold text-muted transition-colors hover:border-bear/50 hover:text-bear"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              ))}
              {legacyPendingOrders.map((order) => (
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
                    onClick={() => handleCancelLegacyOrder(order.id)}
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
