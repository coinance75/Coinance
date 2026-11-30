import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import type { OrderBook as OrderBookType } from '@/types';
import { formatPrice } from '@/utils/format';

interface OrderBookProps {
  book: OrderBookType;
  spread: number;
  spreadPct: number;
  midPrice: number;
  base: string;
  quote?: string;
  onPriceClick?: (price: number) => void;
}

const PRECISIONS = [2, 4, 6, 8];

export function OrderBook({
  book,
  spread,
  spreadPct,
  midPrice,
  base,
  quote = 'USDT',
  onPriceClick,
}: OrderBookProps) {
  const [precision, setPrecision] = useState(2);
  const [showDropdown, setShowDropdown] = useState(false);

  const asks = useMemo(() => [...book.asks].slice(0, 12).reverse(), [book.asks]);
  const bids = useMemo(() => book.bids.slice(0, 12), [book.bids]);
  const maxTotal = useMemo(
    () => Math.max(book.asks[book.asks.length - 1]?.total ?? 0, book.bids[book.bids.length - 1]?.total ?? 0, 1),
    [book],
  );

  const fmt = (n: number) => n.toFixed(precision);

  return (
    <div className="glass-panel-elevated relative flex flex-col overflow-hidden rounded-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/40"
      />
      <div className="flex items-center justify-between border-b border-line/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-display text-xs font-bold tracking-tight text-white">Order Book</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-bull/25 bg-bull/10 px-1.5 py-0.5 text-[10px] font-semibold text-bull">
            <span className="h-1.5 w-1.5 rounded-full bg-bull animate-pulse" />
            Depth
          </span>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowDropdown((v) => !v)}
            className="glass-panel tabular flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:border-brand/45 hover:text-white"
          >
            {precision} dec <ChevronDown className="h-3 w-3" />
          </button>
          <AnimatePresence>
            {showDropdown && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="glass-panel-elevated absolute right-0 z-50 mt-1.5 w-28 overflow-hidden rounded-xl py-1"
                >
                  {PRECISIONS.map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => {
                        setPrecision(p);
                        setShowDropdown(false);
                      }}
                      className={`tabular block w-full px-3 py-1.5 text-left text-xs font-medium transition-colors hover:bg-bg-hover ${
                        p === precision ? 'bg-brand/10 text-brand' : 'text-muted'
                      }`}
                    >
                      {p} decimals
                    </button>
                  ))}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-3 border-b border-line/40 bg-bg-elevate/35 px-3.5 py-1.5 text-[11px] font-medium text-muted">
        <span>Price ({quote})</span>
        <span className="text-right">Amount ({base})</span>
        <span className="text-right">Total</span>
      </div>

      {/* Asks */}
      <div className="flex flex-col py-0.5">
        {asks.map((lvl, i) => (
          <BookRow
            key={`a-${i}-${lvl.price}`}
            price={lvl.price}
            amount={lvl.amount}
            total={lvl.total}
            depth={(lvl.total / maxTotal) * 100}
            side="ask"
            fmt={fmt}
            onClick={() => onPriceClick?.(lvl.price)}
          />
        ))}
      </div>

      {/* Spread / mid */}
      <div className="flex items-center justify-between border-y border-line/60 bg-bg-elevate/55 px-3.5 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className={`tabular text-sm font-bold tracking-tight ${midPrice >= 0 ? 'text-bull' : 'text-bear'}`}>
            ${formatPrice(midPrice)}
          </span>
        </div>
        <div className="glass-panel flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px]">
          <span className="text-muted">Spread</span>
          <span className="tabular font-semibold text-white">${fmt(spread)}</span>
          <span className="tabular text-[10px] text-muted">({spreadPct.toFixed(3)}%)</span>
        </div>
      </div>

      {/* Bids */}
      <div className="flex flex-col py-0.5">
        {bids.map((lvl, i) => (
          <BookRow
            key={`b-${i}-${lvl.price}`}
            price={lvl.price}
            amount={lvl.amount}
            total={lvl.total}
            depth={(lvl.total / maxTotal) * 100}
            side="bid"
            fmt={fmt}
            onClick={() => onPriceClick?.(lvl.price)}
          />
        ))}
      </div>
    </div>
  );
}

function BookRow({
  price,
  amount,
  total,
  depth,
  side,
  fmt,
  onClick,
}: {
  price: number;
  amount: number;
  total: number;
  depth: number;
  side: 'ask' | 'bid';
  fmt: (n: number) => string;
  onClick?: () => void;
}) {
  const isAsk = side === 'ask';
  const barStyle = isAsk
    ? 'bg-gradient-to-l from-bear/[0.22] via-bear/[0.10] to-transparent border-r-2 border-bear/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
    : 'bg-gradient-to-l from-bull/[0.22] via-bull/[0.10] to-transparent border-r-2 border-bull/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]';
  const textColor = isAsk ? 'text-bear' : 'text-bull';
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative grid grid-cols-3 items-center px-3.5 py-[3.5px] text-xs transition-colors hover:bg-bg-hover/55"
    >
      <div
        className={`pointer-events-none absolute inset-y-0 right-0 transition-[width] duration-200 ${barStyle}`}
        style={{ width: `${Math.min(depth, 100)}%` }}
      />
      <span className={`relative tabular font-medium ${textColor}`}>{fmt(price)}</span>
      <span className="relative tabular text-right text-white">{fmt(amount)}</span>
      <span className="relative tabular text-right text-muted">{fmt(total)}</span>
    </button>
  );
}
