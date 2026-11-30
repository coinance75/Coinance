import { useEffect, useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, AlertCircle, Wallet } from 'lucide-react';
import type { Coin, OrderSide, OrderType, TickerPrice } from '@/types';
import { useOrders } from '@/context/OrdersContext';
import { formatPrice } from '@/utils/format';

interface OrderPanelProps {
  coin: Coin;
  prices: Record<string, TickerPrice>;
  externalPrice?: number;
}

const ORDER_TYPES: { id: OrderType; label: string }[] = [
  { id: 'limit', label: 'Limit' },
  { id: 'market', label: 'Market' },
  { id: 'stop-limit', label: 'Stop-Limit' },
];

const PCT_BUTTONS = [25, 50, 75, 100];

export function OrderPanel({ coin, prices, externalPrice }: OrderPanelProps) {
  const uid = useId();
  const { balance, placeOrder } = useOrders();
  const [side, setSide] = useState<OrderSide>('buy');
  const [type, setType] = useState<OrderType>('limit');
  const [price, setPrice] = useState<string>('');
  const [stopPrice, setStopPrice] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [sliderPct, setSliderPct] = useState(0);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const tp = prices[coin.symbol];
  const livePrice = tp?.price ?? coin.price;

  // Sync limit price to live market price by default, or when pair changes.
  useEffect(() => {
    if (type === 'limit' && price === '') {
      setPrice(livePrice.toFixed(priceDecimals(livePrice)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin.symbol]);

  // External price click from the order book.
  useEffect(() => {
    if (externalPrice && externalPrice > 0) {
      setPrice(externalPrice.toFixed(priceDecimals(externalPrice)));
    }
  }, [externalPrice]);

  const effPrice = type === 'market' ? livePrice : parseFloat(price) || 0;
  const effStop = parseFloat(stopPrice) || 0;
  const amt = parseFloat(amount) || 0;
  const total = effPrice * amt;

  // Available balance for the slider.
  const available = side === 'buy' ? balance.usdt : balance[coin.base] ?? 0;
  const maxAmountByBalance = side === 'buy' && effPrice > 0 ? available / effPrice : available;

  const balanceLabel = side === 'buy' ? 'Available USDT' : `Available ${coin.base}`;
  const balanceValue = side === 'buy' ? formatPrice(available) : available.toFixed(6);

  const handlePct = (pct: number) => {
    setSliderPct(pct);
    if (effPrice <= 0) return;
    const a = (maxAmountByBalance * pct) / 100;
    setAmount(a.toFixed(amountDecimals(coin.price)));
  };

  // Sync slider to manual amount input.
  useEffect(() => {
    if (maxAmountByBalance <= 0) return;
    const pct = (amt / maxAmountByBalance) * 100;
    setSliderPct(Math.min(Math.max(pct, 0), 100));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount]);

  const canSubmit = useMemo(() => {
    if (amt <= 0) return false;
    if (type !== 'market' && effPrice <= 0) return false;
    if (type === 'stop-limit' && effStop <= 0) return false;
    return true;
  }, [amt, effPrice, effStop, type]);

  const showToast = (kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSubmit = async () => {
    const result = await placeOrder({
      symbol: coin.symbol,
      base: coin.base,
      quote: coin.quote,
      side,
      type,
      price: effPrice,
      stopPrice: type === 'stop-limit' ? effStop : undefined,
      amount: amt,
      total,
    });
    if (result.ok) {
      showToast('ok', `${side === 'buy' ? 'Buy' : 'Sell'} order placed`);
      setAmount('');
      setSliderPct(0);
    } else {
      showToast('err', result.error ?? 'Order failed');
    }
  };

  const accent = side === 'buy' ? 'bull' : 'bear';
  const accentBg =
    side === 'buy'
      ? 'bg-gradient-to-r from-bull to-emerald-500 shadow-sm hover:brightness-110'
      : 'bg-gradient-to-r from-bear to-brand shadow-glow-brand hover:brightness-110';

  return (
    <div className="glass-panel-elevated relative flex flex-col overflow-hidden rounded-2xl">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
          side === 'buy' ? 'via-bull/60' : 'via-brand/60'
        } to-transparent transition-colors`}
      />

      {/* Buy / Sell segmented toggle */}
      <div className="p-3 pb-2">
        <div className="glass-panel grid grid-cols-2 gap-1 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setSide('buy')}
            className={`relative rounded-lg py-2 text-xs font-semibold transition-colors ${
              side === 'buy' ? 'text-onBrand' : 'text-muted hover:text-white'
            }`}
          >
            {side === 'buy' && (
              <motion.span
                layoutId={`spot-side-${uid}`}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-bull to-emerald-500 shadow-sm"
              />
            )}
            <span className="relative z-10">Buy</span>
          </button>
          <button
            type="button"
            onClick={() => setSide('sell')}
            className={`relative rounded-lg py-2 text-xs font-semibold transition-colors ${
              side === 'sell' ? 'text-onBrand' : 'text-muted hover:text-white'
            }`}
          >
            {side === 'sell' && (
              <motion.span
                layoutId={`spot-side-${uid}`}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-bear to-brand shadow-glow-brand"
              />
            )}
            <span className="relative z-10">Sell</span>
          </button>
        </div>
      </div>

      {/* Order type tabs */}
      <div className="flex items-center gap-1 border-b border-line/60 px-3 pb-2.5">
        {ORDER_TYPES.map((t) => {
          const active = type === t.id;
          return (
            <button
              type="button"
              key={t.id}
              onClick={() => setType(t.id)}
              className={`relative rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                active ? 'text-white' : 'text-muted hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={`spot-type-${uid}`}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="glass-panel absolute inset-0 rounded-lg"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 p-3">
        {/* Stop price (stop-limit only) */}
        {type === 'stop-limit' && (
          <Field label="Stop Price" suffix="USDT">
            <input
              type="number"
              value={stopPrice}
              onChange={(e) => setStopPrice(e.target.value)}
              placeholder="0.00"
              className="tabular w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
            />
          </Field>
        )}

        {/* Price (hidden for market) */}
        {type !== 'market' && (
          <Field label="Price" suffix="USDT">
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={livePrice.toFixed(priceDecimals(livePrice))}
              className="tabular w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
            />
          </Field>
        )}
        {type === 'market' && (
          <div className="glass-panel rounded-xl px-3 py-2.5 text-xs text-muted">
            Market order — executes at best available price (
            <span className="tabular font-semibold text-white">~${formatPrice(livePrice)}</span>)
          </div>
        )}

        {/* Amount */}
        <Field label="Amount" suffix={coin.base}>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="tabular w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
          />
        </Field>

        {/* Slider */}
        <div className="px-0.5">
          <input
            type="range"
            min={0}
            max={100}
            value={sliderPct}
            onChange={(e) => handlePct(Number(e.target.value))}
            className={`w-full accent-${accent}`}
            style={{ accentColor: side === 'buy' ? '#0ECB81' : '#FB5577' }}
          />
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <button
                  type="button"
                  key={p}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded-lg border py-1 text-xs font-semibold transition-all ${
                    active
                      ? side === 'buy'
                        ? 'border-bull/45 bg-bull/15 text-bull'
                        : 'border-brand/45 bg-brand/15 text-brand'
                      : 'border-line/65 bg-bg-elevate/55 text-muted backdrop-blur-sm hover:border-brand/35 hover:text-white'
                  }`}
                >
                  {p}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Total */}
        <Field label="Total" suffix="USDT">
          <span className="tabular w-full text-sm font-semibold text-white">{total.toFixed(2)}</span>
        </Field>

        {/* Balance */}
        <div className="glass-panel flex items-center justify-between rounded-xl px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted">
            <Wallet className="h-3.5 w-3.5 text-brand" /> {balanceLabel}
          </span>
          <span className="tabular font-semibold text-white">{balanceValue}</span>
        </div>

        {/* Submit */}
        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className={`mt-1 rounded-xl py-3 text-sm font-semibold text-onBrand transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${accentBg}`}
        >
          {side === 'buy' ? 'Buy' : 'Sell'} {coin.base}
        </button>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className={`absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md ${
              toast.kind === 'ok'
                ? 'border-bull/35 bg-bull/20 text-bull'
                : 'border-bear/35 bg-bear/20 text-bear'
            }`}
          >
            {toast.kind === 'ok' ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Field({
  label,
  suffix,
  children,
}: {
  label: string;
  suffix: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line/70 bg-bg-input/75 px-3 py-2 backdrop-blur-md shadow-[inset_0_1px_0_0_rgba(255,255,255,0.45)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] transition-all focus-within:border-brand/70 focus-within:ring-2 focus-within:ring-brand/20">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted">{label}</span>
        <span className="rounded bg-bg-elevate/80 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
          {suffix}
        </span>
      </div>
      <div className="mt-1 flex items-center">{children}</div>
    </div>
  );
}

function priceDecimals(p: number): number {
  if (p >= 1000) return 2;
  if (p >= 1) return 2;
  if (p >= 0.01) return 4;
  if (p >= 0.0001) return 6;
  return 8;
}

function amountDecimals(p: number): number {
  if (p >= 1000) return 5;
  if (p >= 1) return 4;
  if (p >= 0.01) return 2;
  return 0;
}
