import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, CreditCard, ShieldCheck, Check, AlertCircle, Loader2, Sparkles } from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { CoinIcon } from '@/components/CoinIcon';
import { formatPrice } from '@/utils/format';
import { useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

interface CardBuyModalProps {
  open: boolean;
  onClose: () => void;
  prices?: Record<string, TickerPrice>;
}

type FiatCurrency = 'INR' | 'USD' | 'EUR';
type CryptoAsset = 'USDT' | 'BTC' | 'ETH' | 'SOL';

const FIAT_RATES: Record<FiatCurrency, { symbol: string; perUsd: number; presets: number[] }> = {
  INR: { symbol: '₹', perUsd: 83.5, presets: [5000, 10000, 25000, 50000] },
  USD: { symbol: '$', perUsd: 1, presets: [100, 500, 1000, 2500] },
  EUR: { symbol: '€', perUsd: 0.92, presets: [100, 500, 1000, 2500] },
};

const CRYPTOS: CryptoAsset[] = ['USDT', 'BTC', 'ETH', 'SOL'];

const PROVIDERS = [
  { id: 'Simplex', feePct: 0.025, badge: 'Visa / Mastercard', eta: 'Instant' },
  { id: 'XanPool', feePct: 0.018, badge: 'Lowest Fee · UPI / Card', eta: '~1 min' },
  { id: 'MoonPay', feePct: 0.029, badge: 'Global Cards / Apple Pay', eta: 'Instant' },
] as const;

export function CardBuyModal({ open, onClose, prices }: CardBuyModalProps) {
  const { user, profile } = useAuth();
  const { recordDeposit, getBalance } = useWallet();

  const [fiat, setFiat] = useState<FiatCurrency>('INR');
  const [spendInput, setSpendInput] = useState('10000');
  const [crypto, setCrypto] = useState<CryptoAsset>('USDT');
  const [providerId, setProviderId] = useState<(typeof PROVIDERS)[number]['id']>('XanPool');
  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<{ cryptoAmt: number; ref: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setReceipt(null);
    }
  }, [open]);

  const fiatMeta = FIAT_RATES[fiat];
  const spend = parseFloat(spendInput) || 0;
  const provider = PROVIDERS.find((p) => p.id === providerId) ?? PROVIDERS[0];

  const quoteSymbol = open && crypto !== 'USDT' ? `${crypto}USDT` : '';
  const liveTicker = useSymbolPrice(quoteSymbol);

  const cryptoUsdPrice = useMemo(() => {
    if (crypto === 'USDT') return 1;
    const sym = `${crypto}USDT`;
    return (
      liveTicker?.price ??
      marketStore.getSymbolPrice(sym)?.price ??
      prices?.[sym]?.price ??
      COIN_BY_SYMBOL[sym]?.price ??
      1
    );
  }, [crypto, liveTicker, prices]);

  const quote = useMemo(() => {
    const feeFiat = spend * provider.feePct;
    const netFiat = Math.max(spend - feeFiat, 0);
    const netUsd = netFiat / fiatMeta.perUsd;
    const receiveCrypto = cryptoUsdPrice > 0 ? netUsd / cryptoUsdPrice : 0;
    const effectiveFiatPerUnit = cryptoUsdPrice * fiatMeta.perUsd;
    return { feeFiat, netUsd, receiveCrypto, effectiveFiatPerUnit };
  }, [spend, provider.feePct, fiatMeta.perUsd, cryptoUsdPrice]);

  const fundingBal = getBalance(crypto, 'funding');

  const fillDemoCard = () => {
    setCardName(profile?.displayName ?? 'Coinance Trader');
    setCardNumber('4532 8910 3341 4242');
    setExpiry('08/29');
    setCvv('742');
  };

  const handleCheckout = async () => {
    setError(null);
    if (profile?.frozen) {
      setError('Account is frozen. Contact support.');
      return;
    }
    if (spend <= 0 || quote.receiveCrypto <= 0) {
      setError('Enter a valid spend amount.');
      return;
    }
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 12 || !cardName.trim() || expiry.trim().length < 4 || cvv.trim().length < 3) {
      setError('Enter card details (or click Fill Demo Card) to complete simulated checkout.');
      return;
    }

    setLoading(true);
    const ref = `${provider.id} · ${fiat} ${spend.toLocaleString()} (•••• ${digits.slice(-4)})`;
    const roundedCrypto = Number(quote.receiveCrypto.toFixed(crypto === 'USDT' ? 2 : 6));
    const res = await recordDeposit(crypto, `CARD:${provider.id}`, roundedCrypto, ref);
    setLoading(false);

    if (res.ok) {
      setReceipt({ cryptoAmt: roundedCrypto, ref });
    } else {
      setError(res.error ?? 'Card purchase failed');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Buy crypto with card"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
          >
            {/* Subtle top coral hairline glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
            />
            {/* Mobile sheet handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/10 text-brand">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Buy Crypto with Card
                  </h3>
                  <p className="text-[11px] text-muted">Simplex, XanPool &amp; MoonPay · Instant to Funding</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close card purchase modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex-1 space-y-4 overflow-y-auto p-5 safe-bottom">
              {!user && (
                <div className="rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs font-medium text-brand">
                  Demo Mode active — credits your simulated Funding wallet. Sign in to save to database.
                </div>
              )}

              {receipt ? (
                <div className="space-y-4 py-4 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-bull/30 bg-bull/10 text-bull">
                    <Check className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-white">Purchase Completed!</div>
                    <p className="mt-1 text-xs text-muted">
                      Credited{' '}
                      <span className="tabular font-semibold text-bull">
                        +{receipt.cryptoAmt} {crypto}
                      </span>{' '}
                      to your Funding Wallet.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-line/80 bg-bg-input/80 p-3.5 text-left text-xs">
                    <div className="flex justify-between py-1">
                      <span className="text-muted">Provider</span>
                      <span className="font-semibold text-white">{provider.id}</span>
                    </div>
                    <div className="flex justify-between gap-3 py-1">
                      <span className="text-muted">Reference</span>
                      <span className="tabular text-right font-medium text-white">{receipt.ref}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted">New Funding Balance</span>
                      <span className="tabular font-semibold text-white">
                        {fundingBal.toFixed(crypto === 'USDT' ? 2 : 6)} {crypto}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-xl bg-gradient-to-r from-brand to-brand-400 py-2.5 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  {/* Spend Fiat */}
                  <div className="rounded-xl border border-line bg-bg-input p-3.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span className="font-medium">You Spend</span>
                      <div className="flex gap-1">
                        {(Object.keys(FIAT_RATES) as FiatCurrency[]).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => {
                              setFiat(f);
                              setSpendInput(String(FIAT_RATES[f].presets[1]));
                            }}
                            className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition-all ${
                              fiat === f
                                ? 'bg-brand text-onBrand shadow-glow'
                                : 'border border-line/80 bg-bg-card text-muted hover:text-white'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="tabular text-lg font-bold text-muted">{fiatMeta.symbol}</span>
                      <input
                        type="number"
                        value={spendInput}
                        onChange={(e) => setSpendInput(e.target.value)}
                        placeholder="0.00"
                        className="tabular w-full bg-transparent text-xl font-bold text-white placeholder:text-muted focus:outline-none"
                      />
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {fiatMeta.presets.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSpendInput(String(p))}
                          className="tabular rounded-lg border border-line/80 bg-bg-card px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-brand/50 hover:text-white"
                        >
                          {fiatMeta.symbol}
                          {p.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Receive Crypto */}
                  <div className="rounded-xl border border-line/80 bg-bg-input/80 p-3.5">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span className="font-medium">You Receive (Estimated)</span>
                      <span className="tabular">
                        1 {crypto} ≈ {fiatMeta.symbol}
                        {formatPrice(quote.effectiveFiatPerUnit)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="tabular text-xl font-bold text-white">
                        {quote.receiveCrypto.toFixed(crypto === 'USDT' ? 2 : 6)}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {CRYPTOS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setCrypto(c)}
                            className={`flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold transition-all ${
                              crypto === c
                                ? 'bg-brand text-onBrand shadow-glow'
                                : 'border border-line/80 bg-bg-card text-muted hover:border-brand/40 hover:text-white'
                            }`}
                          >
                            <CoinIcon base={c} size={16} />
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Payment Provider */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Payment Provider
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {PROVIDERS.map((p) => {
                        const active = providerId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setProviderId(p.id)}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              active
                                ? 'border-brand bg-brand/10 ring-1 ring-brand/30'
                                : 'border-line/80 bg-bg-input/80 hover:border-brand/40 hover:bg-bg-hover'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">{p.id}</span>
                              <span className="tabular text-[10px] font-semibold text-brand">
                                {(p.feePct * 100).toFixed(1)}%
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-muted">{p.badge}</div>
                            <div className="mt-0.5 text-[10px] font-semibold text-bull">{p.eta}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fee Breakdown */}
                  <div className="space-y-1.5 rounded-xl border border-line/80 bg-bg-input/60 px-3.5 py-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">
                        Provider Fee (<span className="tabular">{(provider.feePct * 100).toFixed(1)}%</span>)
                      </span>
                      <span className="tabular font-semibold text-white">
                        {fiatMeta.symbol}
                        {quote.feeFiat.toFixed(2)} {fiat}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Destination Wallet</span>
                      <span className="font-semibold text-white">Funding Wallet ({crypto})</span>
                    </div>
                  </div>

                  {/* Simulated Card Checkout Details */}
                  <div className="space-y-2.5 rounded-xl border border-line/80 bg-bg-input/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <ShieldCheck className="h-3.5 w-3.5 text-bull" /> Simulated Card Checkout
                      </span>
                      <button
                        type="button"
                        onClick={fillDemoCard}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                      >
                        <Sparkles className="h-3 w-3" /> Fill Demo Card
                      </button>
                    </div>
                    <input
                      type="text"
                      value={cardName}
                      onChange={(e) => setCardName(e.target.value)}
                      placeholder="Cardholder Name"
                      className="h-9 w-full rounded-xl border border-line bg-bg-card px-3 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                    <input
                      type="text"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="Card Number (simulated)"
                      maxLength={19}
                      className="tabular h-9 w-full rounded-xl border border-line bg-bg-card px-3 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={expiry}
                        onChange={(e) => setExpiry(e.target.value)}
                        placeholder="MM/YY"
                        maxLength={5}
                        className="tabular h-9 w-full rounded-xl border border-line bg-bg-card px-3 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                      />
                      <input
                        type="password"
                        value={cvv}
                        onChange={(e) => setCvv(e.target.value)}
                        placeholder="CVV"
                        maxLength={4}
                        className="tabular h-9 w-full rounded-xl border border-line bg-bg-card px-3 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 rounded-xl border border-bear/30 bg-bear/15 px-3.5 py-2.5 text-xs font-medium text-bear">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={loading}
                    className="tabular flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand to-brand-400 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CreditCard className="h-4 w-4" />
                    )}
                    Pay {fiatMeta.symbol}
                    {spend.toLocaleString()} &amp; Receive {quote.receiveCrypto.toFixed(crypto === 'USDT' ? 2 : 4)}{' '}
                    {crypto}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
