import { AnimatePresence, motion } from 'framer-motion';
import { X, Percent, ShieldCheck, PauseCircle } from 'lucide-react';
import { useWallet } from '@/context/WalletContext';

interface FeeScheduleModalProps {
  open: boolean;
  onClose: () => void;
}

export function FeeScheduleModal({ open, onClose }: FeeScheduleModalProps) {
  const { settings } = useWallet();

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
            className="relative w-full max-w-md rounded-2xl border border-line bg-bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h3 className="flex items-center gap-2 text-base font-semibold text-white">
                <Percent className="h-4 w-4 text-brand" /> Trading &amp; Withdrawal Fees
              </h3>
              <button onClick={onClose} className="text-muted transition-colors hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-sm">
              <div className="rounded-xl border border-line bg-bg-input/60 p-3.5">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  Spot Markets
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Maker Fee</span>
                  <span className="tabular font-semibold text-white">
                    {(settings.spotMakerFee * 100).toFixed(3)}%
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Taker Fee</span>
                  <span className="tabular font-semibold text-white">
                    {(settings.spotTakerFee * 100).toFixed(3)}%
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-bg-input/60 p-3.5">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  Perpetual Futures
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Maker Fee</span>
                  <span className="tabular font-semibold text-white">
                    {(settings.futuresMakerFee * 100).toFixed(3)}%
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-muted">Taker Fee</span>
                  <span className="tabular font-semibold text-white">
                    {(settings.futuresTakerFee * 100).toFixed(3)}%
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-bg-input/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-muted">USDT Withdrawal Fee</span>
                  <span className="tabular font-semibold text-white">
                    {settings.withdrawalFeeUsdt.toFixed(2)} USDT
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs">
                  <span className="text-muted">Internal Wallet Transfers</span>
                  <span className="font-semibold text-bull">Free (0.00%)</span>
                </div>
              </div>

              {settings.pausedPairs.length > 0 && (
                <div className="rounded-xl border border-bear/30 bg-bear/10 p-3 text-xs text-bear">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <PauseCircle className="h-3.5 w-3.5" /> Paused Pairs
                  </div>
                  <div className="mt-1 text-muted">{settings.pausedPairs.join(', ')}</div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1 text-xs text-muted">
                <ShieldCheck className="h-4 w-4 shrink-0 text-bull" />
                <span>Rates sync live from Coinance platform configuration.</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
