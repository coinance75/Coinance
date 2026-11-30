import { useMemo, useState } from 'react';
import { Flame, TrendingUp, TrendingDown, BarChart3, ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Coin, MarketMoverTab, TickerPrice } from '@/types';
import { COINS, buildSparkline } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, hotScore } from '@/utils/format';
import { Sparkline } from '@/components/Sparkline';
import { CoinIcon } from '@/components/CoinIcon';

interface MarketMoversProps {
  prices: Record<string, TickerPrice>;
  onSelect?: (coin: Coin) => void;
}

const TABS: { id: MarketMoverTab; label: string; icon: typeof Flame }[] = [
  { id: 'hot', label: 'Hot', icon: Flame },
  { id: 'gainers', label: 'Top Gainers', icon: TrendingUp },
  { id: 'losers', label: 'Top Losers', icon: TrendingDown },
  { id: 'volume', label: 'Value Leaders', icon: BarChart3 },
];

function moversFor(tab: MarketMoverTab, prices: Record<string, TickerPrice>): Coin[] {
  const enriched = COINS.map((c) => {
    const tp = prices[c.symbol];
    return tp
      ? {
          ...c,
          price: tp.price,
          changePct24h: tp.changePct24h,
          high24h: tp.high24h ?? c.high24h,
          low24h: tp.low24h ?? c.low24h,
          volume24h: tp.volume24h ?? c.volume24h,
        }
      : c;
  });
  switch (tab) {
    case 'hot':
      return [...enriched].sort((a, b) => hotScore(b) - hotScore(a)).slice(0, 8);
    case 'gainers':
      return [...enriched].sort((a, b) => b.changePct24h - a.changePct24h).slice(0, 8);
    case 'losers':
      return [...enriched].sort((a, b) => a.changePct24h - b.changePct24h).slice(0, 8);
    case 'volume':
      return [...enriched].sort((a, b) => b.volume24h - a.volume24h).slice(0, 8);
  }
}

export function MarketMovers({ prices, onSelect }: MarketMoversProps) {
  const [tab, setTab] = useState<MarketMoverTab>('hot');
  const rows = useMemo(() => moversFor(tab, prices), [tab, prices]);

  return (
    <section className="glass-panel-elevated relative overflow-hidden rounded-3xl p-4 md:p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold tracking-tight text-white md:text-xl">
              Market Overview
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-bull/30 bg-bull/10 px-2 py-0.5 text-[10px] font-semibold text-bull">
              <span className="h-1.5 w-1.5 rounded-full bg-bull animate-pulse" />
              Live
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">Crypto market leaderboard express</p>
        </div>

        <div className="glass-panel flex items-center gap-1 overflow-x-auto rounded-xl p-1 no-scrollbar">
          {TABS.map((t) => {
            const active = tab === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active ? 'text-onBrand' : 'text-muted hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="market-movers-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-brand to-brand-400 shadow-glow"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Column headers */}
      <div className="mt-4 grid grid-cols-[1.5fr_1fr_0.9fr] items-center gap-2 border-b border-line/70 px-3 pb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid-cols-[1.5fr_1fr_1fr_1fr_0.8fr_0.7fr]">
        <div>Coin</div>
        <div className="text-right">24h Change</div>
        <div className="hidden text-right md:block">24h High / Low</div>
        <div className="hidden text-right md:block">24h Volume</div>
        <div className="hidden text-right md:block">Chart</div>
        <div className="text-right">Trade</div>
      </div>

      <div className="mt-1.5 space-y-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="space-y-1"
          >
            {rows.map((coin) => {
              const up = coin.changePct24h >= 0;
              const spark = buildSparkline(coin.sparkSeed, coin.price);
              return (
                <div
                  key={coin.symbol}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect?.(coin)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect?.(coin);
                    }
                  }}
                  className="group grid w-full cursor-pointer grid-cols-[1.5fr_1fr_0.9fr] items-center gap-2 rounded-xl border border-transparent px-3 py-2.5 text-left transition-all hover:border-line/70 hover:bg-bg-elevate/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:grid-cols-[1.5fr_1fr_1fr_1fr_0.8fr_0.7fr]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CoinIcon base={coin.base} size={32} />
                    <div className="min-w-0">
                      <div className="font-display truncate text-sm font-bold text-white">
                        {coin.base}
                        <span className="font-sans font-normal text-muted">/{coin.quote}</span>
                      </div>
                      <div className="tabular truncate text-xs text-muted">
                        ${formatPrice(coin.price)}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <span
                      className={`tabular rounded-lg px-2 py-1 text-xs font-semibold ${
                        up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                      }`}
                    >
                      {formatPct(coin.changePct24h)}
                    </span>
                  </div>

                  <div className="hidden text-right md:block">
                    <div className="tabular text-xs font-medium text-white">${formatPrice(coin.high24h)}</div>
                    <div className="tabular text-[11px] text-muted">${formatPrice(coin.low24h)}</div>
                  </div>

                  <div className="hidden text-right tabular text-xs text-muted md:block">
                    ${formatCompact(coin.volume24h)}
                  </div>

                  <div className="hidden justify-end md:flex">
                    <Sparkline data={spark} width={76} height={28} />
                  </div>

                  <div className="flex justify-end">
                    <span className="glass-shimmer inline-flex items-center gap-1 rounded-lg border border-brand/25 bg-brand/10 px-2.5 py-1.5 text-xs font-semibold text-brand transition-all group-hover:border-transparent group-hover:bg-brand group-hover:text-onBrand group-hover:shadow-glow">
                      Trade{' '}
                      <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
