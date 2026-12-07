import { memo, useEffect } from 'react';
import { Users, X } from 'lucide-react';
import type { TickerPrice } from '@/types';
import { P2pWorkspace } from '@/components/onramp/P2pWorkspace';

interface P2pModalProps {
  open: boolean;
  onClose: () => void;
  prices?: Record<string, TickerPrice>;
}

export const P2pModal = memo(function P2pModal({ open, onClose, prices }: P2pModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
      role="dialog"
      aria-modal="true"
      aria-label="P2P INR Escrow Marketplace"
    >
      <div className="modal-fade-in absolute inset-0 bg-black/70" onClick={onClose} />

      <div className="modal-panel-in okx-panel-elevated relative flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl sm:max-h-[92vh] sm:rounded-2xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
        />

        {/* Mobile sheet handle */}
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>

        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold tracking-tight text-white sm:text-base">
                  P2P INR Trading &amp; Escrow
                </h3>
                <span className="rounded border border-bull/30 bg-bull/10 px-1.5 py-0.5 text-[10px] font-bold text-bull">
                  0 Fee
                </span>
              </div>
              <p className="text-[11px] text-muted">
                UPI · IMPS · Bank Transfer · 15:00 Escrow Protection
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

        <div className="thin-scroll ios-scroll flex-1 overflow-y-auto p-4 safe-bottom sm:p-5">
          <P2pWorkspace embedded={false} onClose={onClose} prices={prices} />
        </div>
      </div>
    </div>
  );
});
