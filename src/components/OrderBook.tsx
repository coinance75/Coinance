import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import type { MarketTrade, OrderBook as OrderBookType } from '@/types';
import { formatPrice, quotePrefix } from '@/utils/format';

interface OrderBookProps {
  book: OrderBookType;
  spread: number;
  spreadPct: number;
  midPrice: number;
  base: string;
  quote?: string;
  symbol?: string;
  trades?: MarketTrade[];
  onPriceClick?: (price: number) => void;
}

type BookViewMode = 'book' | 'trades' | 'split';

const FOUR_DEC_FX = new Set(['EURUSD', 'GBPUSD', 'AUDUSD']);
const THREE_DEC_SYM = new Set(['USDJPY', 'XAGUSD', 'XAG-USDT-SWAP']);
const TWO_DEC_SYM = new Set([
  'USDINR',
  'XAUUSD',
  'XAU-USDT-SWAP',
  'WTIUSD',
  'WTI-USDT-SWAP',
  'BRENTUSD',
]);

function defaultDecimalsFor(price: number, symbol?: string): number {
  const upper = symbol?.toUpperCase() ?? '';
  if (FOUR_DEC_FX.has(upper)) return 4;
  if (THREE_DEC_SYM.has(upper)) return 3;
  if (TWO_DEC_SYM.has(upper)) return 2;
  if (price >= 10) return 2;
  if (price >= 2) return 3;
  if (price >= 0.01) return 4;
  if (price >= 0.0001) return 6;
  return 8;
}

function buildPrecisionOptions(baseDecimals: number): number[] {
  const set = new Set<number>([
    baseDecimals,
    Math.max(0, baseDecimals - 1),
    Math.max(0, baseDecimals - 2),
    Math.min(8, baseDecimals + 1),
  ]);
  return Array.from(set).sort((a, b) => b - a);
}

function stepLabel(decimals: number): string {
  if (decimals <= 0) return '1';
  return `0.${'0'.repeat(decimals - 1)}1`;
}

function formatAmt(n: number): string {
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(3);
  return n.toFixed(4);
}

function formatTradeTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

interface BookRowProps {
  price: number;
  amount: number;
  total: number;
  depthRatio: number;
  side: 'ask' | 'bid';
  decimals: number;
  onSelectPrice?: (price: number) => void;
}

const BookRow = memo(function BookRow({
  price,
  amount,
  total,
  depthRatio,
  side,
  decimals,
  onSelectPrice,
}: BookRowProps) {
  const isAsk = side === 'ask';
  const barStyle = isAsk
    ? 'bg-bear/15 border-r-2 border-bear/60'
    : 'bg-bull/15 border-r-2 border-bull/60';
  const textColor = isAsk ? 'text-bear' : 'text-bull';

  return (
    <button
      type="button"
      onClick={() => onSelectPrice?.(price)}
      className="relative grid w-full grid-cols-3 items-center px-3 py-[3px] text-[11px] transition-colors hover:bg-bg-hover"
    >
      <div
        className={`pointer-events-none absolute inset-y-0 right-0 w-full origin-right transition-transform duration-150 will-change-transform ${barStyle}`}
        style={{ transform: `scaleX(${Math.min(Math.max(depthRatio, 0), 1)})` }}
      />
      <span className={`relative tabular text-left font-medium ${textColor}`}>
        {price.toFixed(decimals)}
      </span>
      <span className="relative tabular text-right text-white">{formatAmt(amount)}</span>
      <span className="relative tabular text-right text-muted">{formatAmt(total)}</span>
    </button>
  );
});

interface TradeTapeRowProps {
  trade: MarketTrade;
  decimals: number;
  onSelectPrice?: (price: number) => void;
}

const TradeTapeRow = memo(function TradeTapeRow({
  trade,
  decimals,
  onSelectPrice,
}: TradeTapeRowProps) {
  const isBuy = trade.side === 'buy';
  return (
    <button
      type="button"
      onClick={() => onSelectPrice?.(trade.price)}
      className="grid w-full grid-cols-3 items-center px-3 py-[3px] text-[11px] transition-colors hover:bg-bg-hover"
    >
      <span className={`tabular text-left font-medium ${isBuy ? 'text-bull' : 'text-bear'}`}>
        {trade.price.toFixed(decimals)}
      </span>
      <span className="tabular text-right text-white">{formatAmt(trade.amount)}</span>
      <span className="tabular text-right text-muted">{formatTradeTime(trade.time)}</span>
    </button>
  );
});

export const OrderBook = memo(function OrderBook({
  book,
  spread,
  spreadPct,
  midPrice,
  base,
  quote = 'USDT',
  symbol,
  trades,
  onPriceClick,
}: OrderBookProps) {
  const baseDecimals = useMemo(
    () => defaultDecimalsFor(midPrice, symbol),
    [midPrice, symbol],
  );
  const precisionOptions = useMemo(
    () => buildPrecisionOptions(baseDecimals),
    [baseDecimals],
  );

  const [precision, setPrecision] = useState(baseDecimals);
  const [showDropdown, setShowDropdown] = useState(false);
  const [viewMode, setViewMode] = useState<BookViewMode>('book');
  const [midDir, setMidDir] = useState<'up' | 'down'>('up');
  const prevMidRef = useRef(midPrice);

  // Sync precision to symbol scale when switching pairs.
  useEffect(() => {
    setPrecision(baseDecimals);
  }, [symbol, base, baseDecimals]);

  // Track BBO mid-price direction for crisp arrow indicator.
  useEffect(() => {
    if (midPrice !== prevMidRef.current && midPrice > 0) {
      setMidDir(midPrice >= prevMidRef.current ? 'up' : 'down');
      prevMidRef.current = midPrice;
    }
  }, [midPrice]);

  const handleSelectPrice = useCallback(
    (p: number) => {
      onPriceClick?.(p);
    },
    [onPriceClick],
  );

  const rowLimit = viewMode === 'split' ? 7 : 12;
  const asks = useMemo(
    () => [...book.asks].slice(0, rowLimit).reverse(),
    [book.asks, rowLimit],
  );
  const bids = useMemo(() => book.bids.slice(0, rowLimit), [book.bids, rowLimit]);
  const maxTotal = useMemo(
    () =>
      Math.max(
        asks[0]?.total ?? 0,
        bids[bids.length - 1]?.total ?? 0,
        1,
      ),
    [asks, bids],
  );

  const visibleTrades = useMemo(
    () => (trades ?? []).slice(0, viewMode === 'split' ? 9 : 24),
    [trades, viewMode],
  );

  const prefix = quotePrefix(quote);
  const hasTradesProp = trades !== undefined;

  return (
    <div className="relative flex flex-col overflow-hidden rounded-xl border border-line bg-bg-card shadow-card">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-center gap-1">
          {hasTradesProp ? (
            (['book', 'trades', 'split'] as const).map((m) => {
              const active = viewMode === m;
              const label =
                m === 'book' ? 'Order Book' : m === 'trades' ? 'Market Trades' : 'Split';
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-bg-elevate text-white'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })
          ) : (
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-bold tracking-tight text-white">
                Order Book
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-bull/30 bg-bull/10 px-1.5 py-0.5 text-[10px] font-semibold text-bull">
                <span className="h-1.5 w-1.5 rounded-full bg-bull" />
                BBO
              </span>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowDropdown((v) => !v)}
            className="tabular flex items-center gap-1 rounded border border-line bg-bg-elevate px-2 py-0.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/45 hover:text-white"
          >
            {stepLabel(precision)} <ChevronDown className="h-3 w-3" />
          </button>
          {showDropdown && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
              <div className="absolute right-0 z-50 mt-1 w-24 overflow-hidden rounded-lg border border-line bg-bg-card py-1 shadow-xl">
                {precisionOptions.map((p) => (
                  <button
                    type="button"
                    key={p}
                    onClick={() => {
                      setPrecision(p);
                      setShowDropdown(false);
                    }}
                    className={`tabular block w-full px-2.5 py-1 text-left text-[11px] font-medium transition-colors hover:bg-bg-hover ${
                      p === precision ? 'bg-brand/10 text-brand' : 'text-muted'
                    }`}
                  >
                    {stepLabel(p)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Order Book view (full or split top half) */}
      {viewMode !== 'trades' && (
        <>
          <div className="grid grid-cols-3 border-b border-line/60 bg-bg-elevate/50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Price ({quote})</span>
            <span className="text-right">Size ({base})</span>
            <span className="text-right">Sum ({base})</span>
          </div>

          <div className="flex flex-col py-0.5">
            {asks.map((lvl, i) => (
              <BookRow
                key={`a-${i}`}
                price={lvl.price}
                amount={lvl.amount}
                total={lvl.total}
                depthRatio={lvl.total / maxTotal}
                side="ask"
                decimals={precision}
                onSelectPrice={handleSelectPrice}
              />
            ))}
          </div>

          {/* BBO / Spread mid-price row */}
          <div className="flex items-center justify-between border-y border-line bg-bg-elevate/75 px-3 py-1.5">
            <div className="flex items-center gap-1">
              <span
                className={`tabular inline-flex items-center gap-1 text-sm font-bold tracking-tight ${
                  midDir === 'up' ? 'text-bull' : 'text-bear'
                }`}
              >
                {prefix}
                {formatPrice(midPrice, symbol ?? quote)}
                {midDir === 'up' ? (
                  <ArrowUp className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDown className="h-3.5 w-3.5" />
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded border border-line bg-bg-card px-1.5 py-0.5 text-[10px]">
              <span className="font-semibold text-muted">BBO Spread</span>
              <span className="tabular font-semibold text-white">
                {prefix}
                {spread.toFixed(precision)}
              </span>
              <span className="tabular text-muted">({spreadPct.toFixed(2)}%)</span>
            </div>
          </div>

          <div className="flex flex-col py-0.5">
            {bids.map((lvl, i) => (
              <BookRow
                key={`b-${i}`}
                price={lvl.price}
                amount={lvl.amount}
                total={lvl.total}
                depthRatio={lvl.total / maxTotal}
                side="bid"
                decimals={precision}
                onSelectPrice={handleSelectPrice}
              />
            ))}
          </div>
        </>
      )}

      {/* Market Trades tape (full or split bottom half) */}
      {(viewMode === 'trades' || viewMode === 'split') && (
        <div className={viewMode === 'split' ? 'border-t border-line' : ''}>
          {viewMode === 'split' && (
            <div className="flex items-center justify-between bg-bg-elevate/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span>Market Trades</span>
              <span>Time</span>
            </div>
          )}
          {viewMode === 'trades' && (
            <div className="grid grid-cols-3 border-b border-line/60 bg-bg-elevate/50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span>Price ({quote})</span>
              <span className="text-right">Size ({base})</span>
              <span className="text-right">Time</span>
            </div>
          )}
          <div className="thin-scroll max-h-[340px] overflow-y-auto py-0.5">
            {visibleTrades.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted">
                Waiting for market trades...
              </div>
            ) : (
              visibleTrades.map((t) => (
                <TradeTapeRow
                  key={t.id}
                  trade={t}
                  decimals={precision}
                  onSelectPrice={handleSelectPrice}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
});
