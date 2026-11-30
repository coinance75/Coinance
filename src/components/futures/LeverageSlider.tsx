import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { formatPrice } from '@/utils/format';

interface LeverageSliderProps {
  leverage: number;
  onChange: (l: number) => void;
  entryPrice: number;
  side: 'long' | 'short';
}

const LEVERAGE_STEPS = [1, 2, 3, 5, 10, 20, 25, 50, 75, 100, 125];

export function LeverageSlider({ leverage, onChange, entryPrice, side }: LeverageSliderProps) {
  const liquidationPrice = useMemo(() => {
    const mmr = 0.005;
    const priceMove = entryPrice > 0 ? (entryPrice * (1 - mmr)) / leverage : 0;
    return side === 'long'
      ? Math.max(entryPrice - priceMove, 0)
      : entryPrice + priceMove;
  }, [entryPrice, leverage, side]);

  const liqPct =
    entryPrice > 0 ? Math.abs(((liquidationPrice - entryPrice) / entryPrice) * 100) : 0;
  const riskLevel = leverage >= 75 ? 'extreme' : leverage >= 25 ? 'high' : leverage >= 10 ? 'medium' : 'low';
  const riskColor = {
    low: 'text-bull',
    medium: 'text-brand',
    high: 'text-orange-400',
    extreme: 'text-bear',
  }[riskLevel];

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-line/70 bg-bg-elevate/65 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">Leverage</span>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-line/70 bg-bg-card/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            {riskLevel}
          </span>
          <span className={`tabular text-sm font-bold ${riskColor}`}>{leverage}x</span>
        </div>
      </div>
      <input
        type="range"
        min={1}
        max={125}
        step={1}
        value={leverage}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
        style={{ accentColor: '#FB5577' }}
      />
      <div className="flex flex-wrap gap-1">
        {LEVERAGE_STEPS.map((l) => (
          <button
            type="button"
            key={l}
            onClick={() => onChange(l)}
            className={`tabular rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-all ${
              leverage === l
                ? 'border-transparent bg-gradient-to-r from-brand to-brand-400 text-onBrand shadow-sm'
                : 'border-line/70 bg-bg-card/80 text-muted hover:border-brand/40 hover:text-white'
            }`}
          >
            {l}x
          </button>
        ))}
      </div>
      {entryPrice > 0 && (
        <div className="mt-0.5 flex items-center gap-2 rounded-xl border border-bear/30 bg-bear/10 px-3 py-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-bear" />
          <div className="flex w-full items-center justify-between text-[11px]">
            <span className="font-medium text-bear">
              Est. Liq ({side === 'long' ? 'Long' : 'Short'})
            </span>
            <span className="tabular font-semibold text-bear">
              ${formatPrice(liquidationPrice)}{' '}
              <span className="text-bear/70">
                ({side === 'long' ? '-' : '+'}
                {liqPct.toFixed(1)}%)
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
