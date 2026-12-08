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
      className={`flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-semibold transition-colors ${
        sortField === field ? 'bg-brand text-onBrand' : 'text-muted hover:text-white'
      }`}
    >
      {label}
      {sortField === field &&
        (sortDir === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-white">
          <Trophy className="h-4 w-4 text-brand dark:text-[#B8FF00]" /> Top Master Traders
        </h3>
        <div className="hidden items-center gap-1 rounded border border-line bg-bg-elevate p-0.5 dark:border-[#22252C] dark:bg-[#121316] md:flex">
          <SortBtn label="ROI" field="roi30d" />
          <SortBtn label="PnL" field="pnl30d" />
          <SortBtn label="Win Rate" field="winRate" />
          <SortBtn label="Copiers" field="copiers" />
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {sorted.map((trader, i) => {
          const isCopying = activeTraderIds.includes(trader.id);
          const topRoi = trader.roi30d >= 150;
          return (
            <motion.div
              key={trader.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: i * 0.025 }}
              className="group relative flex flex-col overflow-hidden rounded-lg border border-line bg-bg-card p-3.5 transition-colors hover:border-brand/45 dark:border-[#22252C] dark:bg-[#121316]"
            >
              {topRoi && (
                <div className="absolute right-3 top-3 rounded-sm bg-brand px-2 py-0.5 text-[9px] font-bold tracking-wider text-onBrand dark:bg-[#B8FF00] dark:text-black">
                  TOP
                </div>
              )}

              {/* Header */}
              <div className="flex items-center gap-3 pr-10">
                <MasterAvatar seed={trader.avatarSeed} name={trader.name} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-sm font-bold text-white">{trader.name}</div>
                  <div className="truncate text-[11px] text-muted">{trader.strategy}</div>
                </div>
              </div>

              {/* ROI highlight */}
              <div className="mt-3 flex items-end justify-between">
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
              <div className="mt-3 grid grid-cols-3 gap-2 rounded border border-line bg-bg-elevate px-2.5 py-2 text-center dark:border-[#22252C] dark:bg-[#1E2026]">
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
                className={`mt-3 flex items-center justify-center gap-1.5 rounded py-2 text-xs font-bold transition-colors active:scale-[0.98] ${
                  isCopying
                    ? 'cursor-default border border-bull/30 bg-bull/15 text-bull'
                    : available <= 0
                      ? 'cursor-not-allowed border border-line bg-bg-input text-muted opacity-50 dark:border-[#22252C] dark:bg-[#1E2026]'
                      : 'bg-brand text-onBrand hover:bg-brand-400'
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
