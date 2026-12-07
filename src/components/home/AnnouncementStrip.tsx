import { memo, useEffect, useMemo, useState } from 'react';
import { Megaphone, Sparkles, ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Coin, Page, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL, buildSparkline } from '@/data/coins';
import { formatPct, formatPrice } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { Sparkline } from '@/components/Sparkline';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import { useSymbolPrice } from '@/hooks/useMarketStore';

interface AnnouncementStripProps {
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
  onNavigate: (p: Page) => void;
}

const ANNOUNCEMENTS = [
  'Live Binance WebSocket tickers & real-time candlestick charts active across all 26 pairs.',
  'Perpetual Futures up to 125x leverage with Copy Trading now live on Coinance.',
  'Instant zero-fee internal transfers between Funding, Spot, and Futures wallets.',
];

const FEATURED_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'PEPEUSDT'];

const LISTING_BADGES = [
  { symbol: 'SOLUSDT', tag: 'Hot Mover', subtitle: 'Layer-1 Ecosystem' },
  { symbol: 'PEPEUSDT', tag: 'Meme Rally', subtitle: 'High Liquidity Spot' },
  { symbol: 'TAOUSDT', tag: 'AI Spotlight', subtitle: 'Decentralized AI' },
  { symbol: 'INJUSDT', tag: 'Perp Active', subtitle: 'Up to 125x Futures' },
];

const ListingBadgeCard = memo(function ListingBadgeCard({
  item,
  fallbackTicker,
  onSelectCoin,
}: {
  item: (typeof LISTING_BADGES)[number];
  fallbackTicker?: TickerPrice;
  onSelectCoin: (coin: Coin) => void;
}) {
  const coin = COIN_BY_SYMBOL[item.symbol];
  const liveTp = useSymbolPrice(item.symbol);
  if (!coin) return null;
  const tp = liveTp ?? fallbackTicker;
  const pct = tp?.changePct24h ?? coin.changePct24h;
  const up = pct >= 0;

  return (
    <Glass3DTilt
      maxTilt={6}
      scaleOnHover={1.02}
      glare
      className="rounded-2xl"
      innerClassName="rounded-2xl h-full"
    >
      <button
        type="button"
        onClick={() => onSelectCoin(coin)}
        className="glass-panel glass-shimmer group relative flex h-full w-full items-center justify-between rounded-2xl p-3.5 text-left transition-all hover:border-brand/50 active:scale-[0.99]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full bg-brand/15 opacity-0 blur-xl transition-opacity group-hover:opacity-100"
        />
        <div className="relative min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
            <Sparkles className="h-2.5 w-2.5" /> {item.tag}
          </span>
          <div className="font-display mt-1.5 truncate text-sm font-bold text-white">
            {coin.base}
            <span className="font-sans text-xs font-normal text-muted">/USDT</span>
          </div>
          <div className="truncate text-[11px] text-muted">{item.subtitle}</div>
        </div>
        <div className="relative flex flex-col items-end gap-1.5 pl-2">
          <CoinIcon base={coin.base} size={32} />
          <span
            className={`tabular rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
              up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
            }`}
          >
            {formatPct(pct)}
          </span>
        </div>
      </button>
    </Glass3DTilt>
  );
});

const FeaturedSpotlightCard = memo(function FeaturedSpotlightCard({
  symbol,
  fallbackTicker,
  onSelectCoin,
}: {
  symbol: string;
  fallbackTicker?: TickerPrice;
  onSelectCoin: (coin: Coin) => void;
}) {
  const baseCoin = COIN_BY_SYMBOL[symbol];
  const liveTp = useSymbolPrice(symbol);
  const tp = liveTp ?? fallbackTicker;
  const price = tp?.price ?? baseCoin?.price ?? 0;
  const changePct24h = tp?.changePct24h ?? baseCoin?.changePct24h ?? 0;
  const spark = useMemo(
    () => (baseCoin ? buildSparkline(baseCoin.sparkSeed, price) : []),
    [baseCoin, price],
  );

  if (!baseCoin) return null;
  const up = changePct24h >= 0;

  return (
    <Glass3DTilt
      maxTilt={6}
      scaleOnHover={1.02}
      glare
      className="rounded-2xl"
      innerClassName="rounded-2xl h-full"
    >
      <button
        type="button"
        onClick={() => onSelectCoin({ ...baseCoin, price, changePct24h })}
        className="glass-panel-elevated glass-shimmer group relative flex h-full w-full flex-col justify-between rounded-2xl p-4 text-left transition-all hover:border-brand/50 active:scale-[0.99]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CoinIcon base={baseCoin.base} size={28} />
            <span className="font-display truncate text-xs font-bold text-white">
              {baseCoin.base}
              <span className="font-sans font-normal text-muted">/USDT</span>
            </span>
          </div>
          <Sparkline data={spark} width={64} height={26} />
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="tabular text-base font-bold text-white">${formatPrice(price)}</span>
          <span
            className={`tabular rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
              up ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
            }`}
          >
            {formatPct(changePct24h)}
          </span>
        </div>
      </button>
    </Glass3DTilt>
  );
});

export function AnnouncementStrip({ prices, onSelectCoin, onNavigate }: AnnouncementStripProps) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      setIdx((i) => (i + 1) % ANNOUNCEMENTS.length);
    }, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="space-y-4">
      {/* Listing / Promo Spotlight Tiles */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
        {LISTING_BADGES.map((item) => (
          <ListingBadgeCard
            key={item.symbol}
            item={item}
            fallbackTicker={prices?.[item.symbol]}
            onSelectCoin={onSelectCoin}
          />
        ))}
      </div>

      {/* Announcement Bar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-brand/25 bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand">
            <Megaphone className="h-3.5 w-3.5" /> Announcement
          </span>
          <div className="min-w-0 flex-1 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.span
                key={idx}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="block truncate text-xs text-muted md:text-sm"
              >
                {ANNOUNCEMENTS[idx]}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('markets')}
          className="group flex shrink-0 items-center gap-1 text-xs font-semibold text-brand transition-colors hover:text-brand-400"
        >
          Explore Markets{' '}
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </button>
      </div>

      {/* 4 Featured Live Sparkline Cards */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
        {FEATURED_SYMBOLS.map((sym) => (
          <FeaturedSpotlightCard
            key={sym}
            symbol={sym}
            fallbackTicker={prices?.[sym]}
            onSelectCoin={onSelectCoin}
          />
        ))}
      </div>
    </div>
  );
}
