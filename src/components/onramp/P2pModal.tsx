import { memo, useEffect, useMemo, useState } from 'react';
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
import { formatPrice, quotePrefix } from '@/utils/format';
import { useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

interface P2pModalProps {
  open: boolean;
  onClose: () => void;
  prices?: Record<string, TickerPrice>;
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
  avgReleaseMin: number;
  spreadPct: number;
  availableUsd: number;
  minFiat: Record<P2pFiat, number>;
  maxFiat: Record<P2pFiat, number>;
  methods: Array<'UPI' | 'IMPS' | 'Bank Transfer'>;
  handle: string;
}

const FIAT_RATE: Record<P2pFiat, number> = {
  INR: 84.1,
  USD: 1.0,
};

const CRYPTOS: P2pCrypto[] = ['USDT', 'BTC', 'ETH'];
const FIATS: P2pFiat[] = ['INR', 'USD'];
const METHODS: P2pMethod[] = ['All', 'UPI', 'IMPS', 'Bank Transfer'];

const METHOD_ACCENT: Record<'UPI' | 'IMPS' | 'Bank Transfer', string> = {
  UPI: 'border-l-brand',
  IMPS: 'border-l-cyan',
  'Bank Transfer': 'border-l-bull',
};

const MERCHANTS: MerchantOffer[] = [
  {
    id: 'm1',
    merchant: 'KoinDesk_Pro',
    completionRate: 99.6,
    orders: 2480,
    avgReleaseMin: 3,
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
    avgReleaseMin: 5,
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
    avgReleaseMin: 4,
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
    avgReleaseMin: 2,
    spreadPct: 0.003,
    availableUsd: 18500,
    minFiat: { INR: 500, USD: 25 },
    maxFiat: { INR: 150000, USD: 3000 },
    methods: ['UPI', 'IMPS', 'Bank Transfer'],
    handle: 'swiftfiat.p2p@ybl',
  },
];

export const P2pModal = memo(function P2pModal({ open, onClose, prices }: P2pModalProps) {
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

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeOffer && !successMsg) {
          setActiveOffer(null);
          setError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeOffer, successMsg, onClose]);

  useEffect(() => {
    if (!activeOffer || !open) return;
    setSecondsLeft(900);
    const t = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [activeOffer, open]);

  const quoteSymbol = open && crypto !== 'USDT' ? `${crypto}USDT` : '';
  const liveTicker = useSymbolPrice(quoteSymbol);

  const cryptoUsd = useMemo(() => {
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

  const fiatSymbol = quotePrefix(fiat);
  const fiatRate = FIAT_RATE[fiat];
  const fundingBalance = getBalance(crypto, 'funding');

  const offers = useMemo(() => {
    return MERCHANTS.filter((m) => method === 'All' || m.methods.includes(method))
      .map((m) => {
        const dirMult = side === 'buy' ? 1 + m.spreadPct : 1 - m.spreadPct;
        const unitFiatPrice = cryptoUsd * fiatRate * dirMult;
        const availableCrypto = m.availableUsd / cryptoUsd;
        return { ...m, unitFiatPrice, availableCrypto };
      })
      .sort((a, b) =>
        side === 'buy' ? a.unitFiatPrice - b.unitFiatPrice : b.unitFiatPrice - a.unitFiatPrice,
      );
  }, [method, side, cryptoUsd, fiatRate]);

  if (!open) return null;

  const openOrderDrawer = (offer: (typeof offers)[number]) => {
    setActiveOffer(offer);
    setSelectedPayMethod(offer.methods[0]);
    setFiatAmount(String(offer.minFiat[fiat] * 2));
    setProofRef('');
    setError(null);
    setSuccessMsg(null);
  };

  const activeUnitPrice = activeOffer
    ? cryptoUsd * fiatRate * (side === 'buy' ? 1 + activeOffer.spreadPct : 1 - activeOffer.spreadPct)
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
      setError(
        `Amount must be between ${fiatSymbol}${minF.toLocaleString()} and ${fiatSymbol}${maxF.toLocaleString()}`,
      );
      return;
    }
    if (!proofRef.trim()) {
      setError(
        side === 'buy'
          ? 'Enter UTR / payment reference ID'
          : 'Enter your UPI ID / Bank account for payout',
      );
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
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
      role="dialog"
      aria-modal="true"
      aria-label="P2P Express Marketplace"
    >
      <div className="modal-fade-in absolute inset-0 bg-black/70" onClick={onClose} />

      <div className="modal-panel-in okx-panel-elevated relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:max-h-[90vh] sm:rounded-2xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
        />

        {/* Mobile sheet handle */}
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            {activeOffer ? (
              <button
                type="button"
                onClick={() => {
                  setActiveOffer(null);
                  setError(null);
                  setSuccessMsg(null);
                }}
                aria-label="Back to offers"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-input text-muted transition-colors hover:border-brand/50 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand">
                <Users className="h-4 w-4" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold tracking-tight text-white sm:text-base">
                  {activeOffer
                    ? `${side === 'buy' ? 'Buy' : 'Sell'} ${crypto} · ${activeOffer.merchant}`
                    : 'P2P Express'}
                </h3>
                {!activeOffer && (
                  <span className="rounded border border-bull/30 bg-bull/10 px-1.5 py-0.5 text-[10px] font-bold text-bull">
                    0 Fee
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted">
                Verified merchants · Escrow protected · Funding Bal:{' '}
                <span className="tabular font-semibold text-white">
                  {fundingBalance.toFixed(crypto === 'USDT' ? 2 : 4)} {crypto}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close P2P modal"
            className="rounded-lg border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="thin-scroll ios-scroll flex-1 space-y-3 overflow-y-auto p-4 safe-bottom sm:p-5">
          {!user && (
            <div className="rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-[11px] font-medium text-brand">
              Demo Mode active — Funding Wallet updates locally. Sign in to persist trades to Supabase.
            </div>
          )}

          {activeOffer ? (
            successMsg ? (
              <div className="modal-panel-in space-y-4 py-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-bull/30 bg-bull/10 text-bull">
                  <Check className="h-6 w-6" />
                </div>
                <div className="font-display text-base font-bold text-white">
                  P2P Order Completed
                </div>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted">{successMsg}</p>
                <div className="flex justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOffer(null);
                      setSuccessMsg(null);
                    }}
                    className="rounded-xl border border-line bg-bg-input px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-bg-hover"
                  >
                    Back to Offers
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-onBrand transition-opacity hover:opacity-90"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="modal-panel-in space-y-3.5">
                <div className="flex items-center justify-between rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-bull" /> Escrow Locked
                  </span>
                  <span className="tabular flex items-center gap-1 font-bold text-brand">
                    <Clock className="h-3.5 w-3.5" /> {timerLabel}
                  </span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-bg-input p-3 focus-within:border-brand">
                    <div className="flex justify-between gap-2 text-[11px] text-muted">
                      <span>{side === 'buy' ? 'I Pay' : 'I Receive'} ({fiat})</span>
                      <span className="tabular">
                        {fiatSymbol}
                        {activeOffer.minFiat[fiat].toLocaleString()}–{fiatSymbol}
                        {activeOffer.maxFiat[fiat].toLocaleString()}
                      </span>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={fiatAmount}
                      onChange={(e) => setFiatAmount(e.target.value)}
                      className="tabular mt-1 w-full bg-transparent text-lg font-bold text-white focus:outline-none"
                    />
                  </div>
                  <div className="rounded-xl border border-line bg-bg-elevate p-3">
                    <div className="flex justify-between gap-2 text-[11px] text-muted">
                      <span>{side === 'buy' ? 'I Receive' : 'I Sell'} ({crypto})</span>
                      <span className="tabular">
                        Bal: {fundingBalance.toFixed(crypto === 'USDT' ? 2 : 4)}
                      </span>
                    </div>
                    <div className="tabular mt-1 text-lg font-bold text-white">
                      {cryptoQty.toFixed(crypto === 'USDT' ? 2 : 6)} {crypto}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">Payment Method</span>
                    <div className="flex flex-wrap gap-1">
                      {activeOffer.methods.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSelectedPayMethod(m)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            selectedPayMethod === m
                              ? 'bg-brand text-onBrand'
                              : 'border border-line bg-bg-card text-muted hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-between border-t border-line/70 pt-2">
                    <span className="text-muted">Unit Price</span>
                    <span className="tabular font-bold text-white">
                      {fiatSymbol}
                      {formatPrice(activeUnitPrice, fiat)} / {crypto}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted">
                      {side === 'buy' ? 'Merchant Payment Handle' : 'Escrow Settlement'}
                    </span>
                    <span className="tabular text-right font-mono text-[11px] font-semibold text-white">
                      {side === 'buy' ? activeOffer.handle : 'Instant Funding Debit'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {side === 'buy'
                      ? 'Payment Reference / UTR Number'
                      : 'Your UPI ID / Bank Account for Payout'}
                  </label>
                  <input
                    type="text"
                    value={proofRef}
                    onChange={(e) => setProofRef(e.target.value)}
                    placeholder={
                      side === 'buy' ? 'e.g. UTR42901844210' : 'e.g. trader@okicici or AC/IFSC'
                    }
                    className="mt-1 h-10 w-full rounded-xl border border-line bg-bg-input px-3.5 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="flex items-center gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2 text-xs font-medium text-bear">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSettle}
                  disabled={loading}
                  className={`tabular flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50 ${
                    side === 'buy' ? 'bg-bull' : 'bg-bear'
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
              {/* Dense OKX P2P Express Filter Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-elevate p-2">
                {/* Buy / Sell Segmented Toggle */}
                <div className="grid grid-cols-2 rounded-lg border border-line bg-bg-input p-0.5">
                  <button
                    type="button"
                    onClick={() => setSide('buy')}
                    className={`rounded-md px-3.5 py-1 text-xs font-bold transition-colors ${
                      side === 'buy' ? 'bg-bull text-onBrand' : 'text-muted hover:text-white'
                    }`}
                  >
                    Buy
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide('sell')}
                    className={`rounded-md px-3.5 py-1 text-xs font-bold transition-colors ${
                      side === 'sell' ? 'bg-bear text-onBrand' : 'text-muted hover:text-white'
                    }`}
                  >
                    Sell
                  </button>
                </div>

                {/* Asset Pills */}
                <div className="flex items-center gap-1">
                  {CRYPTOS.map((c) => {
                    const active = crypto === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCrypto(c)}
                        className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                          active
                            ? 'border-brand bg-brand text-onBrand'
                            : 'border-line bg-bg-card text-muted hover:border-brand/45 hover:text-white'
                        }`}
                      >
                        <CoinIcon base={c} size={14} />
                        {c}
                      </button>
                    );
                  })}
                </div>

                {/* Fiat Selector */}
                <div className="flex items-center gap-0.5 rounded-lg border border-line bg-bg-input p-0.5">
                  {FIATS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFiat(f)}
                      className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                        fiat === f
                          ? 'border border-line bg-bg-card text-white'
                          : 'border border-transparent text-muted hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Method Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      method === m
                        ? 'border-brand/50 bg-brand/15 text-brand'
                        : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {/* Dense High-Contrast Merchant Rows */}
              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-bg-card">
                {offers.map((offer, idx) => (
                  <div
                    key={offer.id}
                    className="flex flex-col justify-between gap-2.5 p-3 transition-colors hover:bg-bg-hover/65 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/15 text-[11px] font-bold text-brand">
                          {offer.merchant.charAt(0)}
                        </span>
                        <span className="text-xs font-bold text-white sm:text-sm">
                          {offer.merchant}
                        </span>
                        <ShieldCheck className="h-3.5 w-3.5 text-bull" />
                        {idx === 0 && (
                          <span className="rounded bg-bull/15 px-1.5 py-0.5 text-[10px] font-bold text-bull">
                            Best Price
                          </span>
                        )}
                        <span className="tabular text-[11px] text-muted">
                          {offer.orders.toLocaleString()} orders · {offer.completionRate}% · ~
                          {offer.avgReleaseMin}m
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 pl-8 text-[11px] text-muted">
                        <span>
                          Avail{' '}
                          <strong className="tabular text-white">
                            {offer.availableCrypto.toFixed(crypto === 'USDT' ? 0 : 4)} {crypto}
                          </strong>
                        </span>
                        <span>
                          Limits{' '}
                          <strong className="tabular text-white">
                            {fiatSymbol}
                            {offer.minFiat[fiat].toLocaleString()}–{fiatSymbol}
                            {offer.maxFiat[fiat].toLocaleString()}
                          </strong>
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap gap-1.5 pl-8">
                        {offer.methods.map((m) => (
                          <span
                            key={m}
                            className={`rounded border border-line border-l-2 ${METHOD_ACCENT[m]} bg-bg-elevate px-2 py-0.5 text-[10px] font-semibold text-white`}
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pl-8 sm:flex-col sm:items-end sm:pl-0">
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                          Price ({fiat})
                        </div>
                        <div className="tabular text-base font-bold text-white">
                          {fiatSymbol}
                          {formatPrice(offer.unitFiatPrice, fiat)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openOrderDrawer(offer)}
                        className={`rounded-xl px-4 py-1.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90 active:scale-[0.98] ${
                          side === 'buy' ? 'bg-bull' : 'bg-bear'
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
      </div>
    </div>
  );
});
