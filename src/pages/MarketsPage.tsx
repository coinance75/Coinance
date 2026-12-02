import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, Star, StarOff, X } from 'lucide-react';
import type { Coin, MarketCategory, MarketsFilter, SortDir, SortKey, TickerPrice } from '@/types';
import { COINS, COIN_BY_SYMBOL, FUTURES_SYMBOLS, buildSparkline } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, quotePrefix } from '@/utils/format';
import { Sparkline } from '@/components/Sparkline';
import { CoinIcon } from '@/components/CoinIcon';
import { useFavorites } from '@/hooks/useFavorites';

interface MarketsPageProps {
  prices: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
  externalQuery?: string;
}

const FILTERS: MarketsFilter[] = [
  'Favorites',
  'All',
  'Crypto Major',
  'Crypto Minor',
  'Metals & Commodities',
  'Forex',
  'Futures',
];

const CATEGORY_BADGE: Record<MarketCategory, { label: string; cls: string }> = {
  'Crypto Major': {
    label: 'Major',
    cls: 'border-brand/30 bg-brand/10 text-brand',
  },
  'Crypto Minor': {
    label: 'Minor',
    cls: 'border-line bg-bg-elevate text-muted',
  },
  'Metals & Commodities': {
    label: 'Metal/Oil',
    cls: 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  },
  Forex: {
    label: 'Forex',
    cls: 'border-cyan/35 bg-cyan/10 text-cyan-600 dark:text-cyan-300',
  },
  Futures: {
    label: 'Perp',
    cls: 'border-brand/35 bg-brand/10 text-brand',
  },
};

interface MarketRowProps {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  category: MarketCategory;
  price: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  sparkSeed: number;
  fav: boolean;
  isFuturesFilter: boolean;
  onSelectSymbol: (symbol: string) => void;
  onToggleFav: (symbol: string) => void;
}

const MarketRow = memo(function MarketRow({
  symbol,
  base,
  quote,
  name,
  category,
  price,
  changePct24h,
  high24h,
  low24h,
  volume24h,
  sparkSeed,
  fav,
  isFuturesFilter,
  onSelectSymbol,
  onToggleFav,
}: MarketRowProps) {
  const up = changePct24h >= 0;
  const prefix = quotePrefix(quote);
  const badge = CATEGORY_BADGE[category];
  const spark = useMemo(() => buildSparkline(sparkSeed, price), [sparkSeed, price]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectSymbol(symbol)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectSymbol(symbol);
        }
      }}
      className="group grid w-full cursor-pointer grid-cols-[1.6fr_1fr_1fr_0.8fr] items-center gap-2 border-b border-line/40 px-3 py-2.5 text-left transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:grid-cols-[1.5fr_1fr_1fr_1.05fr_1fr_0.75fr] md:px-4"
    >
      {/* Name + favorite star + category badge */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav(symbol);
          }}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-bg-elevate"
          aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
        >
          <Star
            className={`h-3.5 w-3.5 transition-colors ${
              fav ? 'fill-brand text-brand' : 'text-muted hover:text-white'
            }`}
          />
        </button>
        <CoinIcon base={base} size={28} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate font-display text-sm font-bold text-white">
            <span className="truncate">
              {base}
              <span className="font-sans text-xs font-normal text-muted">/{quote}</span>
            </span>
            {isFuturesFilter && category !== 'Futures' && (
              <span className="shrink-0 rounded border border-brand/30 bg-brand/10 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-brand">
                Perp
              </span>
            )}
            <span
              className={`hidden shrink-0 rounded border px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider sm:inline-flex ${badge.cls}`}
            >
              {badge.label}
            </span>
          </div>
          <div className="truncate text-[11px] text-muted">{name}</div>
        </div>
      </div>

      {/* Mobile combined price / volume */}
      <div className="text-right md:hidden">
        <div className="tabular text-xs font-semibold text-white">
          {prefix}
          {formatPrice(price, symbol)}
        </div>
        <div className="tabular text-[11px] text-muted">
          Vol {prefix}
          {formatCompact(volume24h)}
        </div>
      </div>

      {/* Desktop price */}
      <div className="hidden text-right md:block">
        <div className="tabular text-sm font-semibold text-white">
          {prefix}
          {formatPrice(price, symbol)}
        </div>
      </div>

      {/* Desktop high / low */}
      <div className="hidden text-right md:block">
        <div className="tabular text-xs font-medium text-white">
          {prefix}
          {formatPrice(high24h, symbol)}
        </div>
        <div className="tabular text-[11px] text-muted">
          {prefix}
          {formatPrice(low24h, symbol)}
        </div>
      </div>

      {/* Change badge (mobile + desktop) */}
      <div className="flex justify-end">
        <span
          className={`tabular inline-block min-w-[68px] rounded-md px-2 py-1 text-right text-xs font-semibold ${
            up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
          }`}
        >
          {formatPct(changePct24h)}
        </span>
      </div>

      {/* Desktop volume */}
      <div className="hidden text-right tabular text-xs text-muted md:block">
        {prefix}
        {formatCompact(volume24h)}
      </div>

      {/* Sparkline */}
      <div className="flex justify-end">
        <Sparkline data={spark} width={68} height={26} />
      </div>
    </div>
  );
});

export const MarketsPage = memo(function MarketsPage({
  prices,
  onSelectCoin,
  externalQuery,
}: MarketsPageProps) {
  const [query, setQuery] = useState(externalQuery ?? '');
  const [filter, setFilter] = useState<MarketsFilter>('All');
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
    } else if (filter !== 'All') {
      list = list.filter((c) => c.category === filter);
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.base.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          `${c.base}/${c.quote}`.toLowerCase().includes(q),
      );
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'price') return (a.price - b.price) * dir;
      if (sortKey === 'changePct24h') return (a.changePct24h - b.changePct24h) * dir;
      return (a.volume24h - b.volume24h) * dir;
    });
  }, [prices, filter, query, sortKey, sortDir, has]);

  const gainersCount = useMemo(
    () => rows.filter((c) => c.changePct24h >= 0).length,
    [rows],
  );
  const losersCount = rows.length - gainersCount;

  const toggleSort = useCallback((key: SortKey) => {
    setSortKey((prevKey) => {
      if (prevKey === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prevKey;
      }
      setSortDir('desc');
      return key;
    });
  }, []);

  const handleSelectSymbol = useCallback(
    (symbol: string) => {
      const baseCoin = COIN_BY_SYMBOL[symbol];
      if (!baseCoin) return;
      const tp = prices[symbol];
      onSelectCoin(
        tp
          ? {
              ...baseCoin,
              price: tp.price,
              changePct24h: tp.changePct24h,
              high24h: tp.high24h ?? baseCoin.high24h,
              low24h: tp.low24h ?? baseCoin.low24h,
              volume24h: tp.volume24h ?? baseCoin.volume24h,
            }
          : baseCoin,
      );
    },
    [onSelectCoin, prices],
  );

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
    <div className="mx-auto max-w-6xl space-y-4 px-4 pb-nav pt-4 md:px-6 md:pt-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">
            Multi-Asset Markets
          </span>
          <h1 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-white md:text-3xl">
            Markets
          </h1>
          <p className="mt-0.5 text-xs text-muted md:text-sm">
            Crypto Major &amp; Minor, Metals &amp; Commodities, Forex &amp; Perpetual Futures
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs">
            <span className="text-muted">Pairs </span>
            <span className="tabular font-semibold text-white">{rows.length}</span>
          </div>
          <div className="hidden items-center gap-2 rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs sm:flex">
            <span className="tabular font-semibold text-bull">{gainersCount} Up</span>
            <span className="text-line">·</span>
            <span className="tabular font-semibold text-bear">{losersCount} Down</span>
          </div>
        </div>
      </div>

      {/* Search + Category Filters */}
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, name, or pair"
            aria-label="Search markets"
            className="h-10 w-full rounded-xl border border-line bg-bg-card pl-9 pr-9 text-sm text-white placeholder:text-muted transition-colors focus:border-brand focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 rounded p-0.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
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
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-onBrand'
                    : 'border-line bg-bg-card text-muted hover:border-brand/40 hover:text-white'
                }`}
              >
                {f === 'Favorites' && <Star className={`h-3 w-3 ${active ? 'fill-onBrand' : ''}`} />}
                {f}
              </button>
            );
          })}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-bg-card shadow-card">
        {/* Header row */}
        <div className="grid grid-cols-[1.6fr_1fr_1fr_0.8fr] items-center gap-2 border-b border-line bg-bg-elevate px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid-cols-[1.5fr_1fr_1fr_1.05fr_1fr_0.75fr] md:px-4">
          <div className="pl-8">Pair</div>
          <div className="text-right md:hidden">Price / Vol</div>
          <div className="hidden justify-end md:flex">
            <SortHeader label="Last Price" k="price" />
          </div>
          <div className="hidden text-right md:block">24h High / Low</div>
          <div className="flex justify-end">
            <SortHeader label="24h Change" k="changePct24h" />
          </div>
          <div className="hidden justify-end md:flex">
            <SortHeader label="24h Volume" k="volume24h" />
          </div>
          <div className="text-right">24h Trend</div>
        </div>

        {/* Rows — zero AnimatePresence/motion layout thrashing */}
        <div className="thin-scroll max-h-[62vh] overflow-y-auto md:max-h-[70vh]">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted">
              <StarOff className="h-6 w-6 text-brand/70" />
              <div className="font-display text-sm font-semibold text-white">No markets found</div>
              <div className="text-xs">Try a different category or search term.</div>
            </div>
          ) : (
            rows.map((coin) => (
              <MarketRow
                key={coin.symbol}
                symbol={coin.symbol}
                base={coin.base}
                quote={coin.quote}
                name={coin.name}
                category={coin.category}
                price={coin.price}
                changePct24h={coin.changePct24h}
                high24h={coin.high24h}
                low24h={coin.low24h}
                volume24h={coin.volume24h}
                sparkSeed={coin.sparkSeed}
                fav={has(coin.symbol)}
                isFuturesFilter={filter === 'Futures'}
                onSelectSymbol={handleSelectSymbol}
                onToggleFav={toggle}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
});
