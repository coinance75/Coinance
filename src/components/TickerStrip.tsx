import { memo, useMemo } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { formatPct, formatPrice, quotePrefix } from '@/utils/format';
import { useSymbolPrice } from '@/hooks/useMarketStore';

interface TickerStripProps {
  prices?: Record<string, TickerPrice>;
  symbols: string[];
}

const TickerPill = memo(function TickerPill({
  symbol,
  fallbackTicker,
}: {
  symbol: string;
  fallbackTicker?: TickerPrice;
}) {
  const liveTp = useSymbolPrice(symbol);
  const tp = liveTp ?? fallbackTicker;
  const coin = COIN_BY_SYMBOL[symbol];
  if (!tp && !coin) return null;

  const price = tp?.price ?? coin?.price ?? 0;
  const changePct24h = tp?.changePct24h ?? coin?.changePct24h ?? 0;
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
  const validSymbols = useMemo(
    () => symbols.filter((s) => Boolean(COIN_BY_SYMBOL[s] || prices?.[s])),
    [symbols, prices],
  );

  if (validSymbols.length === 0) return null;

  return (
    <div className="relative overflow-hidden bg-bg-card">
      <div className="okx-ticker-track flex w-max">
        {validSymbols.map((sym) => (
          <TickerPill key={`a-${sym}`} symbol={sym} fallbackTicker={prices?.[sym]} />
        ))}
        {validSymbols.map((sym) => (
          <TickerPill key={`b-${sym}`} symbol={sym} fallbackTicker={prices?.[sym]} />
        ))}
      </div>
    </div>
  );
});
