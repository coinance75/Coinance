import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, RefreshCw } from 'lucide-react';
import type { MarketTrade, OrderBook as OrderBookType } from '@/types';
import type { BookSyncState } from '@/realtime/types';
import { formatPrice, quotePrefix } from '@/utils/format';
import { PriceFlash } from '@/components/PriceFlash';
import { VirtualList } from '@/components/VirtualList';

export interface OrderBookProps {
  book: OrderBookType;
  spread: number;
  spreadPct: number;
  midPrice: number;
  base: string;
  quote?: string;
  symbol?: string;
  trades?: MarketTrade[];
  onPriceClick?: (price: number) => void;
  seqId?: number;
  syncState?: BookSyncState;
  gapsDetected?: number;
  resyncCount?: number;
  onForceResync?: () => void;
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

function syncBadgeMeta(syncState?: BookSyncState): {
  label: string;
  dot: string;
  cls: string;
} {
  switch (syncState) {
    case 'synced':
      return {
        label: 'Synced',
        dot: 'bg-bull',
        cls: 'border-bull/30 bg-bull/10 text-bull',
      };
    case 'syncing':
    case 'resyncing':
      return {
        label: syncState === 'resyncing' ? 'Resync' : 'Syncing',
        dot: 'bg-amber-400 animate-pulse',
        cls: 'border-amber-400/35 bg-amber-400/10 text-amber-400',
      };
    case 'simulated':
      return {
        label: 'Sim',
        dot: 'bg-cyan-400',
        cls: 'border-cyan/30 bg-cyan/10 text-cyan-500 dark:text-cyan-300',
      };
    case 'idle':
      return {
        label: 'Idle',
        dot: 'bg-muted',
        cls: 'border-line bg-bg-elevate text-muted',
      };
    default:
      return {
        label: 'BBO',
        dot: 'bg-bull',
        cls: 'border-bull/30 bg-bull/10 text-bull',
      };
  }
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
    ? 'bg-[rgba(246,70,93,0.12)]'
    : 'bg-[rgba(0,192,118,0.12)]';
  const textColor = isAsk ? 'text-bear' : 'text-bull';
  const clampedRatio = Math.min(Math.max(depthRatio, 0), 1);

  return (
    <button
      type="button"
      onClick={() => onSelectPrice?.(price)}
      style={{ contain: 'layout paint' }}
      className="relative grid w-full grid-cols-3 items-center px-2.5 py-[2.5px] text-[11px] transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]/70"
    >
      <div
        className={`pointer-events-none absolute inset-y-0 right-0 w-full origin-right transition-transform duration-150 will-change-transform ${barStyle}`}
        style={{
          transform: `translate3d(0, 0, 0) scaleX(${clampedRatio})`,
        }}
      />
      <span className={`relative tabular tabular-nums text-left font-medium ${textColor}`}>
        {price.toFixed(decimals)}
      </span>
      <span className="relative tabular tabular-nums text-right text-white">
        {formatAmt(amount)}
      </span>
      <span className="relative tabular tabular-nums text-right text-muted">
        {formatAmt(total)}
      </span>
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
      className="grid h-6 w-full grid-cols-3 items-center px-2.5 text-[11px] transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]/70"
    >
      <span
        className={`tabular tabular-nums text-left font-medium ${
          isBuy ? 'text-bull' : 'text-bear'
        }`}
      >
        {trade.price.toFixed(decimals)}
      </span>
      <span className="tabular tabular-nums text-right text-white">
        {formatAmt(trade.amount)}
      </span>
      <span className="tabular tabular-nums text-right text-muted">
        {formatTradeTime(trade.time)}
      </span>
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
  seqId,
  syncState,
  gapsDetected = 0,
  resyncCount = 0,
  onForceResync,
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

  const prefix = quotePrefix(quote);

  const formatMidPrice = useCallback(
    (n: number) => `${prefix}${formatPrice(n, symbol ?? quote)}`,
    [prefix, symbol, quote],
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

  const tapeTrades = useMemo(() => trades ?? [], [trades]);
  const hasTradesProp = trades !== undefined;
  const syncMeta = syncBadgeMeta(syncState);
  const isResyncing = syncState === 'syncing' || syncState === 'resyncing';

  const seqTooltip = [
    seqId ? `Seq #${seqId.toLocaleString('en-US')}` : 'Order book stream',
    `Gaps: ${gapsDetected}`,
    `Resyncs: ${resyncCount}`,
  ].join(' · ');

  const renderTradeRow = useCallback(
    (t: MarketTrade) => (
      <TradeTapeRow
        trade={t}
        decimals={precision}
        onSelectPrice={handleSelectPrice}
      />
    ),
    [precision, handleSelectPrice],
  );

  return (
    <div className="relative flex flex-col overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-1.5 border-b border-line bg-bg-elevate px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex min-w-0 items-center gap-1">
          {hasTradesProp ? (
            (['book', 'trades', 'split'] as const).map((m) => {
              const active = viewMode === m;
              const label =
                m === 'book'
                  ? 'Order Book'
                  : m === 'trades'
                    ? 'Market Trades'
                    : 'Split';
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`rounded-sm px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-bg-card text-white dark:bg-[#1E2026]'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })
          ) : (
            <span className="font-display text-xs font-bold tracking-tight text-white">
              Order Book
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Sequence sync badge + gap indicator + resync button */}
          <div className="flex items-center gap-1" title={seqTooltip}>
            <span
              className={`tabular tabular-nums inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${syncMeta.cls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${syncMeta.dot}`} />
              <span className="hidden sm:inline">{syncMeta.label}</span>
              {seqId !== undefined && seqId > 0 && (
                <span className="hidden opacity-80 xl:inline">
                  #{seqId % 100000}
                </span>
              )}
            </span>

            {gapsDetected > 0 && (
              <span
                className="tabular tabular-nums rounded border border-amber-400/35 bg-amber-400/10 px-1 py-0.5 text-[10px] font-semibold text-amber-400"
                title={`${gapsDetected} sequence gaps detected (${resyncCount} resyncs)`}
              >
                {gapsDetected}g
              </span>
            )}

            {onForceResync && (
              <button
                type="button"
                onClick={onForceResync}
                title={`Force order book resync (${seqTooltip})`}
                aria-label="Force order book resync"
                className="rounded border border-line bg-bg-elevate p-1 text-muted transition-colors hover:border-brand/45 hover:text-white"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isResyncing ? 'animate-spin text-amber-400' : ''}`}
                />
              </button>
            )}
          </div>

          {/* Tick precision selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowDropdown((v) => !v)}
              className="tabular tabular-nums flex items-center gap-1 rounded border border-line bg-bg-elevate px-2 py-0.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/45 hover:text-white"
            >
              {stepLabel(precision)} <ChevronDown className="h-3 w-3" />
            </button>
            {showDropdown && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowDropdown(false)}
                />
                <div className="absolute right-0 z-50 mt-1 w-24 overflow-hidden rounded border border-line bg-bg-card py-1 shadow-xl dark:border-[#22252C] dark:bg-[#121316]">
                  {precisionOptions.map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => {
                        setPrecision(p);
                        setShowDropdown(false);
                      }}
                      className={`tabular tabular-nums block w-full px-2.5 py-1 text-left text-[11px] font-medium transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026] ${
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
      </div>

      {/* Order Book view (full or split top half) */}
      {viewMode !== 'trades' && (
        <>
          <div className="grid grid-cols-3 border-b border-line bg-bg-elevate/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#0A0B0D]">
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

          {/* BBO / Spread mid-price row with CSS-only PriceFlash */}
          <div className="flex items-center justify-between border-y border-line bg-bg-elevate px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex items-center gap-0.5">
              <PriceFlash
                value={midPrice}
                format={formatMidPrice}
                align="left"
                className={`text-sm font-bold tracking-tight ${
                  midDir === 'up' ? 'text-bull' : 'text-bear'
                }`}
              />
              {midDir === 'up' ? (
                <ArrowUp className="h-3.5 w-3.5 text-bull" />
              ) : (
                <ArrowDown className="h-3.5 w-3.5 text-bear" />
              )}
            </div>
            <div className="flex items-center gap-1 rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[10px] dark:border-[#22252C] dark:bg-[#0A0B0D]">
              <span className="font-semibold text-muted">Spread</span>
              <span className="tabular tabular-nums font-semibold text-white">
                {prefix}
                {spread.toFixed(precision)}
              </span>
              <span className="tabular tabular-nums text-muted">
                ({spreadPct.toFixed(2)}%)
              </span>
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

      {/* Virtualized Market Trades tape (full or split bottom half) */}
      {(viewMode === 'trades' || viewMode === 'split') && (
        <div className={viewMode === 'split' ? 'border-t border-line dark:border-[#22252C]' : ''}>
          {viewMode === 'split' && (
            <div className="flex items-center justify-between border-b border-line bg-bg-elevate/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316]">
              <span>Market Trades</span>
              <span>Time</span>
            </div>
          )}
          {viewMode === 'trades' && (
            <div className="grid grid-cols-3 border-b border-line bg-bg-elevate/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#0A0B0D]">
              <span>Price ({quote})</span>
              <span className="text-right">Size ({base})</span>
              <span className="text-right">Time</span>
            </div>
          )}
          <VirtualList<MarketTrade>
            items={tapeTrades}
            itemHeight={24}
            height={viewMode === 'split' ? 192 : 340}
            overscan={6}
            getKey={(t) => t.id}
            renderItem={renderTradeRow}
            emptyState={
              <div className="flex h-full items-center justify-center text-xs text-muted">
                Waiting for market trades...
              </div>
            }
          />
        </div>
      )}
    </div>
  );
});
