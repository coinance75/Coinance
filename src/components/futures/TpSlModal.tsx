import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, TrendingUp, TrendingDown } from 'lucide-react';
import type { FuturesPosition } from '@/types';

interface TpSlModalProps {
  position: FuturesPosition | null;
  markPrice: number;
  onClose: () => void;
  onSave: (tp: number, sl: number) => void;
}

export function TpSlModal({ position, markPrice, onClose, onSave }: TpSlModalProps) {
  const defaults = useMemo(() => {
    if (!position) return { tp: '', sl: '' };
    const dir = position.side === 'long' ? 1 : -1;
    const tp = position.entryPrice * (1 + dir * 0.05);
    const sl = position.entryPrice * (1 - dir * 0.03);
    return { tp: tp.toFixed(4), sl: sl.toFixed(4) };
  }, [position]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const tp = parseFloat(String(fd.get('tp'))) || 0;
    const sl = parseFloat(String(fd.get('sl'))) || 0;
    onSave(tp, sl);
    onClose();
  };

  const dir = position?.side === 'long' ? 1 : -1;

  return (
    <AnimatePresence>
      {position && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.form
            key={position.id}
            onSubmit={handleSubmit}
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
                {position.side === 'long' ? (
                  <TrendingUp className="h-5 w-5 text-bull" />
                ) : (
                  <TrendingDown className="h-5 w-5 text-bear" />
                )}
                <h3 className="font-display text-base font-bold tracking-tight text-white">
                  TP / SL · {position.base}
                  <span className="tabular ml-1.5 font-sans text-xs font-medium text-muted">
                    {position.side === 'long' ? 'Long' : 'Short'} {position.leverage}x
                  </span>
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
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border border-line/70 bg-bg-elevate/70 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-muted">Entry Price</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    ${position.entryPrice.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-xl border border-line/70 bg-bg-elevate/70 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-muted">Mark Price</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    ${markPrice.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-line/80 bg-bg-input/90 px-3 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Take Profit</span>
                  <span className="text-[11px] font-semibold text-bull">
                    {dir > 0 ? 'Above' : 'Below'} entry
                  </span>
                </div>
                <input
                  name="tp"
                  type="number"
                  step="any"
                  defaultValue={position.tp > 0 ? position.tp.toFixed(4) : defaults.tp}
                  placeholder={defaults.tp}
                  className="tabular mt-1 w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-line/80 bg-bg-input/90 px-3 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Stop Loss</span>
                  <span className="text-[11px] font-semibold text-bear">
                    {dir > 0 ? 'Below' : 'Above'} entry
                  </span>
                </div>
                <input
                  name="sl"
                  type="number"
                  step="any"
                  defaultValue={position.sl > 0 ? position.sl.toFixed(4) : defaults.sl}
                  placeholder={defaults.sl}
                  className="tabular mt-1 w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-brand to-brand-400 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98]"
              >
                Confirm TP / SL
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
