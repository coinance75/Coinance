import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Coin, MarketCategory, TickerPrice } from '@/types';
import { COINS } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, quotePrefix } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { PriceFlash } from '@/components/PriceFlash';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

type DrawerCategoryFilter = 'All' | MarketCategory;

const ALL_CATEGORIES: MarketCategory[] = [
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

interface PairSelectorHeaderProps {
  current: Coin;
  prices?: Record<string, TickerPrice>;
  onSelect: (coin: Coin) => void;
  coins?: Coin[];
  marketLabel?: string;
  markPrice?: number;
}

interface DrawerRowProps {
  coin: Coin;
  fallbackTicker?: TickerPrice;
  active: boolean;
  isFuturesList: boolean;
  onPick: (coin: Coin) => void;
}

const DrawerRow = memo(function DrawerRow({
  coin,
  fallbackTicker,
  active,
  isFuturesList,
  onPick,
}: DrawerRowProps) {
  const liveTp = useSymbolPrice(coin.symbol);
  const tp = liveTp ?? fallbackTicker;
  const livePrice = tp?.price ?? coin.price;
  const changePct24h = tp?.changePct24h ?? coin.changePct24h;
  const up = changePct24h >= 0;
  const prefix = quotePrefix(coin.quote);
  const badge = CATEGORY_BADGE[coin.category];

  return (
    <button
      type="button"
      onClick={() => onPick(coin)}
      className={`grid w-full grid-cols-[1.55fr_1fr_0.9fr] items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-bg-hover ${
        active ? 'border border-brand/40 bg-brand/10' : 'border border-transparent'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <CoinIcon base={coin.base} size={26} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate font-display text-xs font-bold text-white">
            <span className="truncate">
              {coin.base}
              <span className="font-sans text-[11px] font-normal text-muted">/{coin.quote}</span>
            </span>
            {isFuturesList && coin.category !== 'Futures' && (
              <span className="shrink-0 rounded border border-brand/30 bg-brand/10 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-brand">
                Perp
              </span>
            )}
            <span
              className={`shrink-0 rounded border px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider ${badge.cls}`}
            >
              {badge.label}
            </span>
          </div>
          <div className="truncate text-[10px] text-muted">{coin.name}</div>
        </div>
      </div>
      <div className="tabular text-right text-xs font-semibold text-white">
        {prefix}
        {formatPrice(livePrice, coin.symbol)}
      </div>
      <div className="text-right">
        <span
          className={`tabular inline-block min-w-[58px] rounded px-1.5 py-0.5 text-[11px] font-semibold ${
            up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
          }`}
        >
          {formatPct(changePct24h)}
        </span>
      </div>
    </button>
  );
});

export const PairSelectorHeader = memo(function PairSelectorHeader({
  current,
  prices,
  onSelect,
  coins = COINS,
  marketLabel,
  markPrice,
}: PairSelectorHeaderProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DrawerCategoryFilter>('All');

  const isFuturesList = useMemo(() => coins.some((c) => c.category === 'Futures'), [coins]);

  const availableCategories = useMemo<DrawerCategoryFilter[]>(() => {
    const present = new Set(coins.map((c) => c.category));
    return ['All', ...ALL_CATEGORIES.filter((cat) => present.has(cat))];
  }, [coins]);

  useEffect(() => {
    if (!availableCategories.includes(categoryFilter)) {
      setCategoryFilter('All');
    }
  }, [availableCategories, categoryFilter]);

  const activeTop = useActiveTopOfBook(current.symbol);
  const activeTicker = useSymbolPrice(current.symbol);
  const tp = activeTicker ?? prices?.[current.symbol];
  const livePrice = activeTop.price > 0 ? activeTop.price : (tp?.price ?? current.price);
  const changePct = tp?.changePct24h ?? current.changePct24h;
  const high24h = tp?.high24h ?? current.high24h;
  const low24h = tp?.low24h ?? current.low24h;
  const volume24h = tp?.volume24h ?? current.volume24h;
  const up = changePct >= 0;
  const prefix = quotePrefix(current.quote);
  const currentBadge = CATEGORY_BADGE[current.category];

  const formatCurrentPrice = useCallback(
    (p: number) => `${prefix}${formatPrice(p, current.symbol)}`,
    [prefix, current.symbol],
  );

  const filtered = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    return coins
      .filter((c) => {
        if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
        return (
          !q ||
          c.base.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          `${c.base}/${c.quote}`.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const volA = marketStore.getSymbolPrice(a.symbol)?.volume24h ?? a.volume24h;
        const volB = marketStore.getSymbolPrice(b.symbol)?.volume24h ?? b.volume24h;
        return volB - volA;
      });
  }, [open, coins, query, categoryFilter]);

  const handleSelect = useCallback(
    (coin: Coin) => {
      onSelect(coin);
      setOpen(false);
      setQuery('');
    },
    [onSelect],
  );

  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-xl border border-line bg-bg-card px-3 py-2 shadow-card md:px-4 md:py-2.5">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="group flex items-center gap-2.5 rounded-lg border border-line bg-bg-elevate px-2.5 py-1.5 transition-colors hover:border-brand/50 hover:bg-bg-hover active:scale-[0.98]"
          >
            <CoinIcon base={current.base} size={30} />
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-sm font-bold tracking-tight text-white md:text-base">
                  {current.base}
                  <span className="font-sans text-xs font-medium text-muted">/{current.quote}</span>
                </span>
                {isFuturesList && current.category !== 'Futures' && (
                  <span className="hidden rounded border border-brand/30 bg-brand/10 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-brand sm:inline-flex">
                    Perp
                  </span>
                )}
                <span
                  className={`hidden rounded border px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider sm:inline-flex ${currentBadge.cls}`}
                >
                  {currentBadge.label}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-y-0.5 group-hover:text-brand" />
              </div>
              <div className="text-[10px] leading-tight text-muted">{current.name}</div>
            </div>
          </button>

          {/* Live price + dense OKX-style metrics */}
          <div className="ml-auto flex items-center gap-3 overflow-x-auto no-scrollbar md:gap-5">
            <div className="text-right">
              <PriceFlash
                value={livePrice}
                format={formatCurrentPrice}
                className="tabular block text-sm font-bold tracking-tight md:text-base"
              />
              <div className="text-[10px] font-medium text-muted">Last Price</div>
            </div>

            {markPrice !== undefined && markPrice > 0 && (
              <div className="hidden text-right sm:block">
                <div className="tabular inline-flex items-center gap-1 rounded border border-cyan/30 bg-cyan/10 px-1.5 py-0.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                  {prefix}
                  {formatPrice(markPrice, current.symbol)}
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-muted">Mark Price</div>
              </div>
            )}

            <div className="hidden h-6 w-px bg-line sm:block" />

            <div className="hidden text-right sm:block">
              <span
                className={`tabular inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold ${
                  up
                    ? 'border-bull/30 bg-bull/15 text-bull'
                    : 'border-bear/30 bg-bear/15 text-bear'
                }`}
              >
                {formatPct(changePct)}
              </span>
              <div className="mt-0.5 text-[10px] font-medium text-muted">24h Change</div>
            </div>

            <div className="hidden text-right md:block">
              <div className="tabular text-xs font-semibold text-white">
                {prefix}
                {formatPrice(high24h, current.symbol)}
              </div>
              <div className="text-[10px] font-medium text-muted">24h High</div>
            </div>

            <div className="hidden text-right md:block">
              <div className="tabular text-xs font-semibold text-white">
                {prefix}
                {formatPrice(low24h, current.symbol)}
              </div>
              <div className="text-[10px] font-medium text-muted">24h Low</div>
            </div>

            <div className="hidden text-right lg:block">
              <div className="tabular text-xs font-semibold text-white">
                {prefix}
                {formatCompact(volume24h)}
              </div>
              <div className="text-[10px] font-medium text-muted">24h Volume</div>
            </div>
          </div>
        </div>

        {/* Compact mobile 24h strip */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-1.5 text-[10px] sm:hidden">
          <div className="flex items-center gap-1.5">
            <span className="text-muted">24h</span>
            <span
              className={`tabular rounded px-1.5 py-0.5 font-semibold ${
                up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
              }`}
            >
              {formatPct(changePct)}
            </span>
            {markPrice !== undefined && markPrice > 0 && (
              <span className="tabular rounded border border-cyan/30 bg-cyan/10 px-1.5 py-0.5 font-semibold text-cyan-600 dark:text-cyan-300">
                Mark {prefix}
                {formatPrice(markPrice, current.symbol)}
              </span>
            )}
          </div>
          <div className="tabular text-muted">
            H{' '}
            <span className="font-semibold text-white">
              {prefix}
              {formatPrice(high24h, current.symbol)}
            </span>
          </div>
          <div className="tabular text-muted">
            L{' '}
            <span className="font-semibold text-white">
              {prefix}
              {formatPrice(low24h, current.symbol)}
            </span>
          </div>
          <div className="tabular text-muted">
            V{' '}
            <span className="font-semibold text-white">
              {prefix}
              {formatCompact(volume24h)}
            </span>
          </div>
        </div>
      </div>

      {/* Pair switcher drawer — solid high-contrast surface without expensive blur in scroll lists */}
      {open && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/55"
            onClick={() => setOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line bg-bg-card shadow-2xl safe-top safe-bottom">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h3 className="font-display text-sm font-bold tracking-tight text-white">
                  Select Market Pair
                </h3>
                <p className="text-[11px] text-muted">
                  {coins.length} {marketLabel ?? 'live markets'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close pair switcher"
                className="rounded-lg border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 border-b border-line px-4 py-2.5">
              <div className="relative flex items-center rounded-lg border border-line bg-bg-input transition-colors focus-within:border-brand">
                <Search className="pointer-events-none ml-3 h-3.5 w-3.5 shrink-0 text-muted" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search symbol, name, or pair..."
                  className="h-9 w-full bg-transparent px-2.5 text-xs text-white placeholder:text-muted focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear pair search"
                    className="mr-2 rounded p-0.5 text-muted hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {availableCategories.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-brand bg-brand text-onBrand'
                          : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-[1.55fr_1fr_0.9fr] gap-2 border-b border-line bg-bg-elevate px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span>Pair</span>
              <span className="text-right">Last Price</span>
              <span className="text-right">24h Change</span>
            </div>

            <div className="thin-scroll flex-1 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted">
                  No pairs match "{query}"
                </div>
              ) : (
                filtered.map((c) => (
                  <DrawerRow
                    key={c.symbol}
                    coin={c}
                    fallbackTicker={prices?.[c.symbol]}
                    active={c.symbol === current.symbol}
                    isFuturesList={isFuturesList}
                    onPick={handleSelect}
                  />
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
});
