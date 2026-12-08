import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Check, ShieldCheck, Wallet, Zap } from 'lucide-react';
import type { Coin, OrderSide, OrderType, TickerPrice, TimeInForce } from '@/types';
import { useOrders } from '@/context/OrdersContext';
import { useTheme } from '@/context/ThemeContext';
import { formatPrice, quotePrefix, roundToLot, roundToTick } from '@/utils/format';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';
import { PRESS_TAP, SPRING_SNAPPY } from '@/motion/tokens';

export interface ExternalOrderAmount {
  amount: number;
  side?: OrderSide;
  nonce: number;
}

interface OrderPanelProps {
  coin: Coin;
  prices?: Record<string, TickerPrice>;
  externalPrice?: number;
  externalAmount?: ExternalOrderAmount;
  bestBid?: number;
  bestAsk?: number;
}

const ORDER_TYPES: { id: OrderType; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop-limit', label: 'Stop-Limit' },
  { id: 'oco', label: 'OCO' },
];

const TIF_OPTIONS: TimeInForce[] = ['GTC', 'IOC', 'FOK'];
const PCT_BUTTONS = [25, 50, 75, 100];

const FOUR_DEC_FX = new Set([
  'EURUSD',
  'GBPUSD',
  'AUDUSD',
  'USDCHF',
  'USDCAD',
  'NZDUSD',
  'EURGBP',
]);
const THREE_DEC_SYM = new Set([
  'USDJPY',
  'EURJPY',
  'GBPJPY',
  'XAGUSD',
  'XAG-USDT-SWAP',
  'NATGASUSD',
  'COPPERUSD',
]);
const TWO_DEC_SYM = new Set([
  'USDINR',
  'XAUUSD',
  'XAU-USDT-SWAP',
  'XPTUSD',
  'WTIUSD',
  'WTI-USDT-SWAP',
  'BRENTUSD',
]);

function priceDecimals(p: number, symbol?: string): number {
  const upper = symbol?.toUpperCase() ?? '';
  if (FOUR_DEC_FX.has(upper)) return 4;
  if (THREE_DEC_SYM.has(upper)) return 3;
  if (TWO_DEC_SYM.has(upper)) return 2;
  const abs = Math.abs(p);
  if (abs >= 10) return 2;
  if (abs >= 2) return 3;
  if (abs >= 0.01) return 4;
  if (abs >= 0.0001) return 6;
  return 8;
}

function stepDecimals(step: number): number {
  const s = step.toString().toLowerCase();
  if (s.includes('e-')) {
    const [coeff, exp] = s.split('e-');
    const frac = coeff.includes('.') ? coeff.split('.')[1].length : 0;
    return Math.min(Number(exp) + frac, 10);
  }
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : Math.min(s.length - dot - 1, 10);
}

function isStepAligned(value: number, step: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  if (!Number.isFinite(step) || step <= 0) return true;
  const snapped = roundToTick(value, step);
  return Math.abs(value - snapped) <= Math.max(step * 1e-4, 1e-10);
}

export const OrderPanel = memo(function OrderPanel({
  coin,
  prices,
  externalPrice,
  externalAmount,
  bestBid,
  bestAsk,
}: OrderPanelProps) {
  const { balance, placeOrder } = useOrders();
  const { workspaceMode } = useTheme();
  const [side, setSide] = useState<OrderSide>('buy');
  const [type, setType] = useState<OrderType>('limit');
  const [price, setPrice] = useState<string>('');
  const [stopPrice, setStopPrice] = useState<string>('');
  const [ocoStopPrice, setOcoStopPrice] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [timeInForce, setTimeInForce] = useState<TimeInForce>('GTC');
  const [postOnly, setPostOnly] = useState(false);
  const [sliderPct, setSliderPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastExternalNonceRef = useRef<number | null>(null);

  const ticker = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const tp = ticker ?? prices?.[coin.symbol];
  const livePrice = topOfBook.price > 0 ? topOfBook.price : (tp?.price ?? coin.price);
  const prefix = quotePrefix(coin.quote);
  const dec = priceDecimals(livePrice, coin.symbol);
  const lotDec = stepDecimals(coin.lotSize);

  // Reset ticket inputs and sync price when switching trading pair.
  useEffect(() => {
    const snapped = roundToTick(livePrice, coin.tickSize);
    setPrice(snapped.toFixed(dec));
    setStopPrice('');
    setOcoStopPrice('');
    setAmount('');
    setSliderPct(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin.symbol]);

  // External price click from OrderBook.
  useEffect(() => {
    if (externalPrice && externalPrice > 0) {
      const snapped = roundToTick(externalPrice, coin.tickSize);
      setPrice(snapped.toFixed(priceDecimals(snapped, coin.symbol)));
      if (type === 'market') {
        setType('limit');
      }
    }
  }, [externalPrice, coin.symbol, coin.tickSize, type]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const effBestBid =
    bestBid && bestBid > 0
      ? bestBid
      : topOfBook.bestBid > 0
        ? topOfBook.bestBid
        : livePrice;
  const effBestAsk =
    bestAsk && bestAsk > 0
      ? bestAsk
      : topOfBook.bestAsk > 0
        ? topOfBook.bestAsk
        : livePrice;

  // Maker-safe BBO when Post-Only is active; crossing BBO otherwise.
  const bboPrice = useMemo(() => {
    if (postOnly) {
      return side === 'buy' ? effBestBid : effBestAsk;
    }
    return side === 'buy' ? effBestAsk : effBestBid;
  }, [postOnly, side, effBestBid, effBestAsk]);

  const isSimple = workspaceMode === 'simple';
  const effectiveType: OrderType = isSimple ? 'market' : type;

  const effPrice = effectiveType === 'market' ? livePrice : parseFloat(price) || 0;
  const effStop = parseFloat(stopPrice) || 0;
  const effOcoStop = parseFloat(ocoStopPrice) || 0;
  const amt = parseFloat(amount) || 0;

  const lockedQuoteTotal = useMemo(() => {
    if (effectiveType === 'oco' && side === 'buy') {
      return Math.max(effPrice, effStop) * amt;
    }
    return effPrice * amt;
  }, [effectiveType, side, effPrice, effStop, amt]);

  const total = effPrice * amt;

  const isMakerEstimate = useMemo(() => {
    if (effectiveType === 'market') return false;
    if (postOnly) return true;
    if (effectiveType === 'limit') {
      if (timeInForce === 'IOC' || timeInForce === 'FOK') return false;
      if (side === 'buy' && effBestAsk > 0 && effPrice >= effBestAsk) return false;
      if (side === 'sell' && effBestBid > 0 && effPrice <= effBestBid) return false;
      return true;
    }
    return false;
  }, [effectiveType, postOnly, timeInForce, side, effBestAsk, effBestBid, effPrice]);

  const feeRate = isMakerEstimate ? coin.makerFee : coin.takerFee;
  const estFee = total * feeRate;

  const available = side === 'buy' ? balance.usdt : (balance[coin.base] ?? 0);
  const quoteRefPrice =
    effectiveType === 'oco' && side === 'buy' ? Math.max(effPrice, effStop || effPrice) : effPrice;
  const maxAmountByBalance =
    side === 'buy' && quoteRefPrice > 0 ? available / quoteRefPrice : available;

  const balanceLabel =
    side === 'buy'
      ? `Avail (${coin.quote === 'USDT' ? 'USDT' : 'USDT eq.'})`
      : `Avail (${coin.base})`;
  const balanceValue =
    side === 'buy'
      ? `${prefix}${formatPrice(available, coin.symbol)}`
      : `${available.toFixed(Math.max(lotDec, 4))} ${coin.base}`;

  const handleBboFill = useCallback(() => {
    if (bboPrice > 0) {
      const snapped = roundToTick(bboPrice, coin.tickSize);
      setPrice(snapped.toFixed(priceDecimals(snapped, coin.symbol)));
    }
  }, [bboPrice, coin.tickSize, coin.symbol]);

  const handlePct = useCallback(
    (pct: number) => {
      setSliderPct(pct);
      if ((side === 'buy' && quoteRefPrice <= 0) || maxAmountByBalance <= 0) {
        setAmount('');
        return;
      }
      const raw = (maxAmountByBalance * pct) / 100;
      const steps = Math.floor((raw + 1e-12) / coin.lotSize);
      const snapped = roundToLot(Math.max(steps, 0) * coin.lotSize, coin.lotSize);
      setAmount(snapped > 0 ? snapped.toFixed(lotDec) : '');
    },
    [side, quoteRefPrice, maxAmountByBalance, coin.lotSize, lotDec],
  );

  // Sync slider to manual amount edits.
  useEffect(() => {
    if (maxAmountByBalance <= 0) {
      setSliderPct(0);
      return;
    }
    const pct = (amt / maxAmountByBalance) * 100;
    setSliderPct(Math.min(Math.max(pct, 0), 100));
  }, [amt, maxAmountByBalance]);

  const handleTogglePostOnly = useCallback(() => {
    setPostOnly((prev) => {
      const next = !prev;
      if (next) setTimeInForce('GTC');
      return next;
    });
  }, []);

  const handleSelectTif = useCallback((nextTif: TimeInForce) => {
    setTimeInForce(nextTif);
    if (nextTif !== 'GTC') {
      setPostOnly(false);
    }
  }, []);

  // Real-time pre-trade validation readout.
  const validationError = useMemo<string | null>(() => {
    if (effectiveType !== 'market') {
      if (price !== '' && effPrice > 0 && !isStepAligned(effPrice, coin.tickSize)) {
        return `Price must align with tick size (${coin.tickSize})`;
      }
      if (effectiveType === 'stop-limit' && stopPrice !== '' && effStop > 0 && !isStepAligned(effStop, coin.tickSize)) {
        return `Stop price must align with tick size (${coin.tickSize})`;
      }
      if (effectiveType === 'oco') {
        if (ocoStopPrice !== '' && effOcoStop > 0 && !isStepAligned(effOcoStop, coin.tickSize)) {
          return `Stop trigger must align with tick size (${coin.tickSize})`;
        }
        if (stopPrice !== '' && effStop > 0 && !isStepAligned(effStop, coin.tickSize)) {
          return `Stop-limit price must align with tick size (${coin.tickSize})`;
        }
        if (effPrice > 0 && effOcoStop > 0 && effPrice === effOcoStop) {
          return 'OCO profit limit and stop trigger cannot be equal';
        }
      }
      if (postOnly && effPrice > 0) {
        if (side === 'buy' && effBestAsk > 0 && effPrice >= effBestAsk) {
          return `Post-Only buy must be below best ask (${prefix}${formatPrice(effBestAsk, coin.symbol)})`;
        }
        if (side === 'sell' && effBestBid > 0 && effPrice <= effBestBid) {
          return `Post-Only sell must be above best bid (${prefix}${formatPrice(effBestBid, coin.symbol)})`;
        }
      }
    }

    if (amt <= 0) return null;

    if (amt < coin.lotSize - 1e-12 || !isStepAligned(amt, coin.lotSize)) {
      return `Amount must be ≥ ${coin.lotSize} in ${coin.lotSize} ${coin.base} steps`;
    }
    const minRefPrice =
      effectiveType === 'oco' && effStop > 0 ? Math.min(effPrice, effStop) : effPrice;
    if (minRefPrice > 0 && minRefPrice * amt < coin.minNotional - 1e-8) {
      return `Order value must be at least ${prefix}${coin.minNotional} ${coin.quote}`;
    }
    if (side === 'buy' && lockedQuoteTotal > balance.usdt + 1e-9) {
      return 'Insufficient USDT balance';
    }
    if (side === 'sell' && amt > (balance[coin.base] ?? 0) + 1e-12) {
      return `Insufficient ${coin.base} balance`;
    }
    return null;
  }, [
    effectiveType,
    price,
    effPrice,
    stopPrice,
    effStop,
    ocoStopPrice,
    effOcoStop,
    postOnly,
    side,
    effBestAsk,
    effBestBid,
    amt,
    coin.tickSize,
    coin.lotSize,
    coin.minNotional,
    coin.base,
    coin.quote,
    coin.symbol,
    prefix,
    lockedQuoteTotal,
    balance,
  ]);

  const canSubmit = useMemo(() => {
    if (submitting || validationError) return false;
    if (amt <= 0) return false;
    if (effectiveType !== 'market' && effPrice <= 0) return false;
    if (effectiveType === 'stop-limit' && effStop <= 0) return false;
    if (effectiveType === 'oco' && (effOcoStop <= 0 || effStop <= 0)) return false;
    return true;
  }, [submitting, validationError, amt, effectiveType, effPrice, effStop, effOcoStop]);

  const showToast = useCallback((kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  // Receive 1-click lot sizes from ForexToolsPanel (placed after coin.symbol reset effect).
  useEffect(() => {
    if (!externalAmount || !Number.isFinite(externalAmount.amount) || externalAmount.amount <= 0) {
      return;
    }
    if (lastExternalNonceRef.current === externalAmount.nonce) return;
    lastExternalNonceRef.current = externalAmount.nonce;

    if (externalAmount.side) {
      setSide(externalAmount.side);
    }
    const snapped = roundToLot(externalAmount.amount, coin.lotSize);
    const nextAmt = snapped > 0 ? snapped : externalAmount.amount;
    setAmount(nextAmt.toFixed(lotDec));
    showToast(
      'ok',
      `Applied ${nextAmt.toFixed(lotDec)} ${coin.base} (${
        externalAmount.side === 'sell' ? 'Short / Sell' : 'Long / Buy'
      })`,
    );
  }, [externalAmount, coin.lotSize, coin.base, lotDec, showToast]);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const result = await placeOrder({
        symbol: coin.symbol,
        base: coin.base,
        quote: coin.quote,
        side,
        type: effectiveType,
        price: effPrice,
        stopPrice:
          effectiveType === 'stop-limit' || effectiveType === 'oco' ? effStop : undefined,
        ocoStopPrice: effectiveType === 'oco' ? effOcoStop : undefined,
        timeInForce: effectiveType === 'market' ? 'IOC' : timeInForce,
        postOnly: effectiveType === 'market' ? false : postOnly,
        bestBid: effBestBid,
        bestAsk: effBestAsk,
        amount: amt,
        total,
      });
      if (result.ok) {
        const label =
          effectiveType === 'oco'
            ? 'OCO'
            : effectiveType === 'stop-limit'
              ? 'Stop-Limit'
              : effectiveType === 'market'
                ? 'Market'
                : `Limit (${timeInForce})`;
        showToast('ok', `${side === 'buy' ? 'Buy' : 'Sell'} ${label} order submitted`);
        setAmount('');
        setSliderPct(0);
      } else {
        showToast('err', result.error ?? 'Order failed');
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    canSubmit,
    placeOrder,
    coin.symbol,
    coin.base,
    coin.quote,
    side,
    effectiveType,
    effPrice,
    effStop,
    effOcoStop,
    timeInForce,
    postOnly,
    effBestBid,
    effBestAsk,
    amt,
    total,
    showToast,
  ]);

  const submitBtnCls =
    side === 'buy'
      ? 'bg-bull hover:bg-bullDim text-white'
      : 'bg-bear hover:bg-bearDim text-white';

  // ─── Simple Mode: Crisp Instant Convert / Market Ticket ───
  if (isSimple) {
    return (
      <div className="relative flex flex-col overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
        <div className="flex items-center justify-between border-b border-line bg-bg-elevate px-3 py-2 dark:border-[#22252C] dark:bg-[#121316]">
          <div className="flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-brand" />
            <span className="font-display text-xs font-bold text-white">Instant Spot</span>
          </div>
          <span className="rounded-sm border border-line bg-bg-card px-2 py-0.5 text-[10px] font-semibold text-white dark:border-[#22252C] dark:bg-[#1E2026]">
            Market · 1-Tap
          </span>
        </div>

        {/* Buy / Sell segmented tabs */}
        <div className="grid grid-cols-2 gap-1 px-3 pt-2.5">
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setSide('buy')}
            className={`relative rounded py-2 text-xs font-bold transition-colors ${
              side === 'buy'
                ? 'text-white'
                : 'border border-line bg-bg-elevate text-muted hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
            }`}
            data-force-white={side === 'buy' ? 'true' : undefined}
          >
            {side === 'buy' && (
              <motion.span
                layoutId="spot-side-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="absolute inset-0 rounded bg-bull"
              />
            )}
            <span className="relative z-10">Buy {coin.base}</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setSide('sell')}
            className={`relative rounded py-2 text-xs font-bold transition-colors ${
              side === 'sell'
                ? 'text-white'
                : 'border border-line bg-bg-elevate text-muted hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
            }`}
            data-force-white={side === 'sell' ? 'true' : undefined}
          >
            {side === 'sell' && (
              <motion.span
                layoutId="spot-side-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="absolute inset-0 rounded bg-bear"
              />
            )}
            <span className="relative z-10">Sell {coin.base}</span>
          </motion.button>
        </div>

        <div className="flex flex-col gap-2.5 p-3">
          {/* Live conversion rate card */}
          <div className="flex items-center justify-between rounded border border-line bg-bg-elevate px-3 py-2 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
            <span className="text-muted">Live Rate</span>
            <span className="tabular font-bold text-white">
              1 {coin.base} ≈ {prefix}
              {formatPrice(livePrice, coin.symbol)} {coin.quote}
            </span>
          </div>

          {/* Amount input with Max */}
          <Field
            label={side === 'buy' ? `Buy Amount (${coin.base})` : `Sell Amount (${coin.base})`}
            suffix={coin.base}
            action={
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={() => handlePct(100)}
                className="rounded border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:bg-brand hover:text-onBrand"
              >
                Max
              </motion.button>
            }
          >
            <input
              type="number"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Min ${coin.lotSize}`}
              className="tabular w-full bg-transparent text-sm font-semibold text-white placeholder:text-muted focus:outline-none"
            />
          </Field>

          {/* Preset % pills */}
          <div className="grid grid-cols-4 gap-1.5">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <motion.button
                  type="button"
                  key={p}
                  whileTap={PRESS_TAP}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded border py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? side === 'buy'
                        ? 'border-bull/50 bg-bull/15 text-bull'
                        : 'border-bear/50 bg-bear/15 text-bear'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
                  }`}
                >
                  {p}%
                </motion.button>
              );
            })}
          </div>

          {/* Summary card */}
          <div className="space-y-1.5 rounded border border-line bg-bg-elevate px-3 py-2 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex items-center justify-between">
              <span className="text-muted">
                {side === 'buy' ? 'Est. Spend' : 'Est. Receive'}
              </span>
              <span className="tabular font-bold text-white">
                {prefix}
                {formatPrice(total, coin.symbol)}{' '}
                <span className="font-medium text-muted">{coin.quote}</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">
                Est. Fee (Taker {(coin.takerFee * 100).toFixed(2)}%)
              </span>
              <span className="tabular font-medium text-muted">
                {prefix}
                {estFee > 0 && estFee < 0.01 ? estFee.toFixed(4) : formatPrice(estFee, coin.symbol)}{' '}
                {coin.quote}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line/60 pt-1.5">
              <span className="flex items-center gap-1 text-muted">
                <Wallet className="h-3 w-3 text-brand" /> {balanceLabel}
              </span>
              <span className="tabular font-semibold text-white">{balanceValue}</span>
            </div>
          </div>

          {/* Min / Lot readout + validation */}
          <div className="flex items-center justify-between text-[10px] text-muted">
            <span>Min: {prefix}{coin.minNotional}</span>
            <span>Lot: {coin.lotSize} {coin.base}</span>
          </div>

          {validationError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-bear/35 bg-bear/10 px-2.5 py-1.5 text-[11px] font-medium text-bear">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          <motion.button
            type="button"
            whileTap={canSubmit ? PRESS_TAP : undefined}
            disabled={!canSubmit}
            onClick={handleSubmit}
            data-force-white="true"
            className={`w-full rounded py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${submitBtnCls}`}
          >
            {side === 'buy' ? `Buy ${coin.base} Instantly` : `Sell ${coin.base} Instantly`}
          </motion.button>
        </div>

        {toast && <Toast toast={toast} />}
      </div>
    );
  }

  // ─── Pro Mode: Full OKX-Style Order Controls ───
  return (
    <div className="relative flex flex-col overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      {/* Buy / Sell high-contrast segmented tabs */}
      <div className="grid grid-cols-2 gap-1 border-b border-line bg-bg-elevate p-2 dark:border-[#22252C] dark:bg-[#121316]">
        <motion.button
          type="button"
          whileTap={PRESS_TAP}
          onClick={() => setSide('buy')}
          className={`relative rounded py-1.5 text-xs font-bold transition-colors ${
            side === 'buy'
              ? 'text-white'
              : 'border border-line bg-bg-card text-muted hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]'
          }`}
          data-force-white={side === 'buy' ? 'true' : undefined}
        >
          {side === 'buy' && (
            <motion.span
              layoutId="spot-side-pill"
              transition={SPRING_SNAPPY}
              aria-hidden="true"
              className="absolute inset-0 rounded bg-bull"
            />
          )}
          <span className="relative z-10">Buy {coin.base}</span>
        </motion.button>
        <motion.button
          type="button"
          whileTap={PRESS_TAP}
          onClick={() => setSide('sell')}
          className={`relative rounded py-1.5 text-xs font-bold transition-colors ${
            side === 'sell'
              ? 'text-white'
              : 'border border-line bg-bg-card text-muted hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]'
          }`}
          data-force-white={side === 'sell' ? 'true' : undefined}
        >
          {side === 'sell' && (
            <motion.span
              layoutId="spot-side-pill"
              transition={SPRING_SNAPPY}
              aria-hidden="true"
              className="absolute inset-0 rounded bg-bear"
            />
          )}
          <span className="relative z-10">Sell {coin.base}</span>
        </motion.button>
      </div>

      {/* Order Type tabs: Market | Limit | Stop-Limit | OCO */}
      <div className="grid grid-cols-4 gap-1 border-b border-line bg-bg-card px-2 py-1 dark:border-[#22252C] dark:bg-[#0A0B0D]">
        {ORDER_TYPES.map((t) => {
          const active = type === t.id;
          return (
            <motion.button
              type="button"
              key={t.id}
              whileTap={PRESS_TAP}
              onClick={() => setType(t.id)}
              className={`relative rounded-sm px-1.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'text-white'
                  : 'text-muted hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="spot-type-pill"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-sm bg-bg-elevate dark:bg-[#1E2026]"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </motion.button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 p-2.5">
        {/* Stop price (stop-limit only) */}
        {type === 'stop-limit' && (
          <Field label="Stop Price" suffix={coin.quote}>
            <input
              type="number"
              step="any"
              value={stopPrice}
              onChange={(e) => setStopPrice(e.target.value)}
              placeholder={livePrice.toFixed(dec)}
              className="tabular w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted focus:outline-none"
            />
          </Field>
        )}

        {/* Limit / Stop-Limit / OCO Profit Limit Price with BBO quick-fill */}
        {type !== 'market' ? (
          <Field
            label={type === 'oco' ? 'Profit Limit Price' : 'Price'}
            suffix={coin.quote}
            action={
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={handleBboFill}
                title={
                  postOnly
                    ? side === 'buy'
                      ? 'Fill Maker Best Bid (BBO)'
                      : 'Fill Maker Best Ask (BBO)'
                    : side === 'buy'
                      ? 'Fill Best Ask (BBO)'
                      : 'Fill Best Bid (BBO)'
                }
                className="rounded border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:bg-brand hover:text-onBrand"
              >
                {postOnly
                  ? side === 'buy'
                    ? 'BBO Bid'
                    : 'BBO Ask'
                  : side === 'buy'
                    ? 'BBO Ask'
                    : 'BBO Bid'}
              </motion.button>
            }
          >
            <input
              type="number"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={livePrice.toFixed(dec)}
              className="tabular w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted focus:outline-none"
            />
          </Field>
        ) : (
          <div className="flex items-center justify-between rounded border border-line bg-bg-elevate px-3 py-2 text-[11px] text-muted dark:border-[#22252C] dark:bg-[#121316]">
            <span>Market Price</span>
            <span className="tabular font-semibold text-white">
              Best (~{prefix}
              {formatPrice(livePrice, coin.symbol)})
            </span>
          </div>
        )}

        {/* OCO Stop Trigger & Stop-Limit Price */}
        {type === 'oco' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Stop Trigger" suffix={coin.quote}>
              <input
                type="number"
                step="any"
                value={ocoStopPrice}
                onChange={(e) => setOcoStopPrice(e.target.value)}
                placeholder={livePrice.toFixed(dec)}
                className="tabular w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted focus:outline-none"
              />
            </Field>
            <Field label="Stop-Limit Price" suffix={coin.quote}>
              <input
                type="number"
                step="any"
                value={stopPrice}
                onChange={(e) => setStopPrice(e.target.value)}
                placeholder={livePrice.toFixed(dec)}
                className="tabular w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted focus:outline-none"
              />
            </Field>
          </div>
        )}

        {/* Amount */}
        <Field label="Amount" suffix={coin.base}>
          <input
            type="number"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={`Step ${coin.lotSize}`}
            className="tabular w-full bg-transparent text-xs font-semibold text-white placeholder:text-muted focus:outline-none"
          />
        </Field>

        {/* % Quick-select slider & buttons */}
        <div>
          <input
            type="range"
            min={0}
            max={100}
            value={sliderPct}
            onChange={(e) => handlePct(Number(e.target.value))}
            aria-label="Order size percentage"
            className="w-full cursor-pointer"
            style={{ accentColor: side === 'buy' ? '#00C076' : '#F6465D' }}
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
                  className={`tabular rounded-sm border py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? side === 'buy'
                        ? 'border-bull/50 bg-bull/15 text-bull'
                        : 'border-bear/50 bg-bear/15 text-bear'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316]'
                  }`}
                >
                  {p}%
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Non-market TIF (GTC | IOC | FOK) & Post-Only controls */}
        {type !== 'market' && (
          <div className="flex items-center justify-between gap-2 rounded border border-line bg-bg-elevate px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex items-center gap-1">
              <span className="mr-0.5 text-[10px] font-medium text-muted">TIF</span>
              {TIF_OPTIONS.map((tif) => {
                const active = timeInForce === tif;
                return (
                  <button
                    type="button"
                    key={tif}
                    onClick={() => handleSelectTif(tif)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                      active
                        ? 'bg-brand/20 text-brand'
                        : 'text-muted hover:text-white'
                    }`}
                  >
                    {tif}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={postOnly}
              onClick={handleTogglePostOnly}
              className="flex items-center gap-1.5 text-[10px] font-semibold text-muted hover:text-white"
              title="Maker-only protection (cancels instead of crossing book)"
            >
              <ShieldCheck
                className={`h-3 w-3 ${postOnly ? 'text-bull' : 'text-muted'}`}
              />
              <span className={postOnly ? 'text-white' : ''}>Post-Only</span>
              <span
                className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition-colors ${
                  postOnly ? 'bg-bull' : 'bg-line'
                }`}
              >
                <span
                  className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white transition-transform ${
                    postOnly ? 'translate-x-3' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        )}

        {/* Total, Maker/Taker Fee & Instrument rules readout */}
        <div className="space-y-1.5 rounded border border-line bg-bg-elevate px-2.5 py-2 text-[11px] dark:border-[#22252C] dark:bg-[#121316]">
          <div className="flex items-center justify-between">
            <span className="text-muted">Est. Total</span>
            <span className="tabular font-bold text-white">
              {prefix}
              {formatPrice(total, coin.symbol)}{' '}
              <span className="font-medium text-muted">{coin.quote}</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">
              Est. Fee ({isMakerEstimate ? 'Maker' : 'Taker'} {(feeRate * 100).toFixed(2)}%)
            </span>
            <span className="tabular font-medium text-muted">
              {prefix}
              {estFee > 0 && estFee < 0.01 ? estFee.toFixed(4) : formatPrice(estFee, coin.symbol)}{' '}
              {coin.quote}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-line/60 pt-1.5">
            <span className="flex items-center gap-1 text-muted">
              <Wallet className="h-3 w-3 text-brand" /> {balanceLabel}
            </span>
            <span className="tabular font-semibold text-white">{balanceValue}</span>
          </div>
          <div className="flex items-center justify-between border-t border-line/40 pt-1 text-[10px] text-muted">
            <span>Min: {prefix}{coin.minNotional}</span>
            <span>Lot: {coin.lotSize}</span>
            <span>Tick: {coin.tickSize}</span>
          </div>
        </div>

        {/* Inline pre-trade validation readout */}
        {validationError && (
          <div className="flex items-center gap-1.5 rounded-lg border border-bear/35 bg-bear/10 px-2.5 py-1.5 text-[11px] font-medium text-bear">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Submit */}
        <motion.button
          type="button"
          whileTap={canSubmit ? PRESS_TAP : undefined}
          disabled={!canSubmit}
          onClick={handleSubmit}
          data-force-white="true"
          className={`mt-0.5 w-full rounded py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${submitBtnCls}`}
        >
          {side === 'buy' ? 'Buy' : 'Sell'} {coin.base}
        </motion.button>
      </div>

      {toast && <Toast toast={toast} />}
    </div>
  );
});

function Toast({ toast }: { toast: { kind: 'ok' | 'err'; msg: string } }) {
  return (
    <div
      className={`absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold shadow-lg ${
        toast.kind === 'ok'
          ? 'border-bull/40 bg-bg-card text-bull'
          : 'border-bear/40 bg-bg-card text-bear'
      }`}
    >
      {toast.kind === 'ok' ? (
        <Check className="h-4 w-4 shrink-0" />
      ) : (
        <AlertCircle className="h-4 w-4 shrink-0" />
      )}
      <span className="truncate">{toast.msg}</span>
    </div>
  );
}

function Field({
  label,
  suffix,
  action,
  children,
}: {
  label: string;
  suffix: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded border border-line bg-bg-input px-2.5 py-1.5 transition-colors focus-within:border-brand dark:border-[#22252C] dark:bg-[#1E2026]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-muted">{label}</span>
        <div className="flex items-center gap-1.5">
          {action}
          <span className="rounded-sm bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted dark:bg-[#121316]">
            {suffix}
          </span>
        </div>
      </div>
      <div className="mt-0.5 flex items-center">{children}</div>
    </div>
  );
}
