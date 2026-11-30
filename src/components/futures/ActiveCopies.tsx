import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Users, X, TrendingUp, TrendingDown } from 'lucide-react';
import { useFutures } from '@/context/FuturesContext';
import { MASTER_BY_ID } from '@/data/masters';
import { MasterAvatar } from '@/components/futures/CopyModal';
import { formatPct } from '@/utils/format';

export function ActiveCopies() {
  const { copies, removeCopy } = useFutures();
  const [simTick, setSimTick] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setSimTick((t) => t + 1), 2000);
    return () => clearInterval(interval);
  }, []);

  // Simulated live PnL for active copies — derived deterministically per render.
  const rows = useMemo(() => {
    void simTick;
    return copies.map((c) => {
      const trader = MASTER_BY_ID[c.traderId];
      const seed = trader?.avatarSeed ?? 1;
      const phase = (Date.now() / 5000 + seed) % (Math.PI * 2);
      const livePnlPct = Math.sin(phase) * 8 + (seed % 5) - 2;
      const livePnl = (c.amount * livePnlPct) / 100;
      const hitStopLoss = livePnlPct <= -c.stopLossPct;
      return { copy: c, trader, livePnl, livePnlPct, hitStopLoss };
    });
  }, [copies, simTick]);

  if (copies.length === 0) {
    return (
      <div className="relative flex flex-col items-center justify-center gap-2.5 overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 py-14 text-muted shadow-card backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
        />
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10 text-brand">
          <Users className="h-5 w-5" />
        </div>
        <div className="font-display text-sm font-semibold text-white">No active copies</div>
        <div className="text-xs text-muted">Start copying a master trader to see them here.</div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 shadow-card backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent"
      />
      <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
        <h3 className="font-display flex items-center gap-2 text-sm font-bold tracking-tight text-white">
          <Users className="h-4 w-4 text-brand" /> Active Copies
        </h3>
        <span className="tabular rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
          {copies.length} copying
        </span>
      </div>

      <div className="flex flex-col">
        <AnimatePresence initial={false}>
          {rows.map(({ copy, trader, livePnl, livePnlPct, hitStopLoss }) => {
            const positive = livePnl >= 0;
            return (
              <motion.div
                key={copy.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3 border-b border-line/40 p-4 transition-colors last:border-b-0 hover:bg-bg-hover/60"
              >
                <MasterAvatar seed={trader?.avatarSeed ?? 1} name={copy.traderName} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold text-white">{copy.traderName}</div>
                  <div className="truncate text-[11px] text-muted">
                    {trader?.strategy ?? 'Copy trading'}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[11px]">
                    <span className="text-muted">
                      Amount <span className="tabular font-semibold text-white">{copy.amount.toFixed(2)} USDT</span>
                    </span>
                    <span className="text-muted">
                      SL <span className="tabular font-semibold text-bear">{copy.stopLossPct}%</span>
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={`tabular flex items-center justify-end gap-1 text-sm font-bold ${
                      positive ? 'text-bull' : 'text-bear'
                    }`}
                  >
                    {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    {positive ? '+' : ''}{livePnl.toFixed(2)}
                  </div>
                  <div className={`tabular text-[11px] font-medium ${positive ? 'text-bull/75' : 'text-bear/75'}`}>
                    {formatPct(livePnlPct)}
                  </div>
                  {hitStopLoss && (
                    <div className="mt-1 rounded-md border border-bear/30 bg-bear/15 px-1.5 py-0.5 text-[9px] font-bold text-bear">
                      STOP-LOSS HIT
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeCopy(copy.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-line/80 bg-bg-elevate/80 text-muted transition-colors hover:border-bear/50 hover:bg-bear/10 hover:text-bear"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
