import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  FileText,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { AssetClass, Coin, MarketCategory, TickerPrice } from '@/types';
import { COINS } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, quotePrefix } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { PriceFlash } from '@/components/PriceFlash';
import { useFavorites } from '@/hooks/useFavorites';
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

const ASSET_CLASS_META: Record<AssetClass, { label: string; cls: string }> = {
  crypto: {
    label: 'Crypto',
    cls: 'border-brand/30 bg-brand/10 text-brand',
  },
  forex: {
    label: 'Forex',
    cls: 'border-cyan/35 bg-cyan/10 text-cyan-600 dark:text-cyan-300',
  },
  commodity: {
    label: 'Commodity',
    cls: 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  },
  futures: {
    label: 'Futures',
    cls: 'border-brand/35 bg-brand/10 text-brand',
  },
};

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

function formatSpecDecimal(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1000) return value.toLocaleString('en-US');
  if (value >= 1) return String(value);
  const raw = value.toString().toLowerCase();
  if (raw.includes('e-')) {
    const [coeff, exp] = raw.split('e-');
    const frac = coeff.includes('.') ? coeff.split('.')[1].length : 0;
    const decimals = Math.min(Number(exp) + frac, 10);
    return value.toFixed(decimals);
  }
  return raw;
}

function formatFeePct(rate: number): string {
  if (!Number.isFinite(rate)) return '—';
  const pct = rate * 100;
  if (pct > 0 && pct < 0.01) return `${pct.toFixed(3)}%`;
  return `${pct.toFixed(2)}%`;
}

function compactTradingHours(hours: string): string {
  if (hours.startsWith('24/7')) return '24/7';
  if (hours.startsWith('24/5')) return '24/5 FX';
  if (hours.startsWith('23/5')) return '23/5 CME';
  return hours;
}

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
  fav: boolean;
  isFuturesList: boolean;
  onPick: (coin: Coin) => void;
  onToggleFav: (symbol: string) => void;
}

const DrawerRow = memo(function DrawerRow({
  coin,
  fallbackTicker,
  active,
  fav,
  isFuturesList,
  onPick,
  onToggleFav,
}: DrawerRowProps) {
  const liveTp = useSymbolPrice(coin.symbol);
  const tp = liveTp ?? fallbackTicker;
  const livePrice = tp?.price ?? coin.price;
  const changePct24h = tp?.changePct24h ?? coin.changePct24h;
  const up = changePct24h >= 0;
  const prefix = quotePrefix(coin.quote);
  const badge = CATEGORY_BADGE[coin.category];

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPick(coin)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPick(coin);
        }
      }}
      className={`grid w-full cursor-pointer grid-cols-[1.65fr_0.95fr_0.85fr] items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
        active ? 'border border-brand/40 bg-brand/10' : 'border border-transparent'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav(coin.symbol);
          }}
          aria-label={fav ? `Remove ${coin.symbol} from favorites` : `Add ${coin.symbol} to favorites`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg-elevate hover:text-white"
        >
          <Star className={`h-3.5 w-3.5 ${fav ? 'fill-brand text-brand' : 'text-muted'}`} />
        </button>
        <CoinIcon base={coin.base} size={26} />
        <div className="min-w-0">
          <div className="flex items-center gap-1 truncate font-display text-xs font-bold text-white">
            <span className="truncate">
              {coin.base}
              <span className="font-sans text-[11px] font-normal text-muted">/{coin.quote}</span>
            </span>
            {coin.isNewListing && (
              <span className="shrink-0 rounded border border-emerald-500/35 bg-emerald-500/15 px-1 py-[1px] text-[8px] font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-300">
                NEW
              </span>
            )}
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
            <span className="tabular hidden shrink-0 rounded border border-line bg-bg-elevate px-1 py-[1px] text-[9px] font-semibold text-muted sm:inline-flex">
              {coin.maxLeverage}x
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
    </div>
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
  const [specsOpen, setSpecsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DrawerCategoryFilter>('All');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [newListingsOnly, setNewListingsOnly] = useState(false);
  const { has: isFavorite, toggle: toggleFavorite } = useFavorites();
  const rootRef = useRef<HTMLDivElement>(null);

  const isFuturesList = useMemo(() => coins.some((c) => c.category === 'Futures'), [coins]);

  const availableCategories = useMemo<DrawerCategoryFilter[]>(() => {
    const present = new Set(coins.map((c) => c.category));
    return ['All', ...ALL_CATEGORIES.filter((cat) => present.has(cat))];
  }, [coins]);

  const hasNewListings = useMemo(() => coins.some((c) => c.isNewListing), [coins]);

  useEffect(() => {
    if (!availableCategories.includes(categoryFilter)) {
      setCategoryFilter('All');
    }
  }, [availableCategories, categoryFilter]);

  useEffect(() => {
    if (!specsOpen && !open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpecsOpen(false);
        setOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (specsOpen && rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setSpecsOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [specsOpen, open]);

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
  const assetClassMeta = ASSET_CLASS_META[current.assetClass];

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
        if (favoritesOnly && !isFavorite(c.symbol)) return false;
        if (newListingsOnly && !c.isNewListing) return false;
        return (
          !q ||
          c.base.toLowerCase().includes(q) ||
          c.quote.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.assetClass.toLowerCase().includes(q) ||
          `${c.base}/${c.quote}`.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const volA = marketStore.getSymbolPrice(a.symbol)?.volume24h ?? a.volume24h;
        const volB = marketStore.getSymbolPrice(b.symbol)?.volume24h ?? b.volume24h;
        return volB - volA;
      });
  }, [open, coins, query, categoryFilter, favoritesOnly, newListingsOnly, isFavorite]);

  const handleSelect = useCallback(
    (coin: Coin) => {
      onSelect(coin);
      setOpen(false);
      setSpecsOpen(false);
      setQuery('');
    },
    [onSelect],
  );

  return (
    <div ref={rootRef} className="relative">
      <div className="relative overflow-hidden rounded-xl border border-line bg-bg-card px-3 py-2 shadow-card md:px-4 md:py-2.5">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSpecsOpen(false);
              setOpen(true);
            }}
            className="group flex shrink-0 items-center gap-2.5 rounded-lg border border-line bg-bg-elevate px-2.5 py-1.5 transition-colors hover:border-brand/50 hover:bg-bg-hover active:scale-[0.98]"
          >
            <CoinIcon base={current.base} size={30} />
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-sm font-bold tracking-tight text-white md:text-base">
                  {current.base}
                  <span className="font-sans text-xs font-medium text-muted">/{current.quote}</span>
                </span>
                {current.isNewListing && (
                  <span className="hidden rounded border border-emerald-500/35 bg-emerald-500/15 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-300 sm:inline-flex">
                    NEW
                  </span>
                )}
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

        {/* Instrument metadata pills + Contract Specs trigger */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-1.5 text-[10px]">
          <span
            className={`inline-flex items-center rounded border px-1.5 py-0.5 font-semibold uppercase tracking-wider ${assetClassMeta.cls}`}
          >
            {assetClassMeta.label}
          </span>
          <span className="tabular inline-flex items-center rounded border border-line bg-bg-elevate px-1.5 py-0.5 font-semibold text-white">
            Max {current.maxLeverage}x
          </span>
          <span className="tabular hidden items-center rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-muted sm:inline-flex">
            Tick <strong className="ml-1 font-semibold text-white">{formatSpecDecimal(current.tickSize)}</strong>
          </span>
          <span className="tabular hidden items-center rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-muted sm:inline-flex">
            Lot <strong className="ml-1 font-semibold text-white">{formatSpecDecimal(current.lotSize)}</strong>
          </span>
          <span className="tabular hidden items-center rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-muted md:inline-flex">
            Min <strong className="ml-1 font-semibold text-white">{prefix}{formatSpecDecimal(current.minNotional)}</strong>
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-muted">
            <Clock className="h-2.5 w-2.5 text-brand" />
            <span className="font-medium text-white">{compactTradingHours(current.tradingHours)}</span>
          </span>
          <span className="tabular hidden items-center rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-muted lg:inline-flex">
            Fee{' '}
            <strong className="ml-1 font-semibold text-white">
              {formatFeePct(current.makerFee)}/{formatFeePct(current.takerFee)}
            </strong>
          </span>

          <button
            type="button"
            onClick={() => setSpecsOpen((v) => !v)}
            aria-expanded={specsOpen}
            aria-label="Toggle contract specifications"
            className={`ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              specsOpen
                ? 'border-brand/50 bg-brand/15 text-brand'
                : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
            }`}
          >
            <FileText className="h-3 w-3" />
            Contract Specs
            <ChevronDown
              className={`h-3 w-3 transition-transform duration-150 ${specsOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Compact mobile 24h strip */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-1.5 text-[10px] sm:hidden">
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

      {/* Expandable Contract Specs Popover (anchored outside overflow-hidden card) */}
      {specsOpen && (
        <div
          role="dialog"
          aria-label={`${current.base}/${current.quote} Contract Specifications`}
          className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-line bg-bg-card p-3.5 shadow-2xl sm:left-auto sm:w-[440px]"
        >
          <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs font-bold text-white">
                  {current.base}/{current.quote} Contract Specs
                </span>
                <span
                  className={`rounded border px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider ${assetClassMeta.cls}`}
                >
                  {assetClassMeta.label}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {current.name} · {current.category}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSpecsOpen(false)}
              aria-label="Close contract specifications"
              className="rounded-lg border border-line bg-bg-elevate p-1 text-muted transition-colors hover:border-brand/50 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Asset Class</div>
              <div className="mt-0.5 font-semibold text-white">{assetClassMeta.label}</div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Max Leverage</div>
              <div className="tabular mt-0.5 font-semibold text-brand">{current.maxLeverage}x</div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Tick Size</div>
              <div className="tabular mt-0.5 font-semibold text-white">
                {formatSpecDecimal(current.tickSize)} {current.quote}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Lot Size</div>
              <div className="tabular mt-0.5 font-semibold text-white">
                {formatSpecDecimal(current.lotSize)} {current.base}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Min Notional</div>
              <div className="tabular mt-0.5 font-semibold text-white">
                {prefix}
                {formatSpecDecimal(current.minNotional)} {current.quote}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Maker / Taker Fee</div>
              <div className="tabular mt-0.5 font-semibold text-white">
                {formatFeePct(current.makerFee)} / {formatFeePct(current.takerFee)}
              </div>
            </div>
            <div className="col-span-2 rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted">Trading Hours</div>
              <div className="mt-0.5 font-semibold text-white">{current.tradingHours}</div>
            </div>
            {current.fundingRate !== undefined && (
              <div className="col-span-2 flex items-center justify-between rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <span className="text-[10px] uppercase tracking-wider text-muted">
                  Indicative 8h Funding Rate
                </span>
                <span
                  className={`tabular font-semibold ${
                    current.fundingRate >= 0 ? 'text-bull' : 'text-bear'
                  }`}
                >
                  {current.fundingRate >= 0 ? '+' : ''}
                  {(current.fundingRate * 100).toFixed(4)}%
                </span>
              </div>
            )}
          </div>
        </div>
      )}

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
                  {filtered.length} of {coins.length} {marketLabel ?? 'live markets'}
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
                  placeholder="Search symbol, name, asset class, or pair..."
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

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((v) => !v)}
                  aria-pressed={favoritesOnly}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    favoritesOnly
                      ? 'border-brand/50 bg-brand/15 text-brand'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
                  }`}
                >
                  <Star className={`h-3 w-3 ${favoritesOnly ? 'fill-brand text-brand' : ''}`} />
                  Favorites
                </button>
                {hasNewListings && (
                  <button
                    type="button"
                    onClick={() => setNewListingsOnly((v) => !v)}
                    aria-pressed={newListingsOnly}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      newListingsOnly
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300'
                        : 'border-line bg-bg-elevate text-muted hover:border-emerald-500/40 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    New Listings
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[1.65fr_0.95fr_0.85fr] gap-2 border-b border-line bg-bg-elevate px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span className="pl-7">Pair</span>
              <span className="text-right">Last Price</span>
              <span className="text-right">24h Change</span>
            </div>

            <div className="thin-scroll flex-1 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted">
                  {query
                    ? `No pairs match "${query}"`
                    : favoritesOnly
                      ? 'No favorite pairs yet. Star any pair to pin it here.'
                      : 'No pairs match the active filters.'}
                </div>
              ) : (
                filtered.map((c) => (
                  <DrawerRow
                    key={c.symbol}
                    coin={c}
                    fallbackTicker={prices?.[c.symbol]}
                    active={c.symbol === current.symbol}
                    fav={isFavorite(c.symbol)}
                    isFuturesList={isFuturesList}
                    onPick={handleSelect}
                    onToggleFav={toggleFavorite}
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
