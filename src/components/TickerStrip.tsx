import { memo } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { formatPct, formatPrice } from '@/utils/format';

interface TickerStripProps {
  prices: Record<string, TickerPrice>;
  symbols: string[];
}

const TickerItem = memo(function TickerItem({
  symbol,
  tp,
}: {
  symbol: string;
  tp: TickerPrice;
}) {
  const coin = COIN_BY_SYMBOL[symbol];
  const up = tp.changePct24h >= 0;
  return (
    <div className="flex items-center gap-2 px-4 py-2 whitespace-nowrap">
      <span className="text-xs font-semibold text-white">{coin?.base ?? symbol}</span>
      <span className="text-xs text-muted">/{coin?.quote ?? 'USDT'}</span>
      <span className="tabular text-xs font-medium text-white">${formatPrice(tp.price)}</span>
      <span
        className={`tabular flex items-center gap-0.5 text-xs font-semibold ${
          up ? 'text-bull' : 'text-bear'
        }`}
      >
        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
        {formatPct(tp.changePct24h)}
      </span>
    </div>
  );
});

export function TickerStrip({ prices, symbols }: TickerStripProps) {
  const items = symbols.map((s) => prices[s]).filter(Boolean);
  if (items.length === 0) return null;
  // Duplicate for seamless marquee loop.
  const loop = [...items, ...items];
  return (
    <div className="relative overflow-hidden bg-bg-card/85 backdrop-blur-md">
      <div className="flex w-max animate-[ticker_28s_linear_infinite]">
        {loop.map((tp, i) => (
          <TickerItem key={`${tp.symbol}-${i}`} symbol={tp.symbol} tp={tp} />
        ))}
      </div>
      <style>{`@keyframes ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}`}</style>
    </div>
  );
}
