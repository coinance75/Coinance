import { Percent, ShieldCheck, PauseCircle } from 'lucide-react';
import { useWallet } from '@/context/WalletContext';
import { BottomSheet } from '@/motion/MotionPrimitives';

interface FeeScheduleModalProps {
  open: boolean;
  onClose: () => void;
}

export function FeeScheduleModal({ open, onClose }: FeeScheduleModalProps) {
  const { settings } = useWallet();

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      title={
        <span className="flex items-center gap-2">
          <Percent className="h-4 w-4 text-brand" />
          <span>Trading &amp; Withdrawal Fees</span>
        </span>
      }
      subtitle="Live platform fee schedule"
    >
      <div className="space-y-3 text-sm">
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
    </BottomSheet>
  );
}
