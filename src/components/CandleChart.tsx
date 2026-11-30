import { useEffect, useRef } from 'react';
import {
  createChart,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Timeframe } from '@/types';
import type { Candle } from '@/hooks/useCandles';
import { useTheme } from '@/context/ThemeContext';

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
}

const UP = '#0ECB81';
const DOWN = '#F6465D';

export function CandleChart({ candles, timeframe, onTimeframeChange }: CandleChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const prevFirstTimeRef = useRef<number | null>(null);
  const prevCountRef = useRef<number>(0);

  // Create the chart once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const isDark = theme === 'dark';
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#181A20' : '#FFFFFF' },
        textColor: isDark ? '#848E9C' : '#6B7087',
        fontFamily: "'Inter', system-ui, sans-serif",
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(43,49,57,0.4)' : 'rgba(222,225,236,0.7)' },
        horzLines: { color: isDark ? 'rgba(43,49,57,0.4)' : 'rgba(222,225,236,0.7)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? '#848E9C' : '#9CA3AF', width: 1, style: 2 },
        horzLine: { color: isDark ? '#848E9C' : '#9CA3AF', width: 1, style: 2 },
      },
      rightPriceScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC' },
      timeScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC', timeVisible: true, secondsVisible: false },
      width: el.clientWidth,
      height: el.clientHeight,
    });
    const series = chart.addCandlestickSeries({
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });
    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        chart.applyOptions({ width: e.contentRect.width, height: e.contentRect.height });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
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
        background: { type: ColorType.Solid, color: isDark ? '#181A20' : '#FFFFFF' },
        textColor: isDark ? '#848E9C' : '#6B7087',
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(43,49,57,0.4)' : 'rgba(222,225,236,0.7)' },
        horzLines: { color: isDark ? 'rgba(43,49,57,0.4)' : 'rgba(222,225,236,0.7)' },
      },
      rightPriceScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC' },
      timeScale: { borderColor: isDark ? '#2B3139' : '#DEE1EC' },
    });
  }, [theme]);

  // Push candle data; update only the last (forming) candle when its series
  // already exists to avoid full re-render flicker.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series || candles.length === 0) return;
    const firstTime = candles[0].time as number;
    const last = candles[candles.length - 1];
    const isIncremental =
      prevFirstTimeRef.current === firstTime &&
      (prevCountRef.current === candles.length || prevCountRef.current + 1 === candles.length);

    if (isIncremental) {
      series.update({
        time: last.time as UTCTimestamp,
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
      });
    } else {
      series.setData(
        candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
    }
    prevFirstTimeRef.current = firstTime;
    prevCountRef.current = candles.length;
  }, [candles]);

  return (
    <div className="flex flex-col rounded-2xl border border-line/70 bg-bg-card shadow-card">
      <div className="flex items-center gap-1 border-b border-line/60 px-3 py-2">
        {TIMEFRAMES.map((tf) => {
          const active = tf.id === timeframe;
          return (
            <button
              key={tf.id}
              onClick={() => onTimeframeChange(tf.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                active ? 'bg-brand text-onBrand' : 'text-muted hover:text-white'
              }`}
            >
              {tf.label}
            </button>
          );
        })}
      </div>
      <div ref={containerRef} className="h-[320px] w-full md:h-[420px]" />
    </div>
  );
}
