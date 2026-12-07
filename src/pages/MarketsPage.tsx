import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Layers,
  Search,
  Sparkles,
  Star,
  StarOff,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AssetClass,
  Coin,
  MarketCategory,
  MarketsFilter,
  SortDir,
  SortKey,
  TickerPrice,
} from '@/types';
import { COINS, COIN_BY_SYMBOL, FUTURES_SYMBOLS, buildSparkline } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, quotePrefix } from '@/utils/format';
import { Sparkline } from '@/components/Sparkline';
import { CoinIcon } from '@/components/CoinIcon';
import { VirtualList } from '@/components/VirtualList';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import { useFavorites } from '@/hooks/useFavorites';
import { useMarketPricesMap, useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

interface MarketsPageProps {
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
  externalQuery?: string;
}

type SubBoard = 'all' | 'gainers' | 'losers' | 'new';

const MARKET_ROW_HEIGHT = 68;
const getCoinKey = (coin: Coin) => coin.symbol;

const FILTERS: MarketsFilter[] = [
  'Favorites',
  'All',
  'Crypto Major',
  'Crypto Minor',
  'Metals & Commodities',
  'Forex',
  'Futures',
];

const SUB_BOARDS: { id: SubBoard; label: string; icon: typeof Layers }[] = [
  { id: 'all', label: 'All', icon: Layers },
  { id: 'gainers', label: 'Top Gainers', icon: TrendingUp },
  { id: 'losers', label: 'Top Losers', icon: TrendingDown },
  { id: 'new', label: 'New Listings', icon: Sparkles },
];

const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  crypto: 'Crypto',
  forex: 'Forex',
  commodity: 'Commodity',
  futures: 'Futures',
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
    return value.toFixed(Math.min(Number(exp) + frac, 10));
  }
  return raw;
}

function formatFeePct(rate: number): string {
  if (!Number.isFinite(rate)) return '—';
  const pct = rate * 100;
  if (pct > 0 && pct < 0.01) return `${pct.toFixed(3)}%`;
  return `${pct.toFixed(2)}%`;
}

function compactHours(hours: string): string {
  if (hours.startsWith('24/7')) return '24/7';
  if (hours.startsWith('24/5')) return '24/5';
  if (hours.startsWith('23/5')) return '23/5';
  return hours;
}

interface MarketRowProps {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  category: MarketCategory;
  assetClass: AssetClass;
  tickSize: number;
  lotSize: number;
  minNotional: number;
  tradingHours: string;
  maxLeverage: number;
  makerFee: number;
  takerFee: number;
  isNewListing?: boolean;
  defaultPrice: number;
  defaultChangePct24h: number;
  defaultHigh24h: number;
  defaultLow24h: number;
  defaultVolume24h: number;
  sparkSeed: number;
  fallbackTicker?: TickerPrice;
  fav: boolean;
  inspected: boolean;
  isFuturesFilter: boolean;
  onSelectSymbol: (symbol: string) => void;
  onToggleFav: (symbol: string) => void;
  onInspectSpecs: (symbol: string) => void;
}

const MarketRow = memo(function MarketRow({
  symbol,
  base,
  quote,
  name,
  category,
  assetClass,
  tickSize,
  lotSize,
  minNotional,
  tradingHours,
  maxLeverage,
  makerFee,
  takerFee,
  isNewListing,
  defaultPrice,
  defaultChangePct24h,
  defaultHigh24h,
  defaultLow24h,
  defaultVolume24h,
  sparkSeed,
  fallbackTicker,
  fav,
  inspected,
  isFuturesFilter,
  onSelectSymbol,
  onToggleFav,
  onInspectSpecs,
}: MarketRowProps) {
  const live = useSymbolPrice(symbol);
  const ticker = live ?? fallbackTicker;
  const price = ticker?.price ?? defaultPrice;
  const changePct24h = ticker?.changePct24h ?? defaultChangePct24h;
  const high24h = ticker?.high24h ?? defaultHigh24h;
  const low24h = ticker?.low24h ?? defaultLow24h;
  const volume24h = ticker?.volume24h ?? defaultVolume24h;

  const up = changePct24h >= 0;
  const prefix = quotePrefix(quote);
  const badge = CATEGORY_BADGE[category];
  const spark = useMemo(() => buildSparkline(sparkSeed, price), [sparkSeed, price]);

  const specsTooltip = `${ASSET_CLASS_LABEL[assetClass]} · Tick ${formatSpecDecimal(tickSize)} · Lot ${formatSpecDecimal(lotSize)} · Min ${prefix}${formatSpecDecimal(minNotional)} · ${tradingHours} · Maker/Taker ${formatFeePct(makerFee)}/${formatFeePct(takerFee)}`;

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
      className={`group grid h-[68px] w-full cursor-pointer grid-cols-[1.65fr_1fr_0.95fr_0.7fr] items-center gap-2 border-b border-line/40 px-3 text-left transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:grid-cols-[1.75fr_0.95fr_0.95fr_0.95fr_0.9fr_0.85fr] md:px-4 ${
        inspected ? 'bg-brand/5' : ''
      }`}
    >
      {/* Name + favorite star + category/leverage/new badges + inline specs */}
      <div className="flex min-w-0 items-center gap-2">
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
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 truncate font-display text-sm font-bold text-white">
            <span className="truncate">
              {base}
              <span className="font-sans text-xs font-normal text-muted">/{quote}</span>
            </span>
            {isNewListing && (
              <span className="shrink-0 rounded border border-emerald-500/35 bg-emerald-500/15 px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-300">
                NEW
              </span>
            )}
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
            <span className="tabular hidden shrink-0 rounded border border-line bg-bg-elevate px-1 py-[1px] text-[9px] font-semibold text-muted sm:inline-flex">
              {maxLeverage}x
            </span>
          </div>
          <div className="flex items-center gap-1.5 truncate text-[10px] text-muted">
            <span className="truncate">{name}</span>
            <span className="hidden truncate text-muted/80 lg:inline">
              · Tick {formatSpecDecimal(tickSize)} · Lot {formatSpecDecimal(lotSize)} · {compactHours(tradingHours)} ·{' '}
              {formatFeePct(makerFee)}/{formatFeePct(takerFee)}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile combined price / volume */}
      <div className="text-right md:hidden">
        <div className="tabular text-xs font-semibold text-white">
          {prefix}
          {formatPrice(price, symbol)}
        </div>
        <div className="tabular text-[10px] text-muted">
          Vol {prefix}
          {formatCompact(volume24h)} · {maxLeverage}x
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
          className={`tabular inline-block min-w-[66px] rounded-md px-2 py-1 text-right text-xs font-semibold ${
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

      {/* Sparkline + Specs button */}
      <div className="flex items-center justify-end gap-1.5">
        <Sparkline data={spark} width={60} height={24} />
        <button
          type="button"
          title={specsTooltip}
          onClick={(e) => {
            e.stopPropagation();
            onInspectSpecs(symbol);
          }}
          aria-label={`Inspect ${base}/${quote} instrument specs`}
          aria-pressed={inspected}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
            inspected
              ? 'border-brand/50 bg-brand/15 text-brand'
              : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white'
          }`}
        >
          <FileText className="h-3 w-3" />
        </button>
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
  const [subBoard, setSubBoard] = useState<SubBoard>('all');
  const [sortKey, setSortKey] = useState<SortKey>('volume24h');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [inspectedSymbol, setInspectedSymbol] = useState<string | null>(null);
  const { has, toggle } = useFavorites();
  const pricesMap = useMarketPricesMap();

  const headerWrapRef = useRef<HTMLDivElement>(null);
  const [layoutMetrics, setLayoutMetrics] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 800,
    headerH: 220,
  }));

  useEffect(() => {
    const updateMetrics = () => {
      setLayoutMetrics({
        vw: window.innerWidth,
        vh: window.innerHeight,
        headerH: headerWrapRef.current?.offsetHeight ?? 220,
      });
    };
    updateMetrics();
    window.addEventListener('resize', updateMetrics);

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined' && headerWrapRef.current) {
      ro = new ResizeObserver(updateMetrics);
      ro.observe(headerWrapRef.current);
    }
    return () => {
      window.removeEventListener('resize', updateMetrics);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (externalQuery !== undefined) {
      setQuery(externalQuery);
    }
  }, [externalQuery]);

  const { rows, gainersCount, losersCount, newListingsCount, categoryMatchCount } = useMemo(() => {
    let list = COINS.map((c) => {
      const tp = pricesMap.get(c.symbol) ?? prices?.[c.symbol];
      const live: Coin = tp
        ? {
            ...c,
            price: tp.price,
            changePct24h: tp.changePct24h,
            high24h: tp.high24h ?? c.high24h,
            low24h: tp.low24h ?? c.low24h,
            volume24h: tp.volume24h ?? c.volume24h,
          }
        : c;
      return { baseCoin: c, live };
    });

    if (filter === 'Favorites') {
      list = list.filter((item) => has(item.baseCoin.symbol));
    } else if (filter === 'Futures') {
      list = list.filter(
        (item) => item.baseCoin.category === 'Futures' || FUTURES_SYMBOLS.has(item.baseCoin.symbol),
      );
    } else if (filter !== 'All') {
      list = list.filter((item) => item.baseCoin.category === filter);
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        ({ baseCoin: c }) =>
          c.base.toLowerCase().includes(q) ||
          c.quote.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.assetClass.toLowerCase().includes(q) ||
          `${c.base}/${c.quote}`.toLowerCase().includes(q),
      );
    }

    let upCount = 0;
    let downCount = 0;
    let newCount = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].live.changePct24h >= 0) upCount++;
      else downCount++;
      if (list[i].baseCoin.isNewListing) newCount++;
    }
    const baseMatchCount = list.length;

    if (subBoard === 'gainers') {
      list = list.filter((item) => item.live.changePct24h >= 0);
    } else if (subBoard === 'losers') {
      list = list.filter((item) => item.live.changePct24h < 0);
    } else if (subBoard === 'new') {
      list = list.filter((item) => item.baseCoin.isNewListing);
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === 'price') return (a.live.price - b.live.price) * dir;
      if (sortKey === 'changePct24h') return (a.live.changePct24h - b.live.changePct24h) * dir;
      return (a.live.volume24h - b.live.volume24h) * dir;
    });

    const orderedCoins: Coin[] = new Array(list.length);
    for (let i = 0; i < list.length; i++) {
      orderedCoins[i] = list[i].baseCoin;
    }

    return {
      rows: orderedCoins,
      gainersCount: upCount,
      losersCount: downCount,
      newListingsCount: newCount,
      categoryMatchCount: baseMatchCount,
    };
  }, [pricesMap, prices, filter, subBoard, query, sortKey, sortDir, has]);

  const inspectedCoin = useMemo(
    () => (inspectedSymbol ? (COIN_BY_SYMBOL[inspectedSymbol] ?? null) : null),
    [inspectedSymbol],
  );

  const listHeight = useMemo(() => {
    if (rows.length === 0) return 196;
    const isDesktop = layoutMetrics.vw >= 768;
    const reservedTop = (isDesktop ? 64 : 16) + layoutMetrics.headerH + 44;
    const reservedBottom = isDesktop ? 36 : 96;
    const maxAvailable = Math.max(
      isDesktop ? 340 : 260,
      layoutMetrics.vh - reservedTop - reservedBottom,
    );
    const maxListHeight = Math.min(
      maxAvailable,
      Math.round(layoutMetrics.vh * (isDesktop ? 0.72 : 0.64)),
    );
    return Math.min(rows.length * MARKET_ROW_HEIGHT, maxListHeight);
  }, [rows.length, layoutMetrics]);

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

  const handleSelectSubBoard = useCallback((next: SubBoard) => {
    setSubBoard(next);
    if (next === 'gainers') {
      setSortKey('changePct24h');
      setSortDir('desc');
    } else if (next === 'losers') {
      setSortKey('changePct24h');
      setSortDir('asc');
    } else if (next === 'all') {
      setSortKey('volume24h');
      setSortDir('desc');
    }
  }, []);

  const handleSelectSymbol = useCallback(
    (symbol: string) => {
      const baseCoin = COIN_BY_SYMBOL[symbol];
      if (!baseCoin) return;
      const tp = marketStore.getSymbolPrice(symbol) ?? prices?.[symbol];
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

  const handleInspectSpecs = useCallback((symbol: string) => {
    setInspectedSymbol((prev) => (prev === symbol ? null : symbol));
  }, []);

  const renderMarketRow = useCallback(
    (coin: Coin) => (
      <MarketRow
        symbol={coin.symbol}
        base={coin.base}
        quote={coin.quote}
        name={coin.name}
        category={coin.category}
        assetClass={coin.assetClass}
        tickSize={coin.tickSize}
        lotSize={coin.lotSize}
        minNotional={coin.minNotional}
        tradingHours={coin.tradingHours}
        maxLeverage={coin.maxLeverage}
        makerFee={coin.makerFee}
        takerFee={coin.takerFee}
        isNewListing={coin.isNewListing}
        defaultPrice={coin.price}
        defaultChangePct24h={coin.changePct24h}
        defaultHigh24h={coin.high24h}
        defaultLow24h={coin.low24h}
        defaultVolume24h={coin.volume24h}
        sparkSeed={coin.sparkSeed}
        fallbackTicker={prices?.[coin.symbol]}
        fav={has(coin.symbol)}
        inspected={inspectedSymbol === coin.symbol}
        isFuturesFilter={filter === 'Futures'}
        onSelectSymbol={handleSelectSymbol}
        onToggleFav={toggle}
        onInspectSpecs={handleInspectSpecs}
      />
    ),
    [prices, has, inspectedSymbol, filter, handleSelectSymbol, toggle, handleInspectSpecs],
  );

  const emptyState = useMemo(
    () => (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
        <StarOff className="h-6 w-6 text-brand/70" />
        <div className="font-display text-sm font-semibold text-white">No markets found</div>
        <div className="text-xs">Try a different category, sub-board, or search term.</div>
      </div>
    ),
    [],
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
      <div ref={headerWrapRef} className="space-y-3">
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
            <StreamStatusBadge compact className="md:hidden" />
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
              placeholder="Search symbol, name, asset class, or pair"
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

        {/* Sub-board Discovery Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {SUB_BOARDS.map((board) => {
              const Icon = board.icon;
              const active = subBoard === board.id;
              const count =
                board.id === 'all'
                  ? categoryMatchCount
                  : board.id === 'gainers'
                    ? gainersCount
                    : board.id === 'losers'
                      ? losersCount
                      : newListingsCount;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => handleSelectSubBoard(board.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-brand/50 bg-brand/15 text-brand'
                      : 'border-line bg-bg-card text-muted hover:border-brand/40 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{board.label}</span>
                  <span
                    className={`tabular rounded-full px-1.5 py-[1px] text-[10px] ${
                      active ? 'bg-brand/20 text-brand' : 'bg-bg-elevate text-muted'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="hidden items-center gap-1.5 text-[11px] text-muted md:flex">
            <FileText className="h-3.5 w-3.5 text-brand" />
            <span>Click the spec icon on any row to expand full instrument specs</span>
          </div>
        </div>

        {/* Expandable Instrument Specs Strip (auto-measured by ResizeObserver) */}
        {inspectedCoin && (
          <div className="rounded-xl border border-brand/35 bg-bg-card p-3 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2">
              <div className="flex items-center gap-2">
                <CoinIcon base={inspectedCoin.base} size={22} />
                <span className="font-display text-sm font-bold text-white">
                  {inspectedCoin.base}/{inspectedCoin.quote}
                </span>
                <span className="text-xs text-muted">{inspectedCoin.name}</span>
                <span
                  className={`rounded border px-1.5 py-[1px] text-[10px] font-bold uppercase tracking-wider ${
                    CATEGORY_BADGE[inspectedCoin.category].cls
                  }`}
                >
                  {ASSET_CLASS_LABEL[inspectedCoin.assetClass]} · {inspectedCoin.category}
                </span>
                {inspectedCoin.isNewListing && (
                  <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-[1px] text-[10px] font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-300">
                    NEW
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectSymbol(inspectedCoin.symbol)}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-onBrand transition-opacity hover:opacity-95"
                >
                  Trade {inspectedCoin.base}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setInspectedSymbol(null)}
                  aria-label="Close instrument specs strip"
                  className="rounded-lg border border-line bg-bg-elevate p-1 text-muted transition-colors hover:border-brand/50 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Tick Size</div>
                <div className="tabular mt-0.5 font-semibold text-white">
                  {formatSpecDecimal(inspectedCoin.tickSize)} {inspectedCoin.quote}
                </div>
              </div>
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Lot Size</div>
                <div className="tabular mt-0.5 font-semibold text-white">
                  {formatSpecDecimal(inspectedCoin.lotSize)} {inspectedCoin.base}
                </div>
              </div>
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Min Notional</div>
                <div className="tabular mt-0.5 font-semibold text-white">
                  {quotePrefix(inspectedCoin.quote)}
                  {formatSpecDecimal(inspectedCoin.minNotional)} {inspectedCoin.quote}
                </div>
              </div>
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Max Leverage</div>
                <div className="tabular mt-0.5 font-semibold text-brand">
                  {inspectedCoin.maxLeverage}x
                </div>
              </div>
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-muted">Maker / Taker Fee</div>
                <div className="tabular mt-0.5 font-semibold text-white">
                  {formatFeePct(inspectedCoin.makerFee)} / {formatFeePct(inspectedCoin.takerFee)}
                </div>
              </div>
              <div className="rounded-lg border border-line/70 bg-bg-elevate px-2.5 py-1.5">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted">
                  <Clock className="h-2.5 w-2.5 text-brand" />
                  Trading Hours
                </div>
                <div className="mt-0.5 truncate font-semibold text-white" title={inspectedCoin.tradingHours}>
                  {inspectedCoin.tradingHours}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-bg-card shadow-card">
        {/* Header row */}
        <div className="grid grid-cols-[1.65fr_1fr_0.95fr_0.7fr] items-center gap-2 border-b border-line bg-bg-elevate px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid-cols-[1.75fr_0.95fr_0.95fr_0.95fr_0.9fr_0.85fr] md:px-4">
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
          <div className="text-right">Trend / Specs</div>
        </div>

        {/* Virtualized rows — GPU translate3d + cell-level useSymbolPrice */}
        <VirtualList<Coin>
          items={rows}
          itemHeight={MARKET_ROW_HEIGHT}
          height={listHeight}
          overscan={6}
          getKey={getCoinKey}
          renderItem={renderMarketRow}
          emptyState={emptyState}
        />
      </div>
    </div>
  );
});
