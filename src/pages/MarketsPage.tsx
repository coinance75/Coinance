import { useEffect, useMemo, useState } from 'react';
import { Search, Star, ChevronDown, ChevronUp, StarOff, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Coin, MarketsFilter, SortDir, SortKey, TickerPrice } from '@/types';
import { COINS, FUTURES_SYMBOLS, buildSparkline } from '@/data/coins';
import { formatCompact, formatPct, formatPrice } from '@/utils/format';
import { Sparkline } from '@/components/Sparkline';
import { CoinIcon } from '@/components/CoinIcon';
import { useFavorites } from '@/hooks/useFavorites';

interface MarketsPageProps {
  prices: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
  externalQuery?: string;
}

const FILTERS: MarketsFilter[] = ['Favorites', 'Spot', 'Futures', 'Meme', 'AI'];

export function MarketsPage({ prices, onSelectCoin, externalQuery }: MarketsPageProps) {
  const [query, setQuery] = useState(externalQuery ?? '');
  const [filter, setFilter] = useState<MarketsFilter>('Spot');
  const [sortKey, setSortKey] = useState<SortKey>('volume24h');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const { has, toggle } = useFavorites();

  useEffect(() => {
    if (externalQuery !== undefined) {
      setQuery(externalQuery);
    }
  }, [externalQuery]);

  const rows = useMemo(() => {
    let list = COINS.map((c) => {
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

    if (filter === 'Favorites') {
      list = list.filter((c) => has(c.symbol));
    } else if (filter === 'Futures') {
      list = list.filter((c) => c.category === 'Futures' || FUTURES_SYMBOLS.has(c.symbol));
    } else {
      list = list.filter((c) => c.category === filter);
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.base.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q),
      );
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    list = [...list].sort((a, b) => {
      if (sortKey === 'price') return (a.price - b.price) * dir;
      if (sortKey === 'changePct24h') return (a.changePct24h - b.changePct24h) * dir;
      return (a.volume24h - b.volume24h) * dir;
    });

    return list;
  }, [prices, filter, query, sortKey, sortDir, has]);

  const gainersCount = useMemo(
    () => rows.filter((c) => c.changePct24h >= 0).length,
    [rows],
  );
  const losersCount = rows.length - gainersCount;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const SortHeader = ({ label, k }: { label: string; k: SortKey }) => (
    <button
      type="button"
      onClick={() => toggleSort(k)}
      className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-white ${
        sortKey === k ? 'text-brand' : ''
      }`}
    >
      {label}
      {sortKey === k &&
        (sortDir === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
    </button>
  );

  return (
    <div className="glass-mesh-bg mx-auto max-w-6xl space-y-4 px-4 pb-nav pt-4 md:px-6 md:pt-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand shadow-glow-brand">
            Live Orderbooks
          </span>
          <h1 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-white md:text-3xl">
            Markets
          </h1>
          <p className="mt-0.5 text-xs text-muted md:text-sm">
            Real-time Spot, Perpetual Futures, Meme &amp; AI trading pairs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="glass-panel rounded-xl px-3.5 py-1.5 text-xs">
            <span className="text-muted">Pairs </span>
            <span className="tabular font-semibold text-white">{rows.length}</span>
          </div>
          <div className="glass-panel hidden items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:flex">
            <span className="tabular font-semibold text-bull">{gainersCount} Up</span>
            <span className="text-line">·</span>
            <span className="tabular font-semibold text-bear">{losersCount} Down</span>
          </div>
        </div>
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search coin or token name"
            aria-label="Search markets"
            className="glass-panel h-11 w-full rounded-2xl pl-10 pr-9 text-sm text-white placeholder:text-muted transition-all focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-lg p-0.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.98] ${
                  active
                    ? 'glass-shimmer bg-gradient-to-r from-brand to-brand-400 text-onBrand shadow-glow-brand'
                    : 'glass-panel text-muted hover:border-brand/40 hover:text-white'
                }`}
              >
                {f === 'Favorites' && <Star className={`h-3.5 w-3.5 ${active ? 'fill-onBrand' : ''}`} />}
                {f}
              </button>
            );
          })}
        </div>
      </div>

      {/* Table */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-3xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-cyan/35"
        />

        {/* Header row */}
        <div className="grid grid-cols-[1.6fr_1fr_1fr_0.8fr] items-center gap-2 border-b border-line/60 bg-bg-elevate/55 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted backdrop-blur-md md:grid-cols-[1.4fr_1fr_1fr_1.1fr_1fr_0.8fr] md:px-4">
          <div className="pl-8 md:pl-9">Name</div>
          <div className="text-right md:hidden">Price / Vol</div>
          <div className="hidden justify-end md:flex">
            <SortHeader label="Price" k="price" />
          </div>
          <div className="hidden text-right md:block">24h High/Low</div>
          <div className="hidden justify-end md:flex">
            <SortHeader label="24h Change" k="changePct24h" />
          </div>
          <div className="hidden justify-end md:flex">
            <SortHeader label="24h Volume" k="volume24h" />
          </div>
          <div className="text-right">Chart</div>
        </div>

        {/* Rows */}
        <div className="thin-scroll max-h-[60vh] overflow-y-auto md:max-h-[70vh]">
          <AnimatePresence initial={false}>
            {rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted">
                <StarOff className="h-6 w-6 text-brand/70" />
                <div className="font-display text-sm font-semibold text-white">No markets found</div>
                <div className="text-xs">Try a different filter or search term.</div>
              </div>
            ) : (
              rows.map((coin) => {
                const up = coin.changePct24h >= 0;
                const fav = has(coin.symbol);
                const spark = buildSparkline(coin.sparkSeed, coin.price);
                return (
                  <motion.div
                    key={coin.symbol}
                    role="button"
                    tabIndex={0}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => onSelectCoin(coin)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectCoin(coin);
                      }
                    }}
                    className="group grid w-full cursor-pointer grid-cols-[1.6fr_1fr_1fr_0.8fr] items-center gap-2 border-b border-line/35 px-3 py-3 text-left transition-colors hover:bg-bg-hover/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:grid-cols-[1.4fr_1fr_1fr_1.1fr_1fr_0.8fr] md:px-4"
                  >
                    {/* Name + star */}
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle(coin.symbol);
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-bg-hover"
                        aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
                      >
                        <Star
                          className={`h-4 w-4 transition-colors ${
                            fav ? 'fill-brand text-brand' : 'text-muted hover:text-white'
                          }`}
                        />
                      </button>
                      <CoinIcon base={coin.base} size={30} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-display truncate text-sm font-bold text-white">
                          <span className="truncate">
                            {coin.base}
                            <span className="font-sans font-normal text-muted">/{coin.quote}</span>
                          </span>
                          {(filter === 'Futures' || coin.category === 'Futures') && (
                            <span className="shrink-0 rounded border border-brand/30 bg-brand/10 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-brand">
                              Perp
                            </span>
                          )}
                          {coin.category === 'Futures' && (
                            <span className="hidden shrink-0 rounded border border-cyan/35 bg-cyan/15 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-cyan-500 dark:text-cyan-300 sm:inline-flex">
                              Commodity
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-muted">{coin.name}</div>
                      </div>
                    </div>

                    {/* Mobile combined price/vol */}
                    <div className="text-right md:hidden">
                      <div className="tabular text-sm font-semibold text-white">
                        ${formatPrice(coin.price)}
                      </div>
                      <div className="tabular text-xs text-muted">
                        Vol ${formatCompact(coin.volume24h)}
                      </div>
                    </div>

                    {/* Desktop price */}
                    <div className="hidden text-right md:block">
                      <div className="tabular text-sm font-semibold text-white">
                        ${formatPrice(coin.price)}
                      </div>
                    </div>

                    {/* Desktop high/low */}
                    <div className="hidden text-right md:block">
                      <div className="tabular text-xs font-medium text-white">
                        ${formatPrice(coin.high24h)}
                      </div>
                      <div className="tabular text-[11px] text-muted">
                        ${formatPrice(coin.low24h)}
                      </div>
                    </div>

                    {/* Desktop change */}
                    <div className="hidden justify-end md:flex">
                      <span
                        className={`tabular inline-block min-w-[76px] rounded-lg px-2.5 py-1 text-right text-xs font-semibold ${
                          up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                        }`}
                      >
                        {formatPct(coin.changePct24h)}
                      </span>
                    </div>

                    {/* Desktop volume */}
                    <div className="hidden text-right tabular text-xs text-muted md:block">
                      ${formatCompact(coin.volume24h)}
                    </div>

                    {/* Chart */}
                    <div className="flex justify-end">
                      <Sparkline data={spark} width={70} height={30} />
                    </div>
                  </motion.div>
                );
              })
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
