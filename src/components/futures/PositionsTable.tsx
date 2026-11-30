import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TrendingUp, TrendingDown, Shield, Target } from 'lucide-react';
import type { FuturesPosition, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useFutures } from '@/context/FuturesContext';
import { formatPrice, formatPct } from '@/utils/format';
import { TpSlModal } from '@/components/futures/TpSlModal';
import { CoinIcon } from '@/components/CoinIcon';

interface PositionsTableProps {
  prices: Record<string, TickerPrice>;
}

export function PositionsTable({ prices }: PositionsTableProps) {
  const { positions, closePosition, computeMetrics, updateTPSL } = useFutures();
  const [tpslTarget, setTpslTarget] = useState<FuturesPosition | null>(null);

  const rows = useMemo(() => {
    return positions.map((p) => {
      const tp = prices[p.symbol];
      const mark = tp?.price ?? p.entryPrice;
      const metrics = computeMetrics(p, mark);
      return { pos: p, mark, metrics };
    });
  }, [positions, prices, computeMetrics]);

  const tpslMark = useMemo(() => {
    if (!tpslTarget) return 0;
    const tp = prices[tpslTarget.symbol];
    return tp?.price ?? tpslTarget.entryPrice;
  }, [tpslTarget, prices]);

  if (positions.length === 0) {
    return (
      <div className="relative flex flex-col items-center justify-center gap-2.5 overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 py-14 text-muted shadow-card backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
        />
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10 text-brand">
          <Shield className="h-5 w-5" />
        </div>
        <div className="font-display text-sm font-semibold text-white">No active positions</div>
        <div className="text-xs text-muted">Open a long or short position to see it here.</div>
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
        <h3 className="font-display text-sm font-bold tracking-tight text-white">Active Positions</h3>
        <span className="tabular rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
          {positions.length} open
        </span>
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line/60 text-[11px] font-medium text-muted">
              <th className="px-4 py-2.5 text-left font-medium">Pair</th>
              <th className="px-3 py-2.5 text-right font-medium">Size</th>
              <th className="px-3 py-2.5 text-right font-medium">Entry</th>
              <th className="px-3 py-2.5 text-right font-medium">Mark</th>
              <th className="px-3 py-2.5 text-right font-medium">Liq. Price</th>
              <th className="px-3 py-2.5 text-right font-medium">Margin Ratio</th>
              <th className="px-3 py-2.5 text-right font-medium">Unrealized PnL</th>
              <th className="px-3 py-2.5 text-right font-medium">ROE</th>
              <th className="px-4 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {rows.map(({ pos, mark, metrics }) => {
                const pnlPositive = metrics.pnl >= 0;
                const quote =
                  COIN_BY_SYMBOL[pos.symbol]?.quote ??
                  (pos.symbol.endsWith('USD') && !pos.symbol.endsWith('USDT') ? 'USD' : 'USDT');
                return (
                  <motion.tr
                    key={pos.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="border-b border-line/40 transition-colors hover:bg-bg-hover/60"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CoinIcon base={pos.base} size={26} />
                        <div>
                          <div className="font-display text-sm font-semibold text-white">
                            {pos.base}
                            <span className="font-sans text-xs font-normal text-muted">/{quote}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                pos.side === 'long'
                                  ? 'bg-bull/15 text-bull'
                                  : 'bg-bear/15 text-bear'
                              }`}
                            >
                              {pos.side === 'long' ? (
                                <span className="flex items-center gap-0.5">
                                  <TrendingUp className="h-2.5 w-2.5" /> Long
                                </span>
                              ) : (
                                <span className="flex items-center gap-0.5">
                                  <TrendingDown className="h-2.5 w-2.5" /> Short
                                </span>
                              )}
                            </span>
                            <span className="tabular rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                              {pos.leverage}x
                            </span>
                            <span className="rounded-md border border-line/70 bg-bg-elevate px-1.5 py-0.5 text-[10px] text-muted">
                              {pos.marginMode === 'cross' ? 'Cross' : 'Iso'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="tabular px-3 py-3 text-right text-sm font-medium text-white">
                      {pos.size.toFixed(2)}
                      <div className="text-[11px] font-normal text-muted">{pos.qty.toFixed(4)} {pos.base}</div>
                    </td>
                    <td className="tabular px-3 py-3 text-right text-sm text-white">
                      ${formatPrice(pos.entryPrice)}
                    </td>
                    <td className="tabular px-3 py-3 text-right text-sm text-white">
                      ${formatPrice(mark)}
                    </td>
                    <td className="tabular px-3 py-3 text-right text-sm font-medium text-bear">
                      ${formatPrice(metrics.liquidationPrice)}
                    </td>
                    <td className="tabular px-3 py-3 text-right text-sm">
                      <MarginRatioBar ratio={metrics.marginRatio} />
                    </td>
                    <td className={`tabular px-3 py-3 text-right text-sm font-semibold ${pnlPositive ? 'text-bull' : 'text-bear'}`}>
                      {pnlPositive ? '+' : ''}{metrics.pnl.toFixed(2)}
                      <div className={`text-[11px] ${pnlPositive ? 'text-bull/75' : 'text-bear/75'}`}>
                        {formatPct(metrics.pnlPct)}
                      </div>
                    </td>
                    <td className={`tabular px-3 py-3 text-right text-sm font-semibold ${pnlPositive ? 'text-bull' : 'text-bear'}`}>
                      {formatPct(metrics.roe)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTpslTarget(pos)}
                          className="flex items-center gap-1 rounded-lg border border-line/80 bg-bg-elevate/80 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
                        >
                          <Target className="h-3 w-3 text-brand" /> TP/SL
                        </button>
                        <button
                          type="button"
                          onClick={() => closePosition(pos.id, mark)}
                          className="rounded-lg border border-line/80 bg-bg-hover/80 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:border-bear/50 hover:bg-bear/15 hover:text-bear"
                        >
                          Close
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      {/* Mobile split cards */}
      <div className="flex flex-col gap-2.5 p-3 md:hidden">
        <AnimatePresence initial={false}>
          {rows.map(({ pos, mark, metrics }) => {
            const pnlPositive = metrics.pnl >= 0;
            const quote =
              COIN_BY_SYMBOL[pos.symbol]?.quote ??
              (pos.symbol.endsWith('USD') && !pos.symbol.endsWith('USDT') ? 'USD' : 'USDT');
            return (
              <motion.div
                key={pos.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="rounded-xl border border-line/70 bg-bg-elevate/65 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <CoinIcon base={pos.base} size={28} />
                    <div>
                      <div className="font-display text-sm font-bold text-white">
                        {pos.base}<span className="font-sans text-xs font-normal text-muted">/{quote}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span
                          className={`tabular rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            pos.side === 'long' ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                          }`}
                        >
                          {pos.side === 'long' ? 'Long' : 'Short'} {pos.leverage}x
                        </span>
                        <span className="rounded-md border border-line/70 bg-bg-card/80 px-1.5 py-0.5 text-[10px] text-muted">
                          {pos.marginMode === 'cross' ? 'Cross' : 'Iso'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`tabular text-sm font-bold ${pnlPositive ? 'text-bull' : 'text-bear'}`}>
                      {pnlPositive ? '+' : ''}{metrics.pnl.toFixed(2)}
                    </div>
                    <div className={`tabular text-[11px] font-medium ${pnlPositive ? 'text-bull/75' : 'text-bear/75'}`}>
                      {formatPct(metrics.roe)} ROE
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2 rounded-lg border border-line/50 bg-bg-card/60 px-2.5 py-2 text-[11px]">
                  <Stat label="Size" value={pos.size.toFixed(2)} />
                  <Stat label="Entry" value={`$${formatPrice(pos.entryPrice)}`} />
                  <Stat label="Mark" value={`$${formatPrice(mark)}`} />
                  <Stat label="Liq." value={`$${formatPrice(metrics.liquidationPrice)}`} valueClass="text-bear" />
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTpslTarget(pos)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-line/80 bg-bg-card/80 py-2 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
                  >
                    <Target className="h-3 w-3 text-brand" /> TP/SL
                  </button>
                  <button
                    type="button"
                    onClick={() => closePosition(pos.id, mark)}
                    className="flex-1 rounded-xl border border-line/80 bg-bg-hover/80 py-2 text-xs font-semibold text-white transition-colors hover:border-bear/50 hover:bg-bear/15 hover:text-bear"
                  >
                    Close Position
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <TpSlModal
        position={tpslTarget}
        markPrice={tpslMark}
        onClose={() => setTpslTarget(null)}
        onSave={(tp, sl) => {
          if (tpslTarget) updateTPSL(tpslTarget.id, tp, sl);
        }}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  valueClass = 'text-white',
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div>
      <div className="text-muted">{label}</div>
      <div className={`tabular mt-0.5 font-medium ${valueClass}`}>{value}</div>
    </div>
  );
}

function MarginRatioBar({ ratio }: { ratio: number }) {
  const pct = Math.min(Math.max(ratio * 100, 0), 100);
  const color = pct > 80 ? 'bg-bear' : pct > 50 ? 'bg-brand' : 'bg-bull';
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-bg-input">
        <div className={`h-full ${color} transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular text-[11px] text-muted">{pct.toFixed(1)}%</span>
    </div>
  );
}
