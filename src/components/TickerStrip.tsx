import { memo, useMemo } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { formatPct, formatPrice, quotePrefix } from '@/utils/format';

interface TickerStripProps {
  prices: Record<string, TickerPrice>;
  symbols: string[];
}

const TickerItem = memo(function TickerItem({
  symbol,
  price,
  changePct24h,
}: {
  symbol: string;
  price: number;
  changePct24h: number;
}) {
  const coin = COIN_BY_SYMBOL[symbol];
  const quote = coin?.quote ?? 'USDT';
  const up = changePct24h >= 0;

  return (
    <div className="flex items-center gap-2 whitespace-nowrap px-4 py-2">
      <span className="text-xs font-bold text-white">{coin?.base ?? symbol}</span>
      <span className="text-xs text-muted">/{quote}</span>
      <span className="tabular text-xs font-semibold text-white">
        {quotePrefix(quote)}
        {formatPrice(price, symbol)}
      </span>
      <span
        className={`tabular flex items-center gap-0.5 text-xs font-semibold ${
          up ? 'text-bull' : 'text-bear'
        }`}
      >
        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
        {formatPct(changePct24h)}
      </span>
    </div>
  );
});

export const TickerStrip = memo(function TickerStrip({ prices, symbols }: TickerStripProps) {
  const items = useMemo(
    () => symbols.map((s) => prices[s]).filter((tp): tp is TickerPrice => Boolean(tp)),
    [prices, symbols],
  );

  if (items.length === 0) return null;

  return (
    <div className="relative overflow-hidden bg-bg-card">
      <div className="okx-ticker-track flex w-max">
        {items.map((tp) => (
          <TickerItem
            key={`a-${tp.symbol}`}
            symbol={tp.symbol}
            price={tp.price}
            changePct24h={tp.changePct24h}
          />
        ))}
        {items.map((tp) => (
          <TickerItem
            key={`b-${tp.symbol}`}
            symbol={tp.symbol}
            price={tp.price}
            changePct24h={tp.changePct24h}
          />
        ))}
      </div>
    </div>
  );
});
