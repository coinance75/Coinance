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
            className="absolute inset-0 bg-black/70"
            onClick={onClose}
          />
          <motion.form
            key={position.id}
            onSubmit={handleSubmit}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16 }}
            className="relative w-full max-w-md overflow-hidden rounded-xl border border-line bg-bg-card shadow-2xl dark:border-[#22252C] dark:bg-[#121316]"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5 dark:border-[#22252C]">
              <div className="flex items-center gap-2">
                {position.side === 'long' ? (
                  <TrendingUp className="h-4 w-4 text-bull" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-bear" />
                )}
                <h3 className="font-display text-sm font-bold tracking-tight text-white">
                  TP / SL · {position.base}
                  <span className="tabular ml-1.5 font-sans text-xs font-medium text-muted">
                    {position.side === 'long' ? 'Long' : 'Short'} {position.leverage}x
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3.5 p-5">
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="rounded-lg border border-line bg-bg-elevate px-3 py-2 dark:border-[#22252C] dark:bg-[#0A0B0D]">
                  <div className="text-[11px] font-medium text-muted">Entry Price</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    ${position.entryPrice.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-bg-elevate px-3 py-2 dark:border-[#22252C] dark:bg-[#0A0B0D]">
                  <div className="text-[11px] font-medium text-muted">Mark Price</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    ${markPrice.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-line bg-bg-input px-3 py-2 transition-colors focus-within:border-bull dark:border-[#22252C] dark:bg-[#1E2026]">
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
                  className="tabular mt-1 w-full bg-transparent text-sm font-semibold text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-line bg-bg-input px-3 py-2 transition-colors focus-within:border-bear dark:border-[#22252C] dark:bg-[#1E2026]">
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
                  className="tabular mt-1 w-full bg-transparent text-sm font-semibold text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="rounded-lg bg-brand py-2.5 text-sm font-bold text-onBrand transition-colors hover:bg-brand-400 active:scale-[0.98]"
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
