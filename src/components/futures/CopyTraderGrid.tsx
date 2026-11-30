import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Users, TrendingUp, Trophy, ChevronDown, ChevronUp } from 'lucide-react';
import type { CopyTrader } from '@/types';
import { MASTER_TRADERS } from '@/data/masters';
import { formatCompact } from '@/utils/format';
import { MasterAvatar } from '@/components/futures/CopyModal';

interface CopyTraderGridProps {
  available: number;
  activeTraderIds: string[];
  onCopy: (trader: CopyTrader) => void;
}

type SortField = 'roi30d' | 'pnl30d' | 'winRate' | 'copiers';
type SortDir = 'asc' | 'desc';

export function CopyTraderGrid({ available, activeTraderIds, onCopy }: CopyTraderGridProps) {
  const [sortField, setSortField] = useState<SortField>('roi30d');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...MASTER_TRADERS].sort((a, b) => (a[sortField] - b[sortField]) * dir);
  }, [sortField, sortDir]);

  const toggleSort = (f: SortField) => {
    if (sortField === f) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(f);
      setSortDir('desc');
    }
  };

  const SortBtn = ({ label, field }: { label: string; field: SortField }) => (
    <button
      type="button"
      onClick={() => toggleSort(field)}
      className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
        sortField === field ? 'bg-bg-card text-white shadow-sm' : 'text-muted hover:text-white'
      }`}
    >
      {label}
      {sortField === field &&
        (sortDir === 'asc' ? <ChevronUp className="h-3 w-3 text-brand" /> : <ChevronDown className="h-3 w-3 text-brand" />)}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-white">
          <Trophy className="h-4 w-4 text-brand" /> Top Master Traders
        </h3>
        <div className="hidden items-center gap-1 rounded-xl border border-line/80 bg-bg-elevate/80 p-1 backdrop-blur-sm md:flex">
          <SortBtn label="ROI" field="roi30d" />
          <SortBtn label="PnL" field="pnl30d" />
          <SortBtn label="Win Rate" field="winRate" />
          <SortBtn label="Copiers" field="copiers" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {sorted.map((trader, i) => {
          const isCopying = activeTraderIds.includes(trader.id);
          const topRoi = trader.roi30d >= 150;
          return (
            <motion.div
              key={trader.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: i * 0.03 }}
              className="group relative flex flex-col overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 p-4 shadow-card backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-brand/45"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
              />
              {topRoi && (
                <div className="absolute right-3 top-3 rounded-full bg-gradient-to-r from-brand to-brand-400 px-2 py-0.5 text-[9px] font-bold tracking-wider text-onBrand shadow-sm">
                  TOP
                </div>
              )}

              {/* Header */}
              <div className="flex items-center gap-3 pr-10">
                <MasterAvatar seed={trader.avatarSeed} name={trader.name} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-sm font-bold text-white">{trader.name}</div>
                  <div className="truncate text-[11px] text-muted">{trader.strategy}</div>
                </div>
              </div>

              {/* ROI highlight */}
              <div className="mt-3.5 flex items-end justify-between">
                <div>
                  <div className="tabular text-xl font-bold text-bull">
                    +{trader.roi30d.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-muted">30D ROI</div>
                </div>
                <div className="text-right">
                  <div className="tabular text-sm font-semibold text-white">
                    ${formatCompact(trader.pnl30d)}
                  </div>
                  <div className="text-[11px] text-muted">30D PnL</div>
                </div>
              </div>

              {/* Stats grid */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-line/60 bg-bg-elevate/65 px-2.5 py-2 text-center">
                <div>
                  <div className="tabular text-xs font-semibold text-white">
                    {trader.winRate.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-muted">Win Rate</div>
                </div>
                <div>
                  <div className="tabular text-xs font-semibold text-white">
                    {formatCompact(trader.copiers)}
                  </div>
                  <div className="text-[10px] text-muted">Copiers</div>
                </div>
                <div>
                  <div className="tabular text-xs font-semibold text-bear">
                    {trader.maxDrawdown.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-muted">Max DD</div>
                </div>
              </div>

              {/* Copy button */}
              <button
                type="button"
                disabled={isCopying || available <= 0}
                onClick={() => onCopy(trader)}
                className={`mt-3 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-all active:scale-[0.98] ${
                  isCopying
                    ? 'cursor-default border border-bull/30 bg-bull/15 text-bull'
                    : available <= 0
                      ? 'cursor-not-allowed border border-line/70 bg-bg-input text-muted opacity-50'
                      : 'bg-gradient-to-r from-brand to-brand-400 text-onBrand shadow-sm hover:brightness-110'
                }`}
              >
                {isCopying ? (
                  <>
                    <Users className="h-3.5 w-3.5" /> Copying
                  </>
                ) : (
                  <>
                    <TrendingUp className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
