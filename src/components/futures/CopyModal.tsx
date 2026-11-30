import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, TrendingUp, Users, Trophy, Shield } from 'lucide-react';
import type { CopyTrader } from '@/types';

interface CopyModalProps {
  trader: CopyTrader | null;
  available: number;
  onClose: () => void;
  onConfirm: (amount: number, stopLossPct: number) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function CopyModal({ trader, available, onClose, onConfirm }: CopyModalProps) {
  const [amount, setAmount] = useState<string>('');
  const [stopLossPct, setStopLossPct] = useState<string>('20');
  const [error, setError] = useState<string | null>(null);

  const amt = parseFloat(amount) || 0;
  const sl = parseFloat(stopLossPct) || 0;

  const canSubmit = useMemo(() => amt > 0 && amt <= available && sl > 0 && sl <= 100, [amt, available, sl]);

  const handleSubmit = async () => {
    const res = await onConfirm(amt, sl);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error ?? 'Failed to start copy');
    }
  };

  return (
    <AnimatePresence>
      {trader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            key={trader.id}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
            />
            <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-brand" />
                <h3 className="font-display text-base font-bold tracking-tight text-white">
                  Copy {trader.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-line/70 bg-bg-elevate/80 p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-4 p-5">
              {/* Trader summary */}
              <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-bg-elevate/70 p-3">
                <MasterAvatar seed={trader.avatarSeed} name={trader.name} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold text-white">{trader.name}</div>
                  <div className="truncate text-xs text-muted">{trader.strategy}</div>
                </div>
                <div className="text-right">
                  <div className="tabular text-sm font-bold text-bull">
                    +{trader.roi30d.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-muted">30D ROI</div>
                </div>
              </div>

              {/* Copy amount */}
              <div className="rounded-xl border border-line/80 bg-bg-input/90 px-3 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Copy Amount (USDT)</span>
                  <span className="tabular text-[11px] font-medium text-muted">
                    Avail {available.toFixed(2)}
                  </span>
                </div>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError(null);
                  }}
                  placeholder="0.00"
                  className="tabular mt-1 w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              {/* Stop loss */}
              <div className="rounded-xl border border-line/80 bg-bg-input/90 px-3 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Stop-Loss Ratio (%)</span>
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-bear">
                    <Shield className="h-3 w-3" /> Auto-stop
                  </span>
                </div>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(e.target.value)}
                  className="tabular mt-1 w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              {/* Risk note */}
              <div className="flex items-start gap-2 rounded-xl border border-brand/25 bg-brand/10 px-3 py-2.5 text-[11px] text-brand">
                <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Your position will mirror {trader.name}&apos;s trades. If losses reach{' '}
                  <span className="tabular font-semibold">{stopLossPct || 0}%</span> of your copy
                  amount, copying stops automatically.
                </span>
              </div>

              {error && (
                <div className="rounded-xl border border-bear/30 bg-bear/15 px-3 py-2 text-xs font-medium text-bear">
                  {error}
                </div>
              )}

              <div className="tabular flex items-center gap-1.5 text-[11px] text-muted">
                <Users className="h-3.5 w-3.5 text-brand" />
                {trader.copiers.toLocaleString()} traders copying · {trader.winRate.toFixed(1)}% win rate
              </div>

              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleSubmit}
                className="rounded-xl bg-gradient-to-r from-brand to-brand-400 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Start Copying
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Deterministic avatar from seed — gradient circle with initials. */
export function MasterAvatar({
  seed,
  name,
  size = 40,
}: {
  seed: number;
  name: string;
  size?: number;
}) {
  const hue1 = (seed * 47) % 360;
  const hue2 = (seed * 83 + 120) % 360;
  const initials = name
    .split(/(?=[A-Z])/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <div
      data-force-white="true"
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `linear-gradient(135deg, hsl(${hue1}, 60%, 45%), hsl(${hue2}, 60%, 35%))`,
      }}
    >
      {initials}
    </div>
  );
}
