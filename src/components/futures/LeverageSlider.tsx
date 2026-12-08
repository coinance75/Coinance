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
  maxLeverage?: number;
  showLiqPreview?: boolean;
}

const PRESET_MAP: Record<number, number[]> = {
  125: [1, 5, 10, 20, 50, 100, 125],
  100: [1, 5, 10, 20, 50, 75, 100],
  75: [1, 5, 10, 20, 30, 50, 75],
  50: [1, 3, 5, 10, 20, 30, 50],
  30: [1, 2, 5, 10, 15, 20, 30],
  20: [1, 2, 3, 5, 10, 15, 20],
};

const ALL_CANDIDATE_PRESETS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 50, 75, 100, 125];
const MAINTENANCE_MARGIN_RATE = 0.005;

function buildPresets(maxLeverage: number): number[] {
  if (PRESET_MAP[maxLeverage]) return PRESET_MAP[maxLeverage];
  const filtered = ALL_CANDIDATE_PRESETS.filter((p) => p <= maxLeverage);
  if (!filtered.includes(maxLeverage)) filtered.push(maxLeverage);
  if (filtered.length <= 7) return filtered;
  // Pick 7 evenly distributed presets preserving 1 and maxLeverage
  const out = [filtered[0]];
  const step = (filtered.length - 1) / 6;
  for (let i = 1; i < 6; i++) {
    out.push(filtered[Math.round(i * step)]);
  }
  out.push(filtered[filtered.length - 1]);
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

export const LeverageSlider = memo(function LeverageSlider({
  leverage,
  onChange,
  entryPrice,
  side,
  symbol,
  quote = 'USDT',
  maxLeverage = 125,
  showLiqPreview = true,
}: LeverageSliderProps) {
  const effectiveMax = Math.max(1, Math.min(125, Math.round(maxLeverage)));
  const clampedLeverage = Math.min(effectiveMax, Math.max(1, Math.round(leverage)));

  const presets = useMemo(() => buildPresets(effectiveMax), [effectiveMax]);

  const liquidationPrice = useMemo(() => {
    const priceMove =
      entryPrice > 0
        ? (entryPrice * (1 - MAINTENANCE_MARGIN_RATE)) / Math.max(clampedLeverage, 1)
        : 0;
    return side === 'long' ? Math.max(entryPrice - priceMove, 0) : entryPrice + priceMove;
  }, [entryPrice, clampedLeverage, side]);

  const liqPct =
    entryPrice > 0 ? Math.abs(((liquidationPrice - entryPrice) / entryPrice) * 100) : 0;

  const riskLevel =
    clampedLeverage >= 75
      ? 'Extreme'
      : clampedLeverage >= 25
        ? 'High'
        : clampedLeverage >= 10
          ? 'Medium'
          : 'Low';
  const riskClass =
    clampedLeverage >= 75
      ? 'border-bear/35 bg-bear/10 text-bear'
      : clampedLeverage >= 25
        ? 'border-amber-500/35 bg-amber-500/10 text-amber-500'
        : clampedLeverage >= 10
          ? 'border-brand/35 bg-brand/10 text-brand'
          : 'border-bull/35 bg-bull/10 text-bull';

  const clampLev = (next: number) => {
    const rounded = Math.round(next);
    onChange(Math.min(effectiveMax, Math.max(1, rounded)));
  };

  const prefix = quotePrefix(quote);

  return (
    <div className="flex flex-col gap-2 rounded border border-line bg-bg-elevate p-2.5 dark:border-[#22252C] dark:bg-[#121316]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-muted">Leverage</span>
          <span className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-bold ${riskClass}`}>
            {riskLevel}
          </span>
          <span className="tabular rounded-sm border border-line bg-bg-card px-1.5 py-0.5 text-[9px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#0A0B0D]">
            Max {effectiveMax}x
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Decrease leverage"
            onClick={() => clampLev(clampedLeverage - 1)}
            disabled={clampedLeverage <= 1}
            className="flex h-6 w-6 items-center justify-center rounded-sm border border-line bg-bg-input text-muted transition-colors hover:border-brand/50 hover:text-white disabled:opacity-40 dark:border-[#22252C] dark:bg-[#1E2026]"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="tabular min-w-[44px] text-center text-xs font-bold text-brand dark:text-[#B8FF00]">
            {clampedLeverage}x
          </span>
          <button
            type="button"
            aria-label="Increase leverage"
            onClick={() => clampLev(clampedLeverage + 1)}
            disabled={clampedLeverage >= effectiveMax}
            className="flex h-6 w-6 items-center justify-center rounded-sm border border-line bg-bg-input text-muted transition-colors hover:border-brand/50 hover:text-white disabled:opacity-40 dark:border-[#22252C] dark:bg-[#1E2026]"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      <input
        type="range"
        min={1}
        max={effectiveMax}
        step={1}
        value={clampedLeverage}
        onChange={(e) => clampLev(Number(e.target.value))}
        aria-label="Leverage slider"
        className="w-full cursor-pointer"
        style={{ accentColor: side === 'long' ? '#00C076' : '#F6465D' }}
      />

      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${presets.length}, minmax(0, 1fr))` }}
      >
        {presets.map((l) => {
          const active = clampedLeverage === l;
          return (
            <button
              type="button"
              key={l}
              onClick={() => clampLev(l)}
              className={`tabular rounded-sm border py-1 text-[10px] font-bold transition-colors ${
                active
                  ? 'border-brand bg-brand text-onBrand'
                  : 'border-line bg-bg-card text-muted hover:border-brand/45 hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]'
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
