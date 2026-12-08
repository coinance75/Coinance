import { memo, useCallback, useMemo, useState } from 'react';
import { ArrowUpRight, BarChart3, Flame, TrendingDown, TrendingUp } from 'lucide-react';
import type { Coin, MarketCategory, MarketMoverTab, TickerPrice } from '@/types';
import { COINS, COIN_BY_SYMBOL, FUTURES_SYMBOLS, buildSparkline } from '@/data/coins';
import { formatCompact, formatPct, formatPrice, hotScore, quotePrefix } from '@/utils/format';
import { Sparkline } from '@/components/Sparkline';
import { CoinIcon } from '@/components/CoinIcon';
import { useMarketPricesMap, useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

interface MarketMoversProps {
  prices?: Record<string, TickerPrice>;
  onSelect?: (coin: Coin) => void;
}

type CategoryGroup = 'All' | 'Crypto' | 'Metals & Forex' | 'Futures';

const CATEGORY_GROUPS: CategoryGroup[] = ['All', 'Crypto', 'Metals & Forex', 'Futures'];

const TABS: { id: MarketMoverTab; label: string; icon: typeof Flame }[] = [
  { id: 'hot', label: 'Hot', icon: Flame },
  { id: 'gainers', label: 'Top Gainers', icon: TrendingUp },
  { id: 'losers', label: 'Top Losers', icon: TrendingDown },
  { id: 'volume', label: 'Value Leaders', icon: BarChart3 },
];

const CATEGORY_BADGE: Record<MarketCategory, { label: string; cls: string }> = {
  'Crypto Major': {
    label: 'Major',
    cls: 'border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E]',
  },
  'Crypto Minor': {
    label: 'Minor',
    cls: 'border-line bg-bg-elevate text-muted dark:border-[#22252C] dark:bg-[#17191E]',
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
    cls: 'border-brand/30 bg-brand/10 text-brand dark:border-[#B8FF00]/35 dark:bg-[#B8FF00]/10 dark:text-[#B8FF00]',
  },
};

function matchesGroup(coin: Coin, group: CategoryGroup): boolean {
  switch (group) {
    case 'All':
      return true;
    case 'Crypto':
      return coin.category === 'Crypto Major' || coin.category === 'Crypto Minor';
    case 'Metals & Forex':
      return coin.category === 'Metals & Commodities' || coin.category === 'Forex';
    case 'Futures':
      return coin.category === 'Futures' || FUTURES_SYMBOLS.has(coin.symbol);
  }
}

function moversFor(
  tab: MarketMoverTab,
  group: CategoryGroup,
  pricesMap: Map<string, TickerPrice>,
  prices?: Record<string, TickerPrice>,
): Coin[] {
  const scored = COINS.filter((c) => matchesGroup(c, group)).map((c) => {
    const tp = pricesMap.get(c.symbol) ?? prices?.[c.symbol];
    const enriched: Coin = tp
      ? {
          ...c,
          price: tp.price,
          changePct24h: tp.changePct24h,
          high24h: tp.high24h ?? c.high24h,
          low24h: tp.low24h ?? c.low24h,
          volume24h: tp.volume24h ?? c.volume24h,
        }
      : c;
    return { baseCoin: c, enriched };
  });

  switch (tab) {
    case 'hot':
      scored.sort((a, b) => hotScore(b.enriched) - hotScore(a.enriched));
      break;
    case 'gainers':
      scored.sort((a, b) => b.enriched.changePct24h - a.enriched.changePct24h);
      break;
    case 'losers':
      scored.sort((a, b) => a.enriched.changePct24h - b.enriched.changePct24h);
      break;
    case 'volume':
      scored.sort((a, b) => b.enriched.volume24h - a.enriched.volume24h);
      break;
  }

  return scored.slice(0, 8).map((entry) => entry.baseCoin);
}

interface MoverRowItemProps {
  symbol: string;
  base: string;
  quote: string;
  category: MarketCategory;
  defaultPrice: number;
  defaultChangePct24h: number;
  defaultHigh24h: number;
  defaultLow24h: number;
  defaultVolume24h: number;
  sparkSeed: number;
  fallbackTicker?: TickerPrice;
  onSelectSymbol?: (symbol: string) => void;
}

const MoverRowItem = memo(function MoverRowItem({
  symbol,
  base,
  quote,
  category,
  defaultPrice,
  defaultChangePct24h,
  defaultHigh24h,
  defaultLow24h,
  defaultVolume24h,
  sparkSeed,
  fallbackTicker,
  onSelectSymbol,
}: MoverRowItemProps) {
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

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectSymbol?.(symbol)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectSymbol?.(symbol);
        }
      }}
      className="group grid w-full cursor-pointer grid-cols-[1.5fr_1fr_0.9fr] items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:grid-cols-[1.55fr_1fr_1fr_1fr_0.8fr_0.7fr]"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <CoinIcon base={base} size={30} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate font-display text-sm font-bold text-white">
            <span className="truncate">
              {base}
              <span className="font-sans text-xs font-normal text-muted">/{quote}</span>
            </span>
            <span
              className={`hidden shrink-0 rounded border px-1 py-[1px] text-[9px] font-bold uppercase tracking-wider sm:inline-flex ${badge.cls}`}
            >
              {badge.label}
            </span>
          </div>
          <div className="tabular truncate text-xs text-muted">
            {prefix}
            {formatPrice(price, symbol)}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <span
          className={`tabular rounded-md px-2 py-1 text-xs font-semibold ${
            up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
          }`}
        >
          {formatPct(changePct24h)}
        </span>
      </div>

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

      <div className="hidden text-right tabular text-xs text-muted md:block">
        {prefix}
        {formatCompact(volume24h)}
      </div>

      <div className="hidden justify-end md:flex">
        <Sparkline
          data={spark}
          width={74}
          height={26}
          stroke={up ? '#00C076' : '#F6465D'}
          fill={up ? 'rgba(0, 192, 118, 0.16)' : 'rgba(246, 70, 93, 0.16)'}
        />
      </div>

      <div className="flex justify-end">
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-elevate px-3 py-1 text-xs font-semibold text-white transition-colors group-hover:border-transparent group-hover:bg-brand group-hover:text-onBrand dark:border-[#22252C] dark:bg-[#17191E]">
          Trade{' '}
          <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </div>
  );
});

export const MarketMovers = memo(function MarketMovers({ prices, onSelect }: MarketMoversProps) {
  const [tab, setTab] = useState<MarketMoverTab>('hot');
  const [group, setGroup] = useState<CategoryGroup>('All');
  const pricesMap = useMarketPricesMap();
  const rows = useMemo(
    () => moversFor(tab, group, pricesMap, prices),
    [tab, group, pricesMap, prices],
  );

  const handleSelectSymbol = useCallback(
    (symbol: string) => {
      if (!onSelect) return;
      const baseCoin = COIN_BY_SYMBOL[symbol];
      if (!baseCoin) return;
      const tp = marketStore.getSymbolPrice(symbol) ?? prices?.[symbol];
      onSelect(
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
    [onSelect, prices],
  );

  return (
    <section className="relative overflow-hidden rounded-2xl border border-line bg-bg-card p-4 dark:border-[#22252C] dark:bg-[#121316] md:p-5">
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
          <p className="mt-0.5 text-xs text-muted">
            Multi-asset leaderboard across Crypto, Metals, Forex &amp; Perps
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-line bg-bg-base p-1 dark:border-[#22252C] dark:bg-[#0A0B0D] no-scrollbar">
          {TABS.map((t) => {
            const active = tab === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand text-onBrand'
                    : 'text-muted hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category quick-filter chips */}
      <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {CATEGORY_GROUPS.map((g) => {
          const active = group === g;
          return (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'border-brand/40 bg-brand/10 text-brand dark:border-[#B8FF00]/45 dark:bg-[#B8FF00]/10 dark:text-[#B8FF00]'
                  : 'border-line bg-bg-elevate text-muted hover:text-white dark:border-[#22252C] dark:bg-[#17191E]'
              }`}
            >
              {g}
            </button>
          );
        })}
      </div>

      {/* Column headers */}
      <div className="mt-3 grid grid-cols-[1.5fr_1fr_0.9fr] items-center gap-2 border-b border-line px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] md:grid-cols-[1.55fr_1fr_1fr_1fr_0.8fr_0.7fr]">
        <div>Pair</div>
        <div className="text-right">24h Change</div>
        <div className="hidden text-right md:block">24h High / Low</div>
        <div className="hidden text-right md:block">24h Volume</div>
        <div className="hidden text-right md:block">Chart</div>
        <div className="text-right">Trade</div>
      </div>

      {/* Rows — no AnimatePresence / motion re-mount thrashing */}
      <div className="divide-y divide-line/60 dark:divide-[#22252C]">
        {rows.map((coin) => (
          <MoverRowItem
            key={coin.symbol}
            symbol={coin.symbol}
            base={coin.base}
            quote={coin.quote}
            category={coin.category}
            defaultPrice={coin.price}
            defaultChangePct24h={coin.changePct24h}
            defaultHigh24h={coin.high24h}
            defaultLow24h={coin.low24h}
            defaultVolume24h={coin.volume24h}
            sparkSeed={coin.sparkSeed}
            fallbackTicker={prices?.[coin.symbol]}
            onSelectSymbol={onSelect ? handleSelectSymbol : undefined}
          />
        ))}
      </div>
    </section>
  );
});
