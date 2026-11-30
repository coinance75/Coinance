import { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, AlertCircle, Settings2, Wallet } from 'lucide-react';
import type { Coin, TickerPrice, PositionSide } from '@/types';
import { useFutures } from '@/context/FuturesContext';
import { MarginModeModal } from '@/components/futures/MarginModeModal';
import { LeverageSlider } from '@/components/futures/LeverageSlider';

interface FuturesOrderPanelProps {
  coin: Coin;
  prices: Record<string, TickerPrice>;
}

const PCT_BUTTONS = [25, 50, 75, 100];

export function FuturesOrderPanel({ coin, prices }: FuturesOrderPanelProps) {
  const uid = useId();
  const { marginMode, leverage, setMarginMode, setLeverage, availableMargin, openPosition } =
    useFutures();
  const [marginOpen, setMarginOpen] = useState(false);
  const [previewSide, setPreviewSide] = useState<PositionSide>('long');
  const [marginInput, setMarginInput] = useState<string>('');
  const [sliderPct, setSliderPct] = useState(0);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const tp = prices[coin.symbol];
  const livePrice = tp?.price ?? coin.price;
  const margin = parseFloat(marginInput) || 0;
  const notional = margin * leverage;
  const qty = livePrice > 0 ? notional / livePrice : 0;

  const showToast = (kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const handlePct = (pct: number) => {
    setSliderPct(pct);
    const m = (availableMargin * pct) / 100;
    setMarginInput(m.toFixed(2));
  };

  const canSubmit = useMemo(() => {
    return margin > 0 && margin <= availableMargin && leverage >= 1 && leverage <= 125;
  }, [margin, availableMargin, leverage]);

  const handleOpen = async (side: PositionSide) => {
    const res = await openPosition({
      symbol: coin.symbol,
      base: coin.base,
      side,
      marginMode,
      leverage,
      margin,
      entryPrice: livePrice,
    });
    if (res.ok) {
      showToast('ok', `${side === 'long' ? 'Long' : 'Short'} ${coin.base} opened at ${leverage}x`);
      setMarginInput('');
      setSliderPct(0);
    } else {
      showToast('err', res.error ?? 'Open failed');
    }
  };

  return (
    <div className="glass-panel-elevated relative flex flex-col overflow-hidden rounded-2xl">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
          previewSide === 'long' ? 'via-bull/60' : 'via-brand/60'
        } to-transparent transition-colors`}
      />

      {/* Margin mode + leverage header + Long/Short animated toggle */}
      <div className="flex items-center gap-2 border-b border-line/60 p-3">
        <button
          type="button"
          onClick={() => setMarginOpen(true)}
          className="glass-panel flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover/70"
        >
          <Settings2 className="h-3.5 w-3.5 text-brand" />
          <span>{marginMode === 'cross' ? 'Cross' : 'Isolated'}</span>
          <span className="tabular font-bold text-brand">· {leverage}x</span>
        </button>

        <div className="glass-panel ml-auto grid grid-cols-2 gap-0.5 rounded-xl p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setPreviewSide('long')}
            className={`relative rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              previewSide === 'long' ? 'text-onBrand' : 'text-muted hover:text-white'
            }`}
          >
            {previewSide === 'long' && (
              <motion.span
                layoutId={`futures-side-${uid}`}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-bull to-emerald-500 shadow-sm"
              />
            )}
            <span className="relative z-10">Long</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewSide('short')}
            className={`relative rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              previewSide === 'short' ? 'text-onBrand' : 'text-muted hover:text-white'
            }`}
          >
            {previewSide === 'short' && (
              <motion.span
                layoutId={`futures-side-${uid}`}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-bear to-brand shadow-glow-brand"
              />
            )}
            <span className="relative z-10">Short</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 p-3">
        {/* Leverage */}
        <LeverageSlider
          leverage={leverage}
          onChange={setLeverage}
          entryPrice={livePrice}
          side={previewSide}
        />

        {/* Margin input */}
        <div className="rounded-xl border border-line/70 bg-bg-input/75 px-3 py-2 backdrop-blur-md shadow-[inset_0_1px_0_0_rgba(255,255,255,0.45)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] transition-all focus-within:border-brand/70 focus-within:ring-2 focus-within:ring-brand/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted">Margin (USDT)</span>
            <span className="tabular text-[11px] font-medium text-muted">
              Max {availableMargin.toFixed(2)}
            </span>
          </div>
          <input
            type="number"
            value={marginInput}
            onChange={(e) => {
              setMarginInput(e.target.value);
              setSliderPct(0);
            }}
            placeholder="0.00"
            className="tabular mt-1 w-full bg-transparent text-sm font-medium text-white placeholder:text-muted focus:outline-none"
          />
        </div>

        {/* Slider */}
        <div className="px-0.5">
          <input
            type="range"
            min={0}
            max={100}
            value={sliderPct}
            onChange={(e) => handlePct(Number(e.target.value))}
            className="w-full"
            style={{ accentColor: previewSide === 'long' ? '#0ECB81' : '#FB5577' }}
          />
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {PCT_BUTTONS.map((p) => {
              const active = Math.round(sliderPct) === p;
              return (
                <button
                  type="button"
                  key={p}
                  onClick={() => handlePct(p)}
                  className={`tabular rounded-lg border py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'border-brand/45 bg-brand/15 text-brand'
                      : 'border-line/65 bg-bg-elevate/55 text-muted backdrop-blur-sm hover:border-brand/35 hover:text-white'
                  }`}
                >
                  {p}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Size summary */}
        <div className="grid grid-cols-2 gap-2">
          <div className="glass-panel rounded-xl px-3 py-2">
            <div className="text-[11px] font-medium text-muted">Size (USDT)</div>
            <div className="tabular mt-0.5 text-sm font-semibold text-white">
              {notional.toFixed(2)}
            </div>
          </div>
          <div className="glass-panel rounded-xl px-3 py-2">
            <div className="text-[11px] font-medium text-muted">Qty ({coin.base})</div>
            <div className="tabular mt-0.5 text-sm font-semibold text-white">
              {qty.toFixed(4)}
            </div>
          </div>
        </div>

        {/* Balance */}
        <div className="glass-panel flex items-center justify-between rounded-xl px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted">
            <Wallet className="h-3.5 w-3.5 text-brand" /> Available
          </span>
          <span className="tabular font-semibold text-white">
            {availableMargin.toFixed(2)} USDT
          </span>
        </div>

        {/* Long / Short */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!canSubmit}
            onMouseEnter={() => setPreviewSide('long')}
            onFocus={() => setPreviewSide('long')}
            onClick={() => {
              setPreviewSide('long');
              handleOpen('long');
            }}
            className="rounded-xl bg-gradient-to-r from-bull to-emerald-500 py-3 text-sm font-semibold text-onBrand shadow-sm transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Open Long
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onMouseEnter={() => setPreviewSide('short')}
            onFocus={() => setPreviewSide('short')}
            onClick={() => {
              setPreviewSide('short');
              handleOpen('short');
            }}
            className="rounded-xl bg-gradient-to-r from-bear to-brand py-3 text-sm font-semibold text-onBrand shadow-glow-brand transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Open Short
          </button>
        </div>
      </div>

      <MarginModeModal
        open={marginOpen}
        current={marginMode}
        onClose={() => setMarginOpen(false)}
        onSelect={setMarginMode}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className={`absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md ${
              toast.kind === 'ok'
                ? 'border-bull/35 bg-bull/20 text-bull'
                : 'border-bear/35 bg-bear/20 text-bear'
            }`}
          >
            {toast.kind === 'ok' ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
