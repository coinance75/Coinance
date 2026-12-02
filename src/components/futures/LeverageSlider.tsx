import { memo, useMemo } from 'react';
import { AlertTriangle, Minus, Plus } from 'lucide-react';
import { formatPrice, quotePrefix } from '@/utils/format';

interface LeverageSliderProps {
  leverage: number;
  onChange: (l: number) => void;
  entryPrice: number;
  side: 'long' | 'short';
  symbol?: string;
  quote?: string;
  showLiqPreview?: boolean;
}

const LEVERAGE_PRESETS = [1, 5, 10, 20, 50, 100, 125];
const MAINTENANCE_MARGIN_RATE = 0.005;

export const LeverageSlider = memo(function LeverageSlider({
  leverage,
  onChange,
  entryPrice,
  side,
  symbol,
  quote = 'USDT',
  showLiqPreview = true,
}: LeverageSliderProps) {
  const liquidationPrice = useMemo(() => {
    const priceMove =
      entryPrice > 0 ? (entryPrice * (1 - MAINTENANCE_MARGIN_RATE)) / Math.max(leverage, 1) : 0;
    return side === 'long' ? Math.max(entryPrice - priceMove, 0) : entryPrice + priceMove;
  }, [entryPrice, leverage, side]);

  const liqPct =
    entryPrice > 0 ? Math.abs(((liquidationPrice - entryPrice) / entryPrice) * 100) : 0;

  const riskLevel =
    leverage >= 75 ? 'Extreme' : leverage >= 25 ? 'High' : leverage >= 10 ? 'Medium' : 'Low';
  const riskClass =
    leverage >= 75
      ? 'border-bear/35 bg-bear/10 text-bear'
      : leverage >= 25
        ? 'border-amber-500/35 bg-amber-500/10 text-amber-500'
        : leverage >= 10
          ? 'border-brand/35 bg-brand/10 text-brand'
          : 'border-bull/35 bg-bull/10 text-bull';

  const clampLev = (next: number) => {
    const rounded = Math.round(next);
    onChange(Math.min(125, Math.max(1, rounded)));
  };

  const prefix = quotePrefix(quote);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line/85 bg-bg-elevate/90 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-muted">Leverage</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${riskClass}`}>
            {riskLevel}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Decrease leverage"
            onClick={() => clampLev(leverage - 1)}
            disabled={leverage <= 1}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-line bg-bg-card text-muted transition-colors hover:border-brand/50 hover:text-white disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="tabular min-w-[44px] text-center text-xs font-bold text-white">
            {leverage}x
          </span>
          <button
            type="button"
            aria-label="Increase leverage"
            onClick={() => clampLev(leverage + 1)}
            disabled={leverage >= 125}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-line bg-bg-card text-muted transition-colors hover:border-brand/50 hover:text-white disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      <input
        type="range"
        min={1}
        max={125}
        step={1}
        value={leverage}
        onChange={(e) => clampLev(Number(e.target.value))}
        aria-label="Leverage slider"
        className="w-full cursor-pointer"
        style={{ accentColor: side === 'long' ? '#0ECB81' : '#FB5577' }}
      />

      <div className="grid grid-cols-7 gap-1">
        {LEVERAGE_PRESETS.map((l) => {
          const active = leverage === l;
          return (
            <button
              type="button"
              key={l}
              onClick={() => onChange(l)}
              className={`tabular rounded-md border py-1 text-[10px] font-bold transition-colors ${
                active
                  ? 'border-brand bg-brand text-onBrand shadow-sm'
                  : 'border-line/80 bg-bg-card text-muted hover:border-brand/45 hover:text-white'
              }`}
            >
              {l}x
            </button>
          );
        })}
      </div>

      {showLiqPreview && entryPrice > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-bear/25 bg-bear/10 px-2.5 py-1.5 text-[11px]">
          <span className="flex items-center gap-1.5 font-medium text-bear">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            Est. Liq ({side === 'long' ? 'Long' : 'Short'})
          </span>
          <span className="tabular font-semibold text-bear">
            {prefix}
            {formatPrice(liquidationPrice, symbol)}{' '}
            <span className="opacity-75">
              ({side === 'long' ? '-' : '+'}
              {liqPct.toFixed(1)}%)
            </span>
          </span>
        </div>
      )}
    </div>
  );
});
