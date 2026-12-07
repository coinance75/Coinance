import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Wallet } from 'lucide-react';
import type { Coin, OrderSide, OrderType, TickerPrice } from '@/types';
import { useOrders } from '@/context/OrdersContext';
import { formatPrice, quotePrefix } from '@/utils/format';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';

interface OrderPanelProps {
  coin: Coin;
  prices?: Record<string, TickerPrice>;
  externalPrice?: number;
  bestBid?: number;
  bestAsk?: number;
}

const ORDER_TYPES: { id: OrderType; label: string }[] = [
  { id: 'limit', label: 'Limit' },
  { id: 'market', label: 'Market' },
  { id: 'stop-limit', label: 'Stop-Limit' },
];

const PCT_BUTTONS = [25, 50, 75, 100];
const FEE_RATE = 0.001; // 0.1% spot fee

const FOUR_DEC_FX = new Set(['EURUSD', 'GBPUSD', 'AUDUSD']);
const THREE_DEC_SYM = new Set(['USDJPY', 'XAGUSD', 'XAG-USDT-SWAP']);
const TWO_DEC_SYM = new Set([
  'USDINR',
  'XAUUSD',
  'XAU-USDT-SWAP',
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

function amountDecimals(p: number): number {
  if (p >= 1000) return 5;
  if (p >= 1) return 4;
  if (p >= 0.01) return 2;
  return 0;
}

export const OrderPanel = memo(function OrderPanel({
  coin,
  prices,
  externalPrice,
  bestBid,
  bestAsk,
}: OrderPanelProps) {
  const { balance, placeOrder } = useOrders();
  const [side, setSide] = useState<OrderSide>('buy');
  const [type, setType] = useState<OrderType>('limit');
  const [price, setPrice] = useState<string>('');
  const [stopPrice, setStopPrice] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [sliderPct, setSliderPct] = useState(0);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ticker = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const tp = ticker ?? prices?.[coin.symbol];
  const livePrice = topOfBook.price > 0 ? topOfBook.price : (tp?.price ?? coin.price);
  const prefix = quotePrefix(coin.quote);
  const dec = priceDecimals(livePrice, coin.symbol);

  // Reset ticket inputs and sync price when switching trading pair.
  useEffect(() => {
    setPrice(livePrice.toFixed(priceDecimals(livePrice, coin.symbol)));
    setStopPrice('');
    setAmount('');
    setSliderPct(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin.symbol]);

  // External price click from OrderBook.
  useEffect(() => {
    if (externalPrice && externalPrice > 0) {
      setPrice(externalPrice.toFixed(priceDecimals(externalPrice, coin.symbol)));
      if (type === 'market') {
        setType('limit');
      }
    }
  }, [externalPrice, coin.symbol, type]);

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
  const bboPrice = side === 'buy' ? effBestAsk : effBestBid;

  const effPrice = type === 'market' ? livePrice : parseFloat(price) || 0;
  const effStop = parseFloat(stopPrice) || 0;
  const amt = parseFloat(amount) || 0;
  const total = effPrice * amt;
  const estFee = total * FEE_RATE;

  const available = side === 'buy' ? balance.usdt : balance[coin.base] ?? 0;
  const maxAmountByBalance =
    side === 'buy' && effPrice > 0 ? available / effPrice : available;

  const balanceLabel =
    side === 'buy' ? `Avail (${coin.quote === 'USDT' ? 'USDT' : 'USDT eq.'})` : `Avail (${coin.base})`;
  const balanceValue =
    side === 'buy'
      ? `${prefix}${formatPrice(available, coin.symbol)}`
      : `${available.toFixed(6)} ${coin.base}`;

  const handleBboFill = useCallback(() => {
    if (bboPrice > 0) {
      setPrice(bboPrice.toFixed(priceDecimals(bboPrice, coin.symbol)));
    }
  }, [bboPrice, coin.symbol]);

  const handlePct = useCallback(
    (pct: number) => {
      setSliderPct(pct);
      if (effPrice <= 0 || maxAmountByBalance <= 0) {
        setAmount('');
        return;
      }
      const a = (maxAmountByBalance * pct) / 100;
      setAmount(a > 0 ? a.toFixed(amountDecimals(coin.price)) : '');
    },
    [effPrice, maxAmountByBalance, coin.price],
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

  const canSubmit = useMemo(() => {
    if (amt <= 0) return false;
    if (type !== 'market' && effPrice <= 0) return false;
    if (type === 'stop-limit' && effStop <= 0) return false;
    return true;
  }, [amt, effPrice, effStop, type]);

  const showToast = useCallback((kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const handleSubmit = useCallback(async () => {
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
      showToast('ok', `${side === 'buy' ? 'Buy' : 'Sell'} ${type} order submitted`);
      setAmount('');
      setSliderPct(0);
    } else {
      showToast('err', result.error ?? 'Order failed');
    }
  }, [placeOrder, coin.symbol, coin.base, coin.quote, side, type, effPrice, effStop, amt, total, showToast]);

  const submitBtnCls =
    side === 'buy'
      ? 'bg-bull hover:bg-bullDim text-white'
      : 'bg-bear hover:bg-bearDim text-white';

  return (
    <div className="relative flex flex-col overflow-hidden rounded-xl border border-line bg-bg-card shadow-card">
      {/* Buy / Sell high-contrast segmented tabs */}
      <div className="grid grid-cols-2 gap-1 border-b border-line p-2.5">
        <button
          type="button"
          onClick={() => setSide('buy')}
          className={`rounded-lg py-2 text-xs font-bold transition-colors ${
            side === 'buy'
              ? 'bg-bull text-white'
              : 'bg-bg-elevate text-muted hover:text-white'
          }`}
          data-force-white={side === 'buy' ? 'true' : undefined}
        >
          Buy {coin.base}
        </button>
        <button
          type="button"
          onClick={() => setSide('sell')}
          className={`rounded-lg py-2 text-xs font-bold transition-colors ${
            side === 'sell'
              ? 'bg-bear text-white'
              : 'bg-bg-elevate text-muted hover:text-white'
          }`}
          data-force-white={side === 'sell' ? 'true' : undefined}
        >
          Sell {coin.base}
        </button>
      </div>

      {/* Order Type tabs */}
      <div className="flex items-center gap-1 border-b border-line px-3 py-1.5">
        {ORDER_TYPES.map((t) => {
          const active = type === t.id;
          return (
            <button
              type="button"
              key={t.id}
              onClick={() => setType(t.id)}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-bg-elevate text-white'
                  : 'text-muted hover:text-white'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 p-3">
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

        {/* Limit / Stop-Limit Price with BBO quick-fill */}
        {type !== 'market' ? (
          <Field
            label="Price"
            suffix={coin.quote}
            action={
              <button
                type="button"
                onClick={handleBboFill}
                title={side === 'buy' ? 'Fill Best Ask (BBO)' : 'Fill Best Bid (BBO)'}
                className="rounded border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:bg-brand hover:text-onBrand"
              >
                {side === 'buy' ? 'BBO Ask' : 'BBO Bid'}
              </button>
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
          <div className="flex items-center justify-between rounded-lg border border-line bg-bg-elevate/70 px-3 py-2 text-[11px] text-muted">
            <span>Market Price</span>
            <span className="tabular font-semibold text-white">
              Best (~{prefix}
              {formatPrice(livePrice, coin.symbol)})
            </span>
          </div>
        )}

        {/* Amount */}
        <Field label="Amount" suffix={coin.base}>
          <input
            type="number"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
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
            style={{ accentColor: side === 'buy' ? '#0ECB81' : '#F6465D' }}
          />
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <button
                  type="button"
                  key={p}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded border py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? side === 'buy'
                        ? 'border-bull/50 bg-bull/15 text-bull'
                        : 'border-bear/50 bg-bear/15 text-bear'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
                  }`}
                >
                  {p}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Total & Fee preview */}
        <div className="space-y-1.5 rounded-lg border border-line bg-bg-elevate/60 px-3 py-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-muted">Est. Total</span>
            <span className="tabular font-bold text-white">
              {prefix}
              {formatPrice(total, coin.symbol)}{' '}
              <span className="font-medium text-muted">{coin.quote}</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Est. Fee (0.1%)</span>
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

        {/* Submit */}
        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSubmit}
          data-force-white="true"
          className={`mt-0.5 rounded-lg py-2.5 text-xs font-bold transition-colors active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 ${submitBtnCls}`}
        >
          {side === 'buy' ? 'Buy' : 'Sell'} {coin.base}
        </button>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold shadow-lg ${
            toast.kind === 'ok'
              ? 'border-bull/40 bg-bg-card text-bull'
              : 'border-bear/40 bg-bg-card text-bear'
          }`}
        >
          {toast.kind === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span className="truncate">{toast.msg}</span>
        </div>
      )}
    </div>
  );
});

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
    <div className="rounded-lg border border-line bg-bg-input px-3 py-1.5 transition-colors focus-within:border-brand">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium text-muted">{label}</span>
        <div className="flex items-center gap-1.5">
          {action}
          <span className="rounded bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted">
            {suffix}
          </span>
        </div>
      </div>
      <div className="mt-1 flex items-center">{children}</div>
    </div>
  );
}
