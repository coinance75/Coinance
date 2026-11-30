import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Coin, TickerPrice } from '@/types';
import { COINS } from '@/data/coins';
import { formatCompact, formatPct, formatPrice } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { PriceFlash } from '@/components/PriceFlash';

type DrawerCategoryFilter = 'all' | 'crypto' | 'commodities';

interface PairSelectorHeaderProps {
  current: Coin;
  prices: Record<string, TickerPrice>;
  onSelect: (coin: Coin) => void;
  coins?: Coin[];
  marketLabel?: string;
}

export function PairSelectorHeader({
  current,
  prices,
  onSelect,
  coins = COINS,
  marketLabel,
}: PairSelectorHeaderProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DrawerCategoryFilter>('all');
  const hasCommodityPerps = useMemo(() => coins.some((c) => c.category === 'Futures'), [coins]);
  const tp = prices[current.symbol];
  const livePrice = tp?.price ?? current.price;
  const changePct = tp?.changePct24h ?? current.changePct24h;
  const high24h = tp?.high24h ?? current.high24h;
  const low24h = tp?.low24h ?? current.low24h;
  const volume24h = tp?.volume24h ?? current.volume24h;
  const up = changePct >= 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return coins
      .map((c) => {
        const p = prices[c.symbol];
        return p
          ? {
              ...c,
              price: p.price,
              changePct24h: p.changePct24h,
              high24h: p.high24h ?? c.high24h,
              low24h: p.low24h ?? c.low24h,
              volume24h: p.volume24h ?? c.volume24h,
            }
          : c;
      })
      .filter((c) => {
        if (hasCommodityPerps) {
          if (categoryFilter === 'commodities' && c.category !== 'Futures') return false;
          if (categoryFilter === 'crypto' && c.category === 'Futures') return false;
        }
        return (
          !q ||
          c.base.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          `${c.base}/${c.quote}`.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.volume24h - a.volume24h);
  }, [coins, prices, query, hasCommodityPerps, categoryFilter]);

  const handleSelect = (coin: Coin) => {
    onSelect(coin);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 px-3 py-2.5 shadow-card backdrop-blur-xl md:px-4 md:py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent"
        />

        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="group flex items-center gap-2.5 rounded-xl border border-line/70 bg-bg-elevate/75 px-2.5 py-1.5 transition-all hover:border-brand/50 hover:bg-bg-hover active:scale-[0.98]"
          >
            <CoinIcon base={current.base} size={34} />
            <div className="text-left">
              <div className="flex items-center gap-1">
                <span className="font-display text-base font-bold tracking-tight text-white md:text-lg">
                  {current.base}
                </span>
                <span className="font-display text-xs font-medium text-muted md:text-sm">
                  /{current.quote}
                </span>
                {hasCommodityPerps && (
                  <span className="ml-0.5 hidden rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-brand sm:inline-flex">
                    Perp
                  </span>
                )}
                {current.category === 'Futures' && (
                  <span className="hidden rounded-md border border-cyan/35 bg-cyan/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-500 dark:text-cyan-300 sm:inline-flex">
                    Commodity
                  </span>
                )}
                <ChevronDown className="ml-0.5 h-4 w-4 text-muted transition-transform group-hover:translate-y-0.5 group-hover:text-brand" />
              </div>
              <div className="text-[11px] text-muted">{current.name}</div>
            </div>
          </button>

          {/* Live price + stats */}
          <div className="ml-auto flex items-center gap-4 overflow-x-auto no-scrollbar md:gap-5">
            <div className="text-right">
              <PriceFlash
                value={livePrice}
                format={formatPrice}
                className="tabular block text-base font-bold tracking-tight md:text-lg"
              />
              <div className="text-[11px] font-medium text-muted">Last Price</div>
            </div>

            <div className="hidden h-7 w-px bg-line/70 sm:block" />

            <div className="hidden text-right sm:block">
              <span
                className={`tabular inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${
                  up
                    ? 'border-bull/30 bg-bull/15 text-bull'
                    : 'border-bear/30 bg-bear/15 text-bear'
                }`}
              >
                {formatPct(changePct)}
              </span>
              <div className="mt-0.5 text-[11px] font-medium text-muted">24h Change</div>
            </div>

            <div className="hidden text-right md:block">
              <div className="tabular text-sm font-semibold text-white">${formatPrice(high24h)}</div>
              <div className="text-[11px] font-medium text-muted">24h High</div>
            </div>

            <div className="hidden text-right md:block">
              <div className="tabular text-sm font-semibold text-white">${formatPrice(low24h)}</div>
              <div className="text-[11px] font-medium text-muted">24h Low</div>
            </div>

            <div className="hidden text-right lg:block">
              <div className="tabular text-sm font-semibold text-white">${formatCompact(volume24h)}</div>
              <div className="text-[11px] font-medium text-muted">24h Volume</div>
            </div>
          </div>
        </div>

        {/* Compact mobile 24h strip */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px] sm:hidden">
          <div className="flex items-center gap-1.5">
            <span className="text-muted">24h</span>
            <span
              className={`tabular rounded-md px-1.5 py-0.5 font-semibold ${
                up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
              }`}
            >
              {formatPct(changePct)}
            </span>
          </div>
          <div className="tabular text-muted">
            H <span className="font-medium text-white">${formatPrice(high24h)}</span>
          </div>
          <div className="tabular text-muted">
            L <span className="font-medium text-white">${formatPrice(low24h)}</span>
          </div>
          <div className="tabular text-muted">
            V <span className="font-medium text-white">${formatCompact(volume24h)}</span>
          </div>
        </div>
      </div>

      {/* Pair switcher drawer */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl safe-top safe-bottom"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
              />
              <div className="flex items-center justify-between border-b border-line/70 px-4 py-3.5">
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white">Select Pair</h3>
                  <p className="text-[11px] text-muted">
                    {coins.length} {marketLabel ?? 'live USDT markets'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-line/70 bg-bg-elevate/80 p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2.5 border-b border-line/70 px-4 py-3">
                <div className="relative flex items-center rounded-xl border border-line/80 bg-bg-input/90 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                  <Search className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-muted" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search symbol or coin..."
                    className="h-10 w-full bg-transparent px-2.5 text-sm text-white placeholder:text-muted focus:outline-none"
                  />
                </div>
                {hasCommodityPerps && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'crypto', label: 'Crypto' },
                        { id: 'commodities', label: 'Metals & Commodities' },
                      ] as const
                    ).map((chip) => {
                      const active = categoryFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setCategoryFilter(chip.id)}
                          className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
                            active
                              ? 'bg-gradient-to-r from-brand to-brand-400 text-onBrand shadow-glow-brand'
                              : 'border border-line/70 bg-bg-elevate/70 text-muted hover:border-brand/40 hover:text-white'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-2 border-b border-line/50 px-4 py-2 text-[11px] font-medium text-muted">
                <span>Pair</span>
                <span className="text-right">Last Price</span>
                <span className="text-right">24h Change</span>
              </div>
              <div className="thin-scroll flex-1 overflow-y-auto p-2">
                {filtered.map((c) => {
                  const pUp = c.changePct24h >= 0;
                  const active = c.symbol === current.symbol;
                  return (
                    <button
                      type="button"
                      key={c.symbol}
                      onClick={() => handleSelect(c)}
                      className={`grid w-full grid-cols-[1.5fr_1fr_1fr] items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-all hover:bg-bg-hover/80 ${
                        active ? 'border border-brand/35 bg-brand/10' : 'border border-transparent'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CoinIcon base={c.base} size={28} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 truncate font-display text-sm font-semibold text-white">
                            <span className="truncate">
                              {c.base}
                              <span className="font-sans text-xs font-normal text-muted">/{c.quote}</span>
                            </span>
                            {hasCommodityPerps && (
                              <span className="shrink-0 rounded border border-brand/30 bg-brand/10 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-brand">
                                PERP
                              </span>
                            )}
                            {c.category === 'Futures' && (
                              <span className="shrink-0 rounded border border-cyan/35 bg-cyan/15 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-cyan-500 dark:text-cyan-300">
                                Commodity
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-muted">{c.name}</div>
                        </div>
                      </div>
                      <div className="tabular text-right text-sm font-medium text-white">
                        ${formatPrice(c.price)}
                      </div>
                      <div className="text-right">
                        <span
                          className={`tabular inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                            pUp ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                          }`}
                        >
                          {formatPct(c.changePct24h)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
