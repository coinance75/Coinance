import { AnimatePresence, motion } from 'framer-motion';
import { X, Layers, Box } from 'lucide-react';
import type { MarginMode } from '@/types';

interface MarginModeModalProps {
  open: boolean;
  current: MarginMode;
  onClose: () => void;
  onSelect: (m: MarginMode) => void;
}

export function MarginModeModal({ open, current, onClose, onSelect }: MarginModeModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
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
              <h3 className="font-display text-base font-bold tracking-tight text-white">Margin Mode</h3>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-line/70 bg-bg-elevate/80 p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 p-5">
              <ModeCard
                active={current === 'cross'}
                icon={<Layers className="h-5 w-5" />}
                title="Cross Margin"
                desc="Shares entire account balance as collateral. Lower liquidation risk, but one position's loss can affect all."
                onClick={() => {
                  onSelect('cross');
                  onClose();
                }}
              />
              <ModeCard
                active={current === 'isolated'}
                icon={<Box className="h-5 w-5" />}
                title="Isolated Margin"
                desc="Position is limited to its own margin. Maximum loss is capped at the margin assigned — protects the rest of your balance."
                onClick={() => {
                  onSelect('isolated');
                  onClose();
                }}
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function ModeCard({
  active,
  icon,
  title,
  desc,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
        active
          ? 'border-brand/70 bg-brand/10 shadow-sm'
          : 'border-line/80 bg-bg-elevate/70 hover:border-brand/40 hover:bg-bg-hover'
      }`}
    >
      <div
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          active
            ? 'bg-gradient-to-br from-brand to-brand-400 text-onBrand shadow-sm'
            : 'border border-line/70 bg-bg-card/80 text-muted'
        }`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <div className="font-display text-sm font-semibold text-white">{title}</div>
        <div className="mt-1 text-xs leading-relaxed text-muted">{desc}</div>
      </div>
    </button>
  );
}
