import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowLeftRight, Loader2, Check, AlertCircle } from 'lucide-react';
import type { WalletType } from '@/types';
import { useWallet } from '@/context/WalletContext';

interface TransferModalProps {
  open: boolean;
  onClose: () => void;
  defaultAsset?: string;
  defaultFrom?: WalletType;
  defaultTo?: WalletType;
}

const WALLET_LABELS: Record<WalletType, string> = {
  funding: 'Funding Wallet',
  spot: 'Spot Wallet',
  futures: 'Futures Wallet',
};

const ASSETS = ['USDT', 'BTC', 'ETH', 'SOL'];
const WALLET_TYPES: WalletType[] = ['funding', 'spot', 'futures'];

export function TransferModal({
  open,
  onClose,
  defaultAsset = 'USDT',
  defaultFrom = 'funding',
  defaultTo = 'spot',
}: TransferModalProps) {
  const [asset, setAsset] = useState(defaultAsset);
  const [from, setFrom] = useState<WalletType>(defaultFrom);
  const [to, setTo] = useState<WalletType>(defaultTo);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const { transfer, getBalance } = useWallet();

  useEffect(() => {
    if (open) {
      setAsset(defaultAsset);
      setFrom(defaultFrom);
      setTo(defaultTo);
      setAmount('');
      setToast(null);
    }
  }, [open, defaultAsset, defaultFrom, defaultTo]);

  const availBalance = getBalance(asset, from);
  const amt = parseFloat(amount) || 0;

  const handleSwap = () => {
    setFrom(to);
    setTo(from);
  };

  const handleConfirm = async () => {
    if (amt <= 0) {
      setToast({ kind: 'err', msg: 'Enter a valid amount' });
      return;
    }
    if (from === to) {
      setToast({ kind: 'err', msg: 'Cannot transfer to the same wallet' });
      return;
    }
    setLoading(true);
    const res = await transfer(asset, from, to, amt);
    setLoading(false);
    if (res.ok) {
      setToast({ kind: 'ok', msg: `Transferred ${amt} ${asset} to ${WALLET_LABELS[to]}` });
      setAmount('');
      setTimeout(() => {
        setToast(null);
        onClose();
      }, 1500);
    } else {
      setToast({ kind: 'err', msg: res.error ?? 'Transfer failed' });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Internal wallet transfer"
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
            className="relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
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
                  <ArrowLeftRight className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Internal Transfer
                  </h3>
                  <p className="text-[11px] text-muted">Instant zero-fee move between wallets</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close transfer modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-5 safe-bottom">
              {/* Asset */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Asset
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ASSETS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setAsset(a)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        asset === a
                          ? 'bg-brand text-onBrand shadow-glow'
                          : 'border border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              {/* From → To */}
              <div className="relative flex flex-col gap-2">
                <WalletSelectRow label="From" value={from} onChange={setFrom} balance={availBalance} />
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleSwap}
                    aria-label="Swap source and destination wallets"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-line/80 bg-bg-elevate text-brand shadow-sm transition-transform hover:rotate-180 hover:border-brand/50"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>
                </div>
                <WalletSelectRow
                  label="To"
                  value={to}
                  onChange={setTo}
                  balance={getBalance(asset, to)}
                />
              </div>

              {/* Amount */}
              <div className="rounded-xl border border-line bg-bg-input px-3.5 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Amount ({asset})</span>
                  <button
                    type="button"
                    onClick={() => setAmount(String(availBalance))}
                    className="tabular text-[11px] font-semibold text-brand hover:underline"
                  >
                    Max {availBalance.toFixed(4)}
                  </button>
                </div>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="tabular mt-1 w-full bg-transparent text-base font-semibold text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand to-brand-400 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}
                Transfer
              </button>
            </div>

            {toast && (
              <div
                className={`absolute inset-x-5 bottom-5 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md ${
                  toast.kind === 'ok'
                    ? 'border-bull/30 bg-bull/15 text-bull'
                    : 'border-bear/30 bg-bear/15 text-bear'
                }`}
              >
                {toast.kind === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {toast.msg}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function WalletSelectRow({
  label,
  value,
  onChange,
  balance,
}: {
  label: string;
  value: WalletType;
  onChange: (w: WalletType) => void;
  balance: number;
}) {
  return (
    <div className="rounded-xl border border-line/80 bg-bg-input/80 px-3.5 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</span>
        <span className="tabular text-[11px] font-medium text-muted">Bal {balance.toFixed(2)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {WALLET_TYPES.map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => onChange(w)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
              value === w
                ? 'border-brand/50 bg-brand/15 text-brand'
                : 'border-transparent text-muted hover:bg-bg-hover hover:text-white'
            }`}
          >
            {WALLET_LABELS[w]}
          </button>
        ))}
      </div>
    </div>
  );
}
