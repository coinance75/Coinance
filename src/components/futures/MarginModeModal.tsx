import { memo, useEffect } from 'react';
import { X, Layers, Box, Check } from 'lucide-react';
import type { MarginMode } from '@/types';

interface MarginModeModalProps {
  open: boolean;
  current: MarginMode;
  onClose: () => void;
  onSelect: (m: MarginMode) => void;
}

export const MarginModeModal = memo(function MarginModeModal({
  open,
  current,
  onClose,
  onSelect,
}: MarginModeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Margin Mode"
    >
      <div
        className="modal-fade-in absolute inset-0 bg-black/65"
        onClick={onClose}
      />
      <div className="modal-panel-in relative w-full max-w-md overflow-hidden rounded-xl border border-line bg-bg-card shadow-2xl dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5 dark:border-[#22252C]">
          <div>
            <h3 className="font-display text-sm font-bold tracking-tight text-white">
              Margin Mode
            </h3>
            <p className="text-[11px] text-muted">
              Select collateral isolation for new perpetual orders
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close margin mode modal"
            className="rounded border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-2.5 p-4">
          <ModeCard
            active={current === 'cross'}
            icon={<Layers className="h-4 w-4" />}
            title="Cross Margin"
            badge="Shared Collateral"
            desc="Shares your available Futures USDT balance across positions to lower liquidation probability. Losses can draw from shared margin."
            onClick={() => {
              onSelect('cross');
              onClose();
            }}
          />
          <ModeCard
            active={current === 'isolated'}
            icon={<Box className="h-4 w-4" />}
            title="Isolated Margin"
            badge="Capped Risk"
            desc="Assigns a fixed margin amount to each position. You can add or reduce margin anytime, capping max loss to assigned margin."
            onClick={() => {
              onSelect('isolated');
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
});

function ModeCard({
  active,
  icon,
  title,
  badge,
  desc,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  title: string;
  badge: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
        active
          ? 'border-brand bg-brand/10 dark:border-white/60 dark:bg-[#1E2026]'
          : 'border-line bg-bg-elevate hover:border-brand/45 hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#0A0B0D] dark:hover:bg-[#1E2026]'
      }`}
    >
      <div
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded ${
          active
            ? 'bg-brand text-onBrand'
            : 'border border-line bg-bg-card text-muted dark:border-[#22252C] dark:bg-[#121316]'
        }`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-bold text-white">{title}</span>
            <span className="rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#121316]">
              {badge}
            </span>
          </div>
          {active && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-onBrand">
              <Check className="h-3 w-3" />
            </span>
          )}
        </div>
        <div className="mt-1 text-xs leading-relaxed text-muted">{desc}</div>
      </div>
    </button>
  );
}
