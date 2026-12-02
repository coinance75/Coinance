import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart,
  ColorType,
  CrosshairMode,
  LineStyle,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Timeframe } from '@/types';
import type { Candle } from '@/hooks/useCandles';
import { useTheme } from '@/context/ThemeContext';
import { formatCompact, formatPct, formatPrice } from '@/utils/format';

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: '1m', label: '1m' },
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1H', label: '1H' },
  { id: '4H', label: '4H' },
  { id: '1D', label: '1D' },
];

interface CandleChartProps {
  candles: Candle[];
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  symbol?: string;
}

interface OhlcvBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const UP = '#0ECB81';
const DOWN = '#F6465D';
const VOL_UP = 'rgba(14, 203, 129, 0.35)';
const VOL_DOWN = 'rgba(246, 70, 93, 0.35)';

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

function chartPrecision(price: number, symbol?: string): number {
  const upper = symbol?.toUpperCase() ?? '';
  if (FOUR_DEC_FX.has(upper)) return 4;
  if (THREE_DEC_SYM.has(upper)) return 3;
  if (TWO_DEC_SYM.has(upper)) return 2;
  const abs = Math.abs(price);
  if (abs >= 10) return 2;
  if (abs >= 2) return 3;
  if (abs >= 0.01) return 4;
  if (abs >= 0.0001) return 6;
  return 8;
}

export const CandleChart = memo(function CandleChart({
  candles,
  timeframe,
  onTimeframeChange,
  symbol,
}: CandleChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const prevFirstTimeRef = useRef<number | null>(null);
  const prevCountRef = useRef<number>(0);
  const prevSymbolRef = useRef<string | undefined>(symbol);
  const [hoverBar, setHoverBar] = useState<OhlcvBar | null>(null);

  const latestCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const activeBar: OhlcvBar | null = hoverBar ?? latestCandle;

  // Create chart, candlestick series, and bottom-18% volume histogram once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isDark = theme === 'dark';

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#12151B' : '#FFFFFF' },
        textColor: isDark ? '#848E9C' : '#6B7087',
        fontFamily: "'JetBrains Mono', 'Inter', system-ui, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(43,49,57,0.35)' : 'rgba(222,225,236,0.65)' },
        horzLines: { color: isDark ? 'rgba(43,49,57,0.35)' : 'rgba(222,225,236,0.65)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? '#5E6673' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#2B3139' : '#374151',
        },
        horzLine: {
          color: isDark ? '#5E6673' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#2B3139' : '#374151',
        },
      },
      rightPriceScale: {
        borderColor: isDark ? '#2B3139' : '#DEE1EC',
        scaleMargins: { top: 0.08, bottom: 0.2 },
      },
      timeScale: {
        borderColor: isDark ? '#2B3139' : '#DEE1EC',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
      priceLineVisible: true,
      lastValueVisible: true,
      priceLineWidth: 1,
      priceLineStyle: LineStyle.Dashed,
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false,
    });

    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
        setHoverBar(null);
        return;
      }
      const cData = param.seriesData.get(candleSeries) as CandlestickData<UTCTimestamp> | undefined;
      const vData = param.seriesData.get(volumeSeries) as HistogramData<UTCTimestamp> | undefined;
      if (!cData) {
        setHoverBar(null);
        return;
      }
      setHoverBar({
        open: cData.open,
        high: cData.high,
        low: cData.low,
        close: cData.close,
        volume: vData?.value ?? 0,
      });
    });

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0 && e.contentRect.height > 0) {
          chart.applyOptions({ width: e.contentRect.width, height: e.contentRect.height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update chart theme dynamically when light/dark mode toggles.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const isDark = theme === 'dark';
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#12151B' : '#FFFFFF' },
        textColor: isDark ? '#848E9C' : '#6B7087',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(43,49,57,0.35)' : 'rgba(222,225,236,0.65)' },
        horzLines: { color: isDark ? 'rgba(43,49,57,0.35)' : 'rgba(222,225,236,0.65)' },
      },
      rightPriceScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC' },
      timeScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC' },
    });
  }, [theme]);

  // Apply asset-aware priceFormat precision when symbol or price scale changes.
  const precision = useMemo(
    () => chartPrecision(latestCandle?.close ?? 100, symbol),
    [latestCandle?.close, symbol],
  );

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;
    series.applyOptions({
      priceFormat: {
        type: 'price',
        precision,
        minMove: Number(Math.pow(10, -precision).toFixed(precision)),
      },
    });
  }, [precision]);

  // Push candle + volume data incrementally on ticks to prevent flicker.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!candleSeries || !volumeSeries || candles.length === 0) return;

    const firstTime = candles[0].time as number;
    const last = candles[candles.length - 1];
    const sameSymbol = prevSymbolRef.current === symbol;
    const isIncremental =
      sameSymbol &&
      prevFirstTimeRef.current === firstTime &&
      (prevCountRef.current === candles.length || prevCountRef.current + 1 === candles.length);

    if (isIncremental) {
      candleSeries.update({
        time: last.time,
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
      });
      volumeSeries.update({
        time: last.time,
        value: last.volume,
        color: last.close >= last.open ? VOL_UP : VOL_DOWN,
      });
    } else {
      candleSeries.setData(
        candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      volumeSeries.setData(
        candles.map((c) => ({
          time: c.time,
          value: c.volume,
          color: c.close >= c.open ? VOL_UP : VOL_DOWN,
        })),
      );
      chartRef.current?.timeScale().scrollToRealTime();
      setHoverBar(null);
    }

    prevFirstTimeRef.current = firstTime;
    prevCountRef.current = candles.length;
    prevSymbolRef.current = symbol;
  }, [candles, symbol]);

  const barUp = activeBar ? activeBar.close >= activeBar.open : true;
  const barPct =
    activeBar && activeBar.open > 0
      ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
      : 0;
  const barTone = barUp ? 'text-bull' : 'text-bear';

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-bg-card shadow-card">
      {/* Top toolbar: timeframe buttons + OHLCV readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div className="flex items-center gap-0.5">
          {TIMEFRAMES.map((tf) => {
            const active = tf.id === timeframe;
            return (
              <button
                type="button"
                key={tf.id}
                onClick={() => onTimeframeChange(tf.id)}
                className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-brand text-onBrand'
                    : 'text-muted hover:bg-bg-hover hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>

        {activeBar && (
          <div className="tabular flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
            <span className="text-muted">
              O <span className={barTone}>{formatPrice(activeBar.open, symbol)}</span>
            </span>
            <span className="text-muted">
              H <span className={barTone}>{formatPrice(activeBar.high, symbol)}</span>
            </span>
            <span className="text-muted">
              L <span className={barTone}>{formatPrice(activeBar.low, symbol)}</span>
            </span>
            <span className="text-muted">
              C <span className={barTone}>{formatPrice(activeBar.close, symbol)}</span>
            </span>
            <span className={`font-semibold ${barTone}`}>{formatPct(barPct)}</span>
            <span className="hidden text-muted sm:inline">
              Vol <span className="text-white">{formatCompact(activeBar.volume)}</span>
            </span>
          </div>
        )}
      </div>

      <div ref={containerRef} className="h-[320px] w-full md:h-[430px]" />
    </div>
  );
});
