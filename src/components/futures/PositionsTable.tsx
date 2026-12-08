import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Shield,
  Target,
  SlidersHorizontal,
  PlusCircle,
  X,
  AlertCircle,
  Loader2,
  ArrowLeftRight,
  Scissors,
  Check,
} from 'lucide-react';
import type { FuturesPosition, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useFutures, type PositionMetrics } from '@/context/FuturesContext';
import { formatPrice, formatPct, quotePrefix } from '@/utils/format';
import { TpSlModal } from '@/components/futures/TpSlModal';
import { CoinIcon } from '@/components/CoinIcon';
import { useSymbolPrice } from '@/hooks/useMarketStore';

interface PositionsTableProps {
  prices?: Record<string, TickerPrice>;
  hideHeader?: boolean;
}

const MAINTENANCE_MARGIN_RATE = 0.005;
const LEV_CHIPS = [1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 125];
const PARTIAL_RATIOS = [0.25, 0.5, 0.75, 1];

function resolveQuote(symbol: string): string {
  return (
    COIN_BY_SYMBOL[symbol]?.quote ??
    (symbol.endsWith('USD') && !symbol.endsWith('USDT') ? 'USD' : 'USDT')
  );
}

function resolveMaxLeverage(symbol: string): number {
  return Math.max(1, Math.min(125, COIN_BY_SYMBOL[symbol]?.maxLeverage ?? 125));
}

function buildLeverageChips(maxLev: number): number[] {
  const filtered = LEV_CHIPS.filter((c) => c <= maxLev);
  if (!filtered.includes(maxLev)) filtered.push(maxLev);
  if (filtered.length <= 8) return filtered;
  const preferred = [1, 5, 10, 20, 30, 50, 75, 100, 125].filter((c) => c <= maxLev);
  if (!preferred.includes(maxLev)) preferred.push(maxLev);
  return preferred.slice(-8);
}

function estimateLiqPrice(pos: FuturesPosition, nextMargin: number): number {
  if (pos.qty <= 0 || nextMargin <= 0) return pos.entryPrice;
  const move = (nextMargin * (1 - MAINTENANCE_MARGIN_RATE)) / pos.qty;
  return pos.side === 'long' ? Math.max(pos.entryPrice - move, 0) : pos.entryPrice + move;
}

export const PositionsTable = memo(function PositionsTable({
  prices,
  hideHeader = false,
}: PositionsTableProps) {
  const {
    positions,
    availableMargin,
    closePosition,
    partialClosePosition,
    reversePosition,
    placeFuturesOrder,
    computeMetrics,
    updateTPSL,
    adjustPositionLeverage,
    adjustPositionMargin,
  } = useFutures();

  const [tpslTarget, setTpslTarget] = useState<FuturesPosition | null>(null);
  const [levTarget, setLevTarget] = useState<FuturesPosition | null>(null);
  const [marginTarget, setMarginTarget] = useState<FuturesPosition | null>(null);
  const [partialTarget, setPartialTarget] = useState<FuturesPosition | null>(null);
  const [limitCloseTargetId, setLimitCloseTargetId] = useState<string | null>(null);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const tpslTicker = useSymbolPrice(tpslTarget?.symbol ?? '');
  const tpslMark = useMemo(() => {
    if (!tpslTarget) return 0;
    return tpslTicker?.price ?? prices?.[tpslTarget.symbol]?.price ?? tpslTarget.entryPrice;
  }, [tpslTarget, tpslTicker, prices]);

  const partialTicker = useSymbolPrice(partialTarget?.symbol ?? '');
  const partialMark = useMemo(() => {
    if (!partialTarget) return 0;
    return partialTicker?.price ?? prices?.[partialTarget.symbol]?.price ?? partialTarget.entryPrice;
  }, [partialTarget, partialTicker, prices]);

  const handleOpenTpSl = useCallback((pos: FuturesPosition) => setTpslTarget(pos), []);
  const handleOpenLev = useCallback((pos: FuturesPosition) => setLevTarget(pos), []);
  const handleOpenMargin = useCallback((pos: FuturesPosition) => setMarginTarget(pos), []);
  const handleOpenPartial = useCallback((pos: FuturesPosition) => setPartialTarget(pos), []);
  const handleToggleLimitClose = useCallback((id: string | null) => {
    setLimitCloseTargetId((prev) => (prev === id ? null : id));
  }, []);

  const handleClosePos = useCallback(
    async (id: string, mark: number) => {
      const res = await closePosition(id, mark);
      if (res.ok) {
        const pnl = res.realizedPnl ?? 0;
        showToast(
          'ok',
          `Closed position @ Market (${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT)`,
        );
      } else {
        showToast('err', res.error ?? 'Failed to close position');
      }
    },
    [closePosition, showToast],
  );

  const handleReversePos = useCallback(
    async (pos: FuturesPosition, mark: number) => {
      setReversingId(pos.id);
      const res = await reversePosition(pos.id, mark);
      setReversingId(null);
      if (res.ok) {
        showToast(
          'ok',
          `Reversed ${pos.base} to ${pos.side === 'long' ? 'Short' : 'Long'} @ ${pos.leverage}x`,
        );
      } else {
        showToast('err', res.error ?? 'Failed to reverse position');
      }
    },
    [reversePosition, showToast],
  );

  const handleSubmitLimitClose = useCallback(
    async (pos: FuturesPosition, limitPrice: number) => {
      const quote = resolveQuote(pos.symbol);
      const res = await placeFuturesOrder({
        symbol: pos.symbol,
        base: pos.base,
        quote,
        side: pos.side === 'long' ? 'short' : 'long',
        type: 'limit',
        marginMode: pos.marginMode,
        leverage: pos.leverage,
        margin: pos.margin,
        price: limitPrice,
        reduceOnly: true,
        maxLeverage: resolveMaxLeverage(pos.symbol),
      });
      if (res.ok) {
        setLimitCloseTargetId(null);
        showToast(
          'ok',
          `Reduce-only Limit Close queued @ ${quotePrefix(quote)}${formatPrice(limitPrice, pos.symbol)}`,
        );
      } else {
        showToast('err', res.error ?? 'Failed to submit limit close');
      }
      return res;
    },
    [placeFuturesOrder, showToast],
  );

  const handleSaveTpSl = useCallback(
    (tp: number, sl: number) => {
      if (tpslTarget) updateTPSL(tpslTarget.id, tp, sl);
    },
    [tpslTarget, updateTPSL],
  );

  if (positions.length === 0) {
    return (
      <div className="relative flex flex-col items-center justify-center gap-2 bg-bg-card py-10 text-muted dark:bg-[#0A0B0D]">
        <div className="flex h-9 w-9 items-center justify-center rounded border border-line bg-bg-elevate text-brand dark:border-[#22252C] dark:bg-[#121316]">
          <Shield className="h-4 w-4" />
        </div>
        <div className="font-display text-sm font-bold text-white">No open positions</div>
        <div className="text-xs text-muted">
          Submit a Long or Short order to monitor live PnL, Margin Ratio, and Liq. Price.
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      {!hideHeader && (
        <div className="flex items-center justify-between border-b border-line bg-bg-elevate px-3.5 py-2 dark:border-[#22252C] dark:bg-[#121316]">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white">
              Open Positions
            </h3>
            <span className="tabular rounded-sm border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand dark:border-[#B8FF00]/35 dark:bg-[#B8FF00]/12 dark:text-[#B8FF00]">
              {positions.length}
            </span>
          </div>
          <span className="text-[11px] text-muted">MMR 0.50%</span>
        </div>
      )}

      {/* Desktop dense table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line bg-bg-elevate/60 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316]">
              <th className="px-3.5 py-2 text-left font-medium">Contract</th>
              <th className="px-2.5 py-2 text-right font-medium">Size / Margin</th>
              <th className="px-2.5 py-2 text-right font-medium">Entry</th>
              <th className="px-2.5 py-2 text-right font-medium">Mark</th>
              <th className="px-2.5 py-2 text-right font-medium">Liq. Price</th>
              <th className="px-2.5 py-2 text-right font-medium">Margin Ratio</th>
              <th className="px-2.5 py-2 text-right font-medium">Unrealized PnL (ROE)</th>
              <th className="px-3.5 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((pos) => (
              <PositionRow
                key={pos.id}
                pos={pos}
                fallbackPrice={prices?.[pos.symbol]?.price}
                computeMetrics={computeMetrics}
                limitOpen={limitCloseTargetId === pos.id}
                reversing={reversingId === pos.id}
                onOpenTpSl={handleOpenTpSl}
                onOpenLev={handleOpenLev}
                onOpenMargin={handleOpenMargin}
                onOpenPartial={handleOpenPartial}
                onToggleLimitClose={handleToggleLimitClose}
                onSubmitLimitClose={handleSubmitLimitClose}
                onReverse={handleReversePos}
                onClose={handleClosePos}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile dense cards */}
      <div className="flex flex-col gap-2 p-2.5 md:hidden">
        {positions.map((pos) => (
          <PositionMobileCard
            key={pos.id}
            pos={pos}
            fallbackPrice={prices?.[pos.symbol]?.price}
            computeMetrics={computeMetrics}
            limitOpen={limitCloseTargetId === pos.id}
            reversing={reversingId === pos.id}
            onOpenTpSl={handleOpenTpSl}
            onOpenLev={handleOpenLev}
            onOpenMargin={handleOpenMargin}
            onOpenPartial={handleOpenPartial}
            onToggleLimitClose={handleToggleLimitClose}
            onSubmitLimitClose={handleSubmitLimitClose}
            onReverse={handleReversePos}
            onClose={handleClosePos}
          />
        ))}
      </div>

      <TpSlModal
        position={tpslTarget}
        markPrice={tpslMark}
        onClose={() => setTpslTarget(null)}
        onSave={handleSaveTpSl}
      />

      {levTarget && (
        <AdjustLeverageModal
          position={levTarget}
          availableMargin={availableMargin}
          onClose={() => setLevTarget(null)}
          onConfirm={(newLev, maxLev) => adjustPositionLeverage(levTarget.id, newLev, maxLev)}
        />
      )}

      {marginTarget && (
        <AdjustMarginModal
          position={marginTarget}
          availableMargin={availableMargin}
          onClose={() => setMarginTarget(null)}
          onConfirm={(delta) => adjustPositionMargin(marginTarget.id, delta)}
        />
      )}

      {partialTarget && (
        <PartialCloseModal
          position={partialTarget}
          markPrice={partialMark}
          onClose={() => setPartialTarget(null)}
          onConfirm={async (ratio) => {
            const res = await partialClosePosition(partialTarget.id, ratio, partialMark);
            if (res.ok) {
              const pnl = res.realizedPnl ?? 0;
              showToast(
                'ok',
                `Closed ${Math.round(ratio * 100)}% ${partialTarget.base} (${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT)`,
              );
            }
            return res;
          }}
        />
      )}

      {toast && (
        <div
          className={`modal-panel-in fixed bottom-16 right-4 z-40 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-lg md:bottom-4 ${
            toast.kind === 'ok'
              ? 'border-bull/45 bg-bg-card text-bull'
              : 'border-bear/45 bg-bg-card text-bear'
          }`}
        >
          {toast.kind === 'ok' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
});

interface RowProps {
  pos: FuturesPosition;
  fallbackPrice?: number;
  computeMetrics: (pos: FuturesPosition, markPrice: number) => PositionMetrics;
  limitOpen: boolean;
  reversing: boolean;
  onOpenTpSl: (pos: FuturesPosition) => void;
  onOpenLev: (pos: FuturesPosition) => void;
  onOpenMargin: (pos: FuturesPosition) => void;
  onOpenPartial: (pos: FuturesPosition) => void;
  onToggleLimitClose: (id: string | null) => void;
  onSubmitLimitClose: (pos: FuturesPosition, limitPrice: number) => Promise<{ ok: boolean; error?: string }>;
  onReverse: (pos: FuturesPosition, mark: number) => void;
  onClose: (id: string, mark: number) => void;
}

const PositionRow = memo(function PositionRow({
  pos,
  fallbackPrice,
  computeMetrics,
  limitOpen,
  reversing,
  onOpenTpSl,
  onOpenLev,
  onOpenMargin,
  onOpenPartial,
  onToggleLimitClose,
  onSubmitLimitClose,
  onReverse,
  onClose,
}: RowProps) {
  const ticker = useSymbolPrice(pos.symbol);
  const mark = ticker?.price ?? fallbackPrice ?? pos.entryPrice;
  const metrics = useMemo(() => computeMetrics(pos, mark), [computeMetrics, pos, mark]);
  const pnlPositive = metrics.pnl >= 0;
  const quote = resolveQuote(pos.symbol);
  const prefix = quotePrefix(quote);

  return (
    <>
      <tr className="border-b border-line/55 transition-colors last:border-b-0 hover:bg-bg-hover/65">
        <td className="px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <CoinIcon base={pos.base} size={24} />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs font-bold text-white">
                  {pos.base}
                  <span className="font-sans font-normal text-muted">/{quote}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    pos.side === 'long' ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                  }`}
                >
                  {pos.side === 'long' ? (
                    <>
                      <TrendingUp className="h-2.5 w-2.5" /> Long
                    </>
                  ) : (
                    <>
                      <TrendingDown className="h-2.5 w-2.5" /> Short
                    </>
                  )}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenLev(pos)}
                  title="Adjust leverage"
                  className="tabular inline-flex items-center gap-1 rounded-sm border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand transition-colors hover:bg-brand/20 dark:border-[#B8FF00]/35 dark:bg-[#B8FF00]/12 dark:text-[#B8FF00]"
                >
                  {pos.leverage}x
                  <SlidersHorizontal className="h-2.5 w-2.5" />
                </button>
                <span className="rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-medium text-muted">
                  {pos.marginMode === 'cross' ? 'Cross' : 'Isolated'}
                </span>
                {(pos.tp > 0 || pos.sl > 0) && (
                  <span className="tabular rounded border border-bull/30 bg-bull/10 px-1 py-0.5 text-[9px] font-semibold text-bull">
                    TP/SL
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>

        <td className="tabular px-2.5 py-2.5 text-right">
          <div className="font-semibold text-white">{pos.size.toFixed(2)} USDT</div>
          <div className="flex items-center justify-end gap-1 text-[11px] text-muted">
            <span>Margin: {pos.margin.toFixed(2)}</span>
            {pos.marginMode === 'isolated' && (
              <button
                type="button"
                onClick={() => onOpenMargin(pos)}
                title="Add or reduce isolated margin"
                className="text-brand transition-colors hover:text-brand-300"
              >
                <PlusCircle className="h-3 w-3" />
              </button>
            )}
          </div>
        </td>

        <td className="tabular px-2.5 py-2.5 text-right font-medium text-white">
          {prefix}
          {formatPrice(pos.entryPrice, pos.symbol)}
        </td>

        <td className="tabular px-2.5 py-2.5 text-right font-medium text-white">
          {prefix}
          {formatPrice(mark, pos.symbol)}
        </td>

        <td className="tabular px-2.5 py-2.5 text-right font-semibold text-bear">
          {prefix}
          {formatPrice(metrics.liquidationPrice, pos.symbol)}
        </td>

        <td className="tabular px-2.5 py-2.5 text-right">
          <MarginRatioBar ratio={metrics.marginRatio} />
        </td>

        <td
          className={`tabular px-2.5 py-2.5 text-right font-semibold ${
            pnlPositive ? 'text-bull' : 'text-bear'
          }`}
        >
          <div>
            {pnlPositive ? '+' : ''}
            {metrics.pnl.toFixed(2)} USDT
          </div>
          <div className="text-[11px] opacity-85">{formatPct(metrics.roe)}</div>
        </td>

        <td className="px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => onOpenLev(pos)}
              className="rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
            >
              Lev
            </button>
            {pos.marginMode === 'isolated' && (
              <button
                type="button"
                onClick={() => onOpenMargin(pos)}
                className="rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
              >
                Margin
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenTpSl(pos)}
              className="flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
            >
              <Target className="h-3 w-3 text-brand" />
              TP/SL
            </button>
            <button
              type="button"
              onClick={() => onOpenPartial(pos)}
              title="Partial close (25% / 50% / 75%)"
              className="flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
            >
              <Scissors className="h-3 w-3 text-muted" />
              Partial
            </button>
            <button
              type="button"
              onClick={() => onReverse(pos, mark)}
              disabled={reversing}
              title="Reverse position direction at market"
              className="flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover disabled:opacity-45"
            >
              {reversing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ArrowLeftRight className="h-3 w-3 text-brand" />
              )}
              Reverse
            </button>
            <button
              type="button"
              onClick={() => onToggleLimitClose(pos.id)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                limitOpen
                  ? 'border-brand bg-brand/15 text-brand'
                  : 'border-line bg-bg-elevate text-white hover:border-brand/50 hover:bg-bg-hover'
              }`}
            >
              Limit
            </button>
            <button
              type="button"
              onClick={() => onClose(pos.id, mark)}
              className="rounded border border-bear/35 bg-bear/10 px-2.5 py-1 text-[11px] font-bold text-bear transition-colors hover:bg-bear hover:text-white"
            >
              Market
            </button>
          </div>
        </td>
      </tr>
      {limitOpen && (
        <tr className="border-b border-line/55 bg-bg-elevate/50">
          <td colSpan={8} className="px-3.5 py-2">
            <CloseLimitInlineBar
              pos={pos}
              markPrice={mark}
              onCancel={() => onToggleLimitClose(null)}
              onSubmit={(limitPrice) => onSubmitLimitClose(pos, limitPrice)}
            />
          </td>
        </tr>
      )}
    </>
  );
});

const PositionMobileCard = memo(function PositionMobileCard({
  pos,
  fallbackPrice,
  computeMetrics,
  limitOpen,
  reversing,
  onOpenTpSl,
  onOpenLev,
  onOpenMargin,
  onOpenPartial,
  onToggleLimitClose,
  onSubmitLimitClose,
  onReverse,
  onClose,
}: RowProps) {
  const ticker = useSymbolPrice(pos.symbol);
  const mark = ticker?.price ?? fallbackPrice ?? pos.entryPrice;
  const metrics = useMemo(() => computeMetrics(pos, mark), [computeMetrics, pos, mark]);
  const pnlPositive = metrics.pnl >= 0;
  const quote = resolveQuote(pos.symbol);
  const prefix = quotePrefix(quote);

  return (
    <div className="rounded-xl border border-line bg-bg-elevate/75 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CoinIcon base={pos.base} size={26} />
          <div>
            <div className="font-display text-sm font-bold text-white">
              {pos.base}
              <span className="font-sans text-xs font-normal text-muted">/{quote}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              <span
                className={`tabular rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  pos.side === 'long' ? 'bg-bull/15 text-bull' : 'bg-bear/15 text-bear'
                }`}
              >
                {pos.side === 'long' ? 'Long' : 'Short'}
              </span>
              <button
                type="button"
                onClick={() => onOpenLev(pos)}
                className="tabular inline-flex items-center gap-0.5 rounded-sm border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand dark:border-[#B8FF00]/35 dark:bg-[#B8FF00]/12 dark:text-[#B8FF00]"
              >
                {pos.leverage}x <SlidersHorizontal className="h-2.5 w-2.5" />
              </button>
              <span className="rounded border border-line bg-bg-card px-1.5 py-0.5 text-[10px] text-muted">
                {pos.marginMode === 'cross' ? 'Cross' : 'Iso'}
              </span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className={`tabular text-sm font-bold ${pnlPositive ? 'text-bull' : 'text-bear'}`}>
            {pnlPositive ? '+' : ''}
            {metrics.pnl.toFixed(2)}
          </div>
          <div className={`tabular text-[11px] font-semibold ${pnlPositive ? 'text-bull/85' : 'text-bear/85'}`}>
            {formatPct(metrics.roe)} ROE
          </div>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-2 rounded-lg border border-line/70 bg-bg-card px-2.5 py-2 text-[11px]">
        <Stat label="Size" value={`${pos.size.toFixed(0)}`} />
        <Stat label="Entry" value={`${prefix}${formatPrice(pos.entryPrice, pos.symbol)}`} />
        <Stat label="Mark" value={`${prefix}${formatPrice(mark, pos.symbol)}`} />
        <Stat
          label="Liq."
          value={`${prefix}${formatPrice(metrics.liquidationPrice, pos.symbol)}`}
          valueClass="text-bear"
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <span className="tabular">
          Margin: <strong className="text-white">{pos.margin.toFixed(2)} USDT</strong>
        </span>
        <MarginRatioBar ratio={metrics.marginRatio} />
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onOpenLev(pos)}
          className="rounded-lg border border-line bg-bg-card py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50"
        >
          Leverage
        </button>
        {pos.marginMode === 'isolated' && (
          <button
            type="button"
            onClick={() => onOpenMargin(pos)}
            className="rounded-lg border border-line bg-bg-card py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50"
          >
            ± Margin
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenTpSl(pos)}
          className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-card py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50"
        >
          <Target className="h-3 w-3 text-brand" /> TP/SL
        </button>
        <button
          type="button"
          onClick={() => onOpenPartial(pos)}
          className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-card py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50"
        >
          <Scissors className="h-3 w-3 text-muted" /> Partial
        </button>
        <button
          type="button"
          onClick={() => onReverse(pos, mark)}
          disabled={reversing}
          className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-card py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 disabled:opacity-45"
        >
          {reversing ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ArrowLeftRight className="h-3 w-3 text-brand" />
          )}
          Reverse
        </button>
        <button
          type="button"
          onClick={() => onToggleLimitClose(pos.id)}
          className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
            limitOpen
              ? 'border-brand bg-brand/15 text-brand'
              : 'border-line bg-bg-card text-white hover:border-brand/50'
          }`}
        >
          Close @ Limit
        </button>
        <button
          type="button"
          onClick={() => onClose(pos.id, mark)}
          className="col-span-3 rounded border border-bear/35 bg-bear/10 py-1.5 text-[11px] font-bold text-bear transition-colors hover:bg-bear hover:text-white"
        >
          Close @ Market
        </button>
      </div>

      {limitOpen && (
        <div className="mt-2.5">
          <CloseLimitInlineBar
            pos={pos}
            markPrice={mark}
            onCancel={() => onToggleLimitClose(null)}
            onSubmit={(limitPrice) => onSubmitLimitClose(pos, limitPrice)}
          />
        </div>
      )}
    </div>
  );
});

function CloseLimitInlineBar({
  pos,
  markPrice,
  onCancel,
  onSubmit,
}: {
  pos: FuturesPosition;
  markPrice: number;
  onCancel: () => void;
  onSubmit: (limitPrice: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [priceInput, setPriceInput] = useState(() =>
    String(Number(markPrice.toPrecision(7))),
  );
  const [submitting, setSubmitting] = useState(false);

  const parsedPrice = parseFloat(priceInput) || 0;
  const dir = pos.side === 'long' ? 1 : -1;
  const estPnl = parsedPrice > 0 ? (parsedPrice - pos.entryPrice) * pos.qty * dir : 0;
  const quote = resolveQuote(pos.symbol);
  const prefix = quotePrefix(quote);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedPrice <= 0 || submitting) return;
    setSubmitting(true);
    await onSubmit(parsedPrice);
    setSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/35 bg-bg-card px-3 py-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-white">
          Reduce-Only Limit Close ({pos.side === 'long' ? 'Sell' : 'Buy'} {pos.qty.toFixed(4)} {pos.base})
        </span>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-input px-2 py-1 focus-within:border-brand">
          <span className="text-muted">{prefix}</span>
          <input
            type="number"
            step="any"
            min="0"
            value={priceInput}
            onChange={(e) => setPriceInput(e.target.value)}
            className="tabular w-24 bg-transparent font-bold text-white focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setPriceInput(String(Number(markPrice.toPrecision(7))))}
          className="rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:text-white"
        >
          Mark
        </button>
        <button
          type="button"
          onClick={() =>
            setPriceInput(
              String(Number((markPrice * (pos.side === 'long' ? 1.005 : 0.995)).toPrecision(7))),
            )
          }
          className="rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-bull hover:border-bull/50"
        >
          {pos.side === 'long' ? '+0.5%' : '-0.5%'}
        </button>
        <span className={`tabular font-semibold ${estPnl >= 0 ? 'text-bull' : 'text-bear'}`}>
          Est. PnL: {estPnl >= 0 ? '+' : ''}
          {estPnl.toFixed(2)} USDT
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-line bg-bg-elevate px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-white"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={parsedPrice <= 0 || submitting}
          className="rounded-lg bg-brand px-3 py-1 text-[11px] font-bold text-onBrand transition-opacity hover:opacity-90 disabled:opacity-45"
        >
          {submitting ? 'Placing...' : 'Place Limit Close'}
        </button>
      </div>
    </form>
  );
}

const Stat = memo(function Stat({
  label,
  value,
  valueClass = 'text-white',
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] text-muted">{label}</div>
      <div className={`tabular mt-0.5 truncate font-semibold ${valueClass}`}>{value}</div>
    </div>
  );
});

const MarginRatioBar = memo(function MarginRatioBar({ ratio }: { ratio: number }) {
  const pct = Math.min(Math.max(ratio * 100, 0), 100);
  const scale = pct / 100;
  const color = pct > 80 ? 'bg-bear' : pct > 45 ? 'bg-amber-500' : 'bg-bull';
  return (
    <div className="flex items-center justify-end gap-1.5">
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-bg-input">
        <div
          className={`h-full w-full origin-left ${color} transition-transform duration-150`}
          style={{ transform: `scaleX(${scale})`, willChange: 'transform' }}
        />
      </div>
      <span className="tabular text-[11px] font-medium text-muted">{pct.toFixed(1)}%</span>
    </div>
  );
});

function PartialCloseModal({
  position,
  markPrice,
  onClose,
  onConfirm,
}: {
  position: FuturesPosition;
  markPrice: number;
  onClose: () => void;
  onConfirm: (ratio: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [ratio, setRatio] = useState(0.5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const quote = resolveQuote(position.symbol);
  const prefix = quotePrefix(quote);
  const dir = position.side === 'long' ? 1 : -1;
  const closeQty = position.qty * ratio;
  const closeNotional = position.size * ratio;
  const closeMargin = position.margin * ratio;
  const estPnl = (markPrice - position.entryPrice) * closeQty * dir;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || ratio <= 0 || ratio > 1) return;
    setSubmitting(true);
    setError(null);
    const res = await onConfirm(ratio);
    setSubmitting(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error ?? 'Failed to partial close position');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Partial Close Position"
    >
      <div className="modal-fade-in absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="modal-panel-in okx-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Partial Close · {position.base}/{quote}
            </h3>
            <p className="text-[11px] text-muted">
              {position.side === 'long' ? 'Long' : 'Short'} {position.leverage}x · Mark{' '}
              {prefix}
              {formatPrice(markPrice, position.symbol)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close partial close modal"
            className="rounded-lg border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Close Percentage</span>
            <span className="tabular text-base font-bold text-brand">
              {Math.round(ratio * 100)}%
            </span>
          </div>

          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={Math.round(ratio * 100)}
            onChange={(e) => {
              setRatio(Number(e.target.value) / 100);
              setError(null);
            }}
            className="w-full cursor-pointer"
            style={{ accentColor: '#F6465D' }}
          />

          <div className="grid grid-cols-4 gap-1.5">
            {PARTIAL_RATIOS.map((r) => {
              const active = Math.abs(ratio - r) < 0.01;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRatio(r);
                    setError(null);
                  }}
                  className={`tabular rounded-lg border py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border-brand bg-brand text-onBrand'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/45 hover:text-white'
                  }`}
                >
                  {r === 1 ? '100%' : `${Math.round(r * 100)}%`}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Close Qty</span>
              <span className="tabular font-semibold text-white">
                {closeQty.toFixed(4)} {position.base}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Close Notional</span>
              <span className="tabular font-semibold text-white">
                {closeNotional.toFixed(2)} USDT
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Released Margin</span>
              <span className="tabular font-semibold text-white">
                {closeMargin.toFixed(2)} USDT
              </span>
            </div>
            <div className="flex justify-between border-t border-line/70 pt-2">
              <span className="text-muted">Est. Realized PnL</span>
              <span
                className={`tabular font-bold ${estPnl >= 0 ? 'text-bull' : 'text-bear'}`}
              >
                {estPnl >= 0 ? '+' : ''}
                {estPnl.toFixed(2)} USDT
              </span>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2 text-xs font-medium text-bear">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-force-white="true"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-bear py-2.5 text-xs font-bold text-white transition-colors hover:bg-bearDim disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Close {Math.round(ratio * 100)}% @ Market
          </button>
        </div>
      </form>
    </div>
  );
}

function AdjustLeverageModal({
  position,
  availableMargin,
  onClose,
  onConfirm,
}: {
  position: FuturesPosition;
  availableMargin: number;
  onClose: () => void;
  onConfirm: (newLev: number, maxLev: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const maxLev = resolveMaxLeverage(position.symbol);
  const chips = useMemo(() => buildLeverageChips(maxLev), [maxLev]);
  const [nextLev, setNextLev] = useState(() => Math.min(position.leverage, maxLev));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const quote = resolveQuote(position.symbol);
  const prefix = quotePrefix(quote);
  const newMargin = position.size / Math.max(nextLev, 1);
  const deltaMargin = newMargin - position.margin;
  const insufficient = deltaMargin > availableMargin + 1e-6;
  const currentLiq = estimateLiqPrice(position, position.margin);
  const nextLiq = estimateLiqPrice(position, newMargin);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (insufficient || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await onConfirm(nextLev, maxLev);
    setSubmitting(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error ?? 'Failed to adjust leverage');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust Position Leverage"
    >
      <div className="modal-fade-in absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="modal-panel-in okx-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Adjust Leverage · {position.base}/{quote}
            </h3>
            <p className="text-[11px] text-muted">
              {position.side === 'long' ? 'Long' : 'Short'} · Current {position.leverage}x · Max{' '}
              {maxLev}x
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close adjust leverage modal"
            className="rounded-lg border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Target Leverage (1x–{maxLev}x)</span>
            <span className="tabular text-base font-bold text-brand">{nextLev}x</span>
          </div>

          <input
            type="range"
            min={1}
            max={maxLev}
            step={1}
            value={nextLev}
            onChange={(e) => {
              setNextLev(Math.min(maxLev, Math.max(1, Number(e.target.value))));
              setError(null);
            }}
            className="w-full cursor-pointer"
            style={{ accentColor: '#B8FF00' }}
          />

          <div className="grid grid-cols-4 gap-1.5">
            {chips.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setNextLev(l);
                  setError(null);
                }}
                className={`tabular rounded-lg border py-1.5 text-xs font-bold transition-colors ${
                  nextLev === l
                    ? 'border-brand bg-brand text-onBrand'
                    : 'border-line bg-bg-elevate text-muted hover:border-brand/45 hover:text-white'
                }`}
              >
                {l}x
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Position Notional</span>
              <span className="tabular font-semibold text-white">{position.size.toFixed(2)} USDT</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Margin Required</span>
              <span className="tabular font-semibold text-white">
                {position.margin.toFixed(2)} →{' '}
                <span className={deltaMargin > 0 ? 'text-amber-400' : 'text-bull'}>
                  {newMargin.toFixed(2)} USDT
                </span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Margin Delta</span>
              <span
                className={`tabular font-semibold ${
                  deltaMargin > 0 ? 'text-bear' : deltaMargin < 0 ? 'text-bull' : 'text-muted'
                }`}
              >
                {deltaMargin > 0 ? `+${deltaMargin.toFixed(2)}` : deltaMargin.toFixed(2)} USDT
              </span>
            </div>
            <div className="flex justify-between border-t border-line/70 pt-2">
              <span className="text-muted">Est. Liq. Price</span>
              <span className="tabular font-semibold text-bear">
                {prefix}
                {formatPrice(currentLiq, position.symbol)} → {prefix}
                {formatPrice(nextLiq, position.symbol)}
              </span>
            </div>
          </div>

          {(insufficient || error) && (
            <div className="flex items-center gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2 text-xs font-medium text-bear">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error ?? `Insufficient available margin (${availableMargin.toFixed(2)} USDT free)`}
            </div>
          )}

          <button
            type="submit"
            disabled={insufficient || submitting || nextLev === position.leverage}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Confirm {nextLev}x Leverage
          </button>
        </div>
      </form>
    </div>
  );
}

function AdjustMarginModal({
  position,
  availableMargin,
  onClose,
  onConfirm,
}: {
  position: FuturesPosition;
  availableMargin: number;
  onClose: () => void;
  onConfirm: (delta: number) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [mode, setMode] = useState<'add' | 'reduce'>('add');
  const [amountInput, setAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const quote = resolveQuote(position.symbol);
  const prefix = quotePrefix(quote);
  const minMargin = Math.max(
    position.size / Math.max(position.leverage, 1),
    position.size * MAINTENANCE_MARGIN_RATE * 2,
  );
  const maxAdd = Math.max(availableMargin, 0);
  const maxReduce = Math.max(position.margin - minMargin, 0);
  const maxForMode = mode === 'add' ? maxAdd : maxReduce;

  const rawAmount = parseFloat(amountInput) || 0;
  const delta = mode === 'add' ? rawAmount : -rawAmount;
  const previewMargin = Math.max(position.margin + delta, 0);
  const currentLiq = estimateLiqPrice(position, position.margin);
  const nextLiq = estimateLiqPrice(position, previewMargin);

  const invalid =
    rawAmount <= 0 ||
    (mode === 'add' && rawAmount > maxAdd + 1e-6) ||
    (mode === 'reduce' && rawAmount > maxReduce + 1e-6);

  const setPct = (pct: number) => {
    const val = (maxForMode * pct) / 100;
    setAmountInput(val > 0 ? (Math.floor(val * 100) / 100).toFixed(2) : '0.00');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await onConfirm(delta);
    setSubmitting(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error ?? 'Failed to adjust margin');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust Isolated Margin"
    >
      <div className="modal-fade-in absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="modal-panel-in okx-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h3 className="font-display text-sm font-bold text-white">
              Adjust Isolated Margin · {position.base}/{quote}
            </h3>
            <p className="text-[11px] text-muted">
              Current Margin: {position.margin.toFixed(2)} USDT
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close adjust margin modal"
            className="rounded-lg border border-line bg-bg-elevate p-1.5 text-muted transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-input p-1">
            <button
              type="button"
              onClick={() => {
                setMode('add');
                setAmountInput('');
                setError(null);
              }}
              data-force-white={mode === 'add' ? 'true' : undefined}
              className={`rounded py-1.5 text-xs font-bold transition-colors ${
                mode === 'add' ? 'bg-bull text-white' : 'text-muted hover:text-white'
              }`}
            >
              Add Margin
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reduce');
                setAmountInput('');
                setError(null);
              }}
              data-force-white={mode === 'reduce' ? 'true' : undefined}
              className={`rounded py-1.5 text-xs font-bold transition-colors ${
                mode === 'reduce' ? 'bg-bear text-white' : 'text-muted hover:text-white'
              }`}
            >
              Reduce Margin
            </button>
          </div>

          <div className="rounded-xl border border-line bg-bg-input px-3.5 py-2.5 focus-within:border-brand">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>{mode === 'add' ? 'Amount to Add (USDT)' : 'Amount to Reduce (USDT)'}</span>
              <span className="tabular">Max {maxForMode.toFixed(2)}</span>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setError(null);
              }}
              placeholder="0.00"
              className="tabular mt-1 w-full bg-transparent text-base font-bold text-white placeholder:text-muted focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setPct(pct)}
                className="tabular rounded-lg border border-line bg-bg-elevate py-1.5 text-xs font-semibold text-muted transition-colors hover:border-brand/45 hover:text-white"
              >
                {pct === 100 ? 'Max' : `${pct}%`}
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Position Margin</span>
              <span className="tabular font-semibold text-white">
                {position.margin.toFixed(2)} →{' '}
                <span className={mode === 'add' ? 'text-bull' : 'text-amber-400'}>
                  {previewMargin.toFixed(2)} USDT
                </span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Est. New Liq. Price</span>
              <span className="tabular font-semibold text-bear">
                {prefix}
                {formatPrice(currentLiq, position.symbol)} → {prefix}
                {formatPrice(nextLiq, position.symbol)}
              </span>
            </div>
            <div className="flex justify-between border-t border-line/70 pt-2">
              <span className="text-muted">Min Required Margin</span>
              <span className="tabular font-medium text-muted">{minMargin.toFixed(2)} USDT</span>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2 text-xs font-medium text-bear">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={invalid || submitting}
            data-force-white="true"
            className={`flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              mode === 'add' ? 'bg-bull hover:bg-bullDim' : 'bg-bear hover:bg-bearDim'
            }`}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {mode === 'add' ? 'Add Margin' : 'Reduce Margin'}
          </button>
        </div>
      </form>
    </div>
  );
}
