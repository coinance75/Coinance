import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  Users,
  ShieldCheck,
  Clock,
  Check,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { CoinIcon } from '@/components/CoinIcon';
import { formatPrice } from '@/utils/format';

interface P2pModalProps {
  open: boolean;
  onClose: () => void;
  prices: Record<string, TickerPrice>;
}

type P2pSide = 'buy' | 'sell';
type P2pFiat = 'INR' | 'USD';
type P2pCrypto = 'USDT' | 'BTC' | 'ETH';
type P2pMethod = 'All' | 'UPI' | 'IMPS' | 'Bank Transfer';

interface MerchantOffer {
  id: string;
  merchant: string;
  completionRate: number;
  orders: number;
  spreadPct: number;
  availableUsd: number;
  minFiat: Record<P2pFiat, number>;
  maxFiat: Record<P2pFiat, number>;
  methods: Array<'UPI' | 'IMPS' | 'Bank Transfer'>;
  handle: string;
}

const FIAT_PER_USD: Record<P2pFiat, { symbol: string; rate: number }> = {
  INR: { symbol: '₹', rate: 84.1 },
  USD: { symbol: '$', rate: 1.0 },
};

const CRYPTOS: P2pCrypto[] = ['USDT', 'BTC', 'ETH'];
const METHODS: P2pMethod[] = ['All', 'UPI', 'IMPS', 'Bank Transfer'];

const MERCHANTS: MerchantOffer[] = [
  {
    id: 'm1',
    merchant: 'KoinDesk_Pro',
    completionRate: 99.6,
    orders: 2480,
    spreadPct: 0.002,
    availableUsd: 42500,
    minFiat: { INR: 1000, USD: 50 },
    maxFiat: { INR: 250000, USD: 5000 },
    methods: ['UPI', 'IMPS'],
    handle: 'koindesk.escrow@icici',
  },
  {
    id: 'm2',
    merchant: 'BharatCryptoHub',
    completionRate: 99.1,
    orders: 1640,
    spreadPct: 0.004,
    availableUsd: 28000,
    minFiat: { INR: 2000, USD: 100 },
    maxFiat: { INR: 500000, USD: 10000 },
    methods: ['IMPS', 'Bank Transfer'],
    handle: 'AC 9082114402 · IFSC HDFC0001024',
  },
  {
    id: 'm3',
    merchant: 'AlphaOTC_Desk',
    completionRate: 98.8,
    orders: 910,
    spreadPct: 0.006,
    availableUsd: 95000,
    minFiat: { INR: 5000, USD: 200 },
    maxFiat: { INR: 1000000, USD: 25000 },
    methods: ['UPI', 'Bank Transfer'],
    handle: 'alphaotc@okaxis',
  },
  {
    id: 'm4',
    merchant: 'SwiftFiat_Exchange',
    completionRate: 99.4,
    orders: 3120,
    spreadPct: 0.003,
    availableUsd: 18500,
    minFiat: { INR: 500, USD: 25 },
    maxFiat: { INR: 150000, USD: 3000 },
    methods: ['UPI', 'IMPS', 'Bank Transfer'],
    handle: 'swiftfiat.p2p@ybl',
  },
];

export function P2pModal({ open, onClose, prices }: P2pModalProps) {
  const { user, profile } = useAuth();
  const { recordDeposit, recordP2pSell, getBalance } = useWallet();

  const [side, setSide] = useState<P2pSide>('buy');
  const [fiat, setFiat] = useState<P2pFiat>('INR');
  const [crypto, setCrypto] = useState<P2pCrypto>('USDT');
  const [method, setMethod] = useState<P2pMethod>('All');

  const [activeOffer, setActiveOffer] = useState<MerchantOffer | null>(null);
  const [fiatAmount, setFiatAmount] = useState('');
  const [selectedPayMethod, setSelectedPayMethod] = useState<'UPI' | 'IMPS' | 'Bank Transfer'>('UPI');
  const [proofRef, setProofRef] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveOffer(null);
      setError(null);
      setSuccessMsg(null);
      setProofRef('');
    }
  }, [open]);

  // Escrow countdown timer inside active order drawer
  useEffect(() => {
    if (!activeOffer || !open) return;
    setSecondsLeft(900);
    const t = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [activeOffer, open]);

  const cryptoUsd = useMemo(() => {
    if (crypto === 'USDT') return 1;
    const sym = `${crypto}USDT`;
    return prices[sym]?.price ?? COIN_BY_SYMBOL[sym]?.price ?? 1;
  }, [crypto, prices]);

  const fiatMeta = FIAT_PER_USD[fiat];
  const fundingBalance = getBalance(crypto, 'funding');

  const offers = useMemo(() => {
    return MERCHANTS.filter((m) => method === 'All' || m.methods.includes(method)).map((m) => {
      const dirMult = side === 'buy' ? 1 + m.spreadPct : 1 - m.spreadPct;
      const unitFiatPrice = cryptoUsd * fiatMeta.rate * dirMult;
      const availableCrypto = m.availableUsd / cryptoUsd;
      return { ...m, unitFiatPrice, availableCrypto };
    });
  }, [method, side, cryptoUsd, fiatMeta.rate]);

  const openOrderDrawer = (offer: (typeof offers)[number]) => {
    setActiveOffer(offer);
    setSelectedPayMethod(offer.methods[0]);
    setFiatAmount(String(offer.minFiat[fiat] * 2));
    setProofRef('');
    setError(null);
    setSuccessMsg(null);
  };

  const activeUnitPrice = activeOffer
    ? cryptoUsd * fiatMeta.rate * (side === 'buy' ? 1 + activeOffer.spreadPct : 1 - activeOffer.spreadPct)
    : 0;
  const fiatNum = parseFloat(fiatAmount) || 0;
  const cryptoQty = activeUnitPrice > 0 ? fiatNum / activeUnitPrice : 0;

  const timerLabel = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(
    secondsLeft % 60,
  ).padStart(2, '0')}`;

  const handleSettle = async () => {
    if (!activeOffer) return;
    setError(null);
    if (profile?.frozen) {
      setError('Account is frozen. Contact support.');
      return;
    }
    const minF = activeOffer.minFiat[fiat];
    const maxF = activeOffer.maxFiat[fiat];
    if (fiatNum < minF || fiatNum > maxF) {
      setError(`Amount must be between ${fiatMeta.symbol}${minF.toLocaleString()} and ${fiatMeta.symbol}${maxF.toLocaleString()}`);
      return;
    }
    if (!proofRef.trim()) {
      setError(side === 'buy' ? 'Enter UTR / payment reference ID' : 'Enter your UPI ID / Bank account for payout');
      return;
    }

    const roundedCrypto = Number(cryptoQty.toFixed(crypto === 'USDT' ? 2 : 6));
    if (side === 'sell' && roundedCrypto > fundingBalance) {
      setError(`Insufficient ${crypto} in Funding Wallet (${fundingBalance.toFixed(4)} available)`);
      return;
    }

    setLoading(true);
    const refSummary = `${activeOffer.merchant} · ${fiat} ${fiatNum.toLocaleString()} · ${proofRef.trim()}`;
    const res =
      side === 'buy'
        ? await recordDeposit(crypto, `P2P:${selectedPayMethod}`, roundedCrypto, refSummary)
        : await recordP2pSell(crypto, `P2P:${selectedPayMethod}`, roundedCrypto, refSummary);
    setLoading(false);

    if (res.ok) {
      setSuccessMsg(
        side === 'buy'
          ? `Escrow released! +${roundedCrypto} ${crypto} credited to your Funding Wallet.`
          : `Sold ${roundedCrypto} ${crypto} to ${activeOffer.merchant}. Payout confirmed.`,
      );
    } else {
      setError(res.error ?? 'P2P settlement failed');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="P2P Express Marketplace"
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
            className="relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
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
                {activeOffer ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOffer(null);
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    aria-label="Back to offers"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line/80 bg-bg-input text-muted transition-colors hover:border-brand/40 hover:text-white"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/10 text-brand">
                    <Users className="h-4 w-4" />
                  </div>
                )}
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    {activeOffer
                      ? `${side === 'buy' ? 'Buy' : 'Sell'} ${crypto} · ${activeOffer.merchant}`
                      : 'P2P Express Marketplace'}
                  </h3>
                  <p className="text-[11px] text-muted">
                    Zero trading fee · Escrow protected verified merchants
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close P2P modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex-1 space-y-4 overflow-y-auto p-5 safe-bottom">
              {!user && (
                <div className="rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs font-medium text-brand">
                  Demo Mode active — Funding Wallet updates locally. Sign in to persist trades to Supabase.
                </div>
              )}

              {activeOffer ? (
                successMsg ? (
                  <div className="space-y-4 py-6 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-bull/30 bg-bull/10 text-bull">
                      <Check className="h-6 w-6" />
                    </div>
                    <div className="font-display text-lg font-bold text-white">P2P Order Completed</div>
                    <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted">{successMsg}</p>
                    <div className="flex justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveOffer(null);
                          setSuccessMsg(null);
                        }}
                        className="rounded-xl border border-line/80 bg-bg-input px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-bg-hover"
                      >
                        Back to Offers
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl bg-gradient-to-r from-brand to-brand-400 px-4 py-2 text-xs font-semibold text-onBrand shadow-glow transition-all hover:brightness-110"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Escrow Timer Bar */}
                    <div className="flex items-center justify-between rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-white">
                        <ShieldCheck className="h-4 w-4 text-bull" /> Escrow Locked for Order
                      </span>
                      <span className="tabular flex items-center gap-1 font-bold text-brand">
                        <Clock className="h-3.5 w-3.5" /> {timerLabel}
                      </span>
                    </div>

                    {/* Amount Input */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-line bg-bg-input p-3.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                        <div className="flex justify-between gap-2 text-[11px] text-muted">
                          <span>{side === 'buy' ? 'I Want to Pay' : 'I Will Receive'} ({fiat})</span>
                          <span className="tabular">
                            Limit {fiatMeta.symbol}
                            {activeOffer.minFiat[fiat].toLocaleString()}–{fiatMeta.symbol}
                            {activeOffer.maxFiat[fiat].toLocaleString()}
                          </span>
                        </div>
                        <input
                          type="number"
                          value={fiatAmount}
                          onChange={(e) => setFiatAmount(e.target.value)}
                          className="tabular mt-1.5 w-full bg-transparent text-lg font-bold text-white focus:outline-none"
                        />
                      </div>
                      <div className="rounded-xl border border-line/80 bg-bg-input/80 p-3.5">
                        <div className="flex justify-between gap-2 text-[11px] text-muted">
                          <span>{side === 'buy' ? 'I Will Receive' : 'I Will Sell'} ({crypto})</span>
                          <span className="tabular">
                            Bal: {fundingBalance.toFixed(crypto === 'USDT' ? 2 : 4)}
                          </span>
                        </div>
                        <div className="tabular mt-1.5 text-lg font-bold text-white">
                          {cryptoQty.toFixed(crypto === 'USDT' ? 2 : 6)} {crypto}
                        </div>
                      </div>
                    </div>

                    {/* Payment Method & Instructions */}
                    <div className="space-y-2.5 rounded-xl border border-line/80 bg-bg-input/70 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">Payment Method</span>
                        <div className="flex flex-wrap gap-1">
                          {activeOffer.methods.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSelectedPayMethod(m)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                                selectedPayMethod === m
                                  ? 'bg-brand text-onBrand shadow-glow'
                                  : 'border border-line/80 bg-bg-card text-muted hover:text-white'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex justify-between border-t border-line/60 pt-2">
                        <span className="text-muted">Rate</span>
                        <span className="tabular font-semibold text-white">
                          {fiatMeta.symbol}
                          {formatPrice(activeUnitPrice)} / {crypto}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted">
                          {side === 'buy' ? 'Merchant Payment Handle' : 'Escrow Settlement'}
                        </span>
                        <span className="tabular text-right font-mono text-[11px] font-medium text-white">
                          {side === 'buy' ? activeOffer.handle : 'Instant Funding Debit'}
                        </span>
                      </div>
                    </div>

                    {/* Payment Proof / Payout Details */}
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {side === 'buy' ? 'Payment Reference / UTR Number' : 'Your UPI ID / Bank Account for Payout'}
                      </label>
                      <input
                        type="text"
                        value={proofRef}
                        onChange={(e) => setProofRef(e.target.value)}
                        placeholder={
                          side === 'buy' ? 'e.g. UTR42901844210' : 'e.g. trader@okicici or AC/IFSC'
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-line bg-bg-input px-3.5 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                      />
                    </div>

                    {error && (
                      <div className="flex items-center gap-2 rounded-xl border border-bear/30 bg-bear/15 px-3.5 py-2.5 text-xs font-medium text-bear">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        {error}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleSettle}
                      disabled={loading}
                      className={`tabular flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-onBrand transition-all active:scale-[0.98] disabled:opacity-50 ${
                        side === 'buy' ? 'bg-bull hover:bg-bullDim' : 'bg-bear hover:bg-bearDim'
                      }`}
                    >
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      {side === 'buy'
                        ? `I Have Paid — Release ${cryptoQty.toFixed(crypto === 'USDT' ? 2 : 4)} ${crypto}`
                        : `Confirm Payout & Release ${cryptoQty.toFixed(crypto === 'USDT' ? 2 : 4)} ${crypto}`}
                    </button>
                  </div>
                )
              ) : (
                <>
                  {/* Filters Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="grid grid-cols-2 rounded-xl border border-line/80 bg-bg-input p-1">
                      <button
                        type="button"
                        onClick={() => setSide('buy')}
                        className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                          side === 'buy' ? 'bg-bull text-onBrand' : 'text-muted hover:text-white'
                        }`}
                      >
                        Buy
                      </button>
                      <button
                        type="button"
                        onClick={() => setSide('sell')}
                        className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                          side === 'sell' ? 'bg-bear text-onBrand' : 'text-muted hover:text-white'
                        }`}
                      >
                        Sell
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {CRYPTOS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCrypto(c)}
                          className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${
                            crypto === c
                              ? 'bg-brand text-onBrand shadow-glow'
                              : 'border border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                          }`}
                        >
                          <CoinIcon base={c} size={16} />
                          {c}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 rounded-xl border border-line/80 bg-bg-input p-1">
                      {(['INR', 'USD'] as P2pFiat[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFiat(f)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                            fiat === f
                              ? 'border border-line/80 bg-bg-card text-white shadow-sm'
                              : 'border border-transparent text-muted hover:text-white'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Payment method pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {METHODS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethod(m)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                          method === m
                            ? 'border-brand/40 bg-brand/15 text-brand'
                            : 'border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {/* Merchant Offers */}
                  <div className="space-y-2.5">
                    {offers.map((offer) => (
                      <div
                        key={offer.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-line/80 bg-bg-input/60 p-3.5 transition-colors hover:border-brand/40 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white">{offer.merchant}</span>
                            <ShieldCheck className="h-3.5 w-3.5 text-bull" />
                            <span className="tabular text-[11px] text-muted">
                              {offer.orders.toLocaleString()} orders · {offer.completionRate}% completion
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                            <span>
                              Avail:{' '}
                              <strong className="tabular text-white">
                                {offer.availableCrypto.toFixed(crypto === 'USDT' ? 0 : 4)} {crypto}
                              </strong>
                            </span>
                            <span>
                              Limit:{' '}
                              <strong className="tabular text-white">
                                {fiatMeta.symbol}
                                {offer.minFiat[fiat].toLocaleString()} – {fiatMeta.symbol}
                                {offer.maxFiat[fiat].toLocaleString()}
                              </strong>
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {offer.methods.map((m) => (
                              <span
                                key={m}
                                className="rounded-lg border border-line/80 bg-bg-card px-2 py-0.5 text-[10px] font-semibold text-brand"
                              >
                                {m}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                          <div className="text-left sm:text-right">
                            <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                              Price
                            </div>
                            <div className="tabular text-base font-bold text-white">
                              {fiatMeta.symbol}
                              {formatPrice(offer.unitFiatPrice)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openOrderDrawer(offer)}
                            className={`rounded-xl px-4 py-2 text-xs font-semibold text-onBrand transition-all active:scale-[0.98] ${
                              side === 'buy'
                                ? 'bg-bull hover:bg-bullDim'
                                : 'bg-bear hover:bg-bearDim'
                            }`}
                          >
                            {side === 'buy' ? `Buy ${crypto}` : `Sell ${crypto}`}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
