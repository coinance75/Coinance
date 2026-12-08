import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart,
  ColorType,
  CrosshairMode,
  LineStyle,
  TickMarkType,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Timeframe } from '@/types';
import type { Candle } from '@/hooks/useCandles';
import type {
  CandleIndicators,
  ChartPriceLineSpec,
  DepthPoint,
  IndicatorKey,
  TimeSeriesPoint,
} from '@/realtime/types';
import { useTheme } from '@/context/ThemeContext';
import { formatCompact, formatPct, formatPrice } from '@/utils/format';
import { DepthCanvas } from '@/components/DepthCanvas';

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: '1m', label: '1m' },
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1H', label: '1H' },
  { id: '4H', label: '4H' },
  { id: '1D', label: '1D' },
];

const INDICATOR_KEYS: IndicatorKey[] = ['MA', 'EMA', 'BB', 'VWAP', 'RSI', 'MACD'];

const INDICATOR_COLORS: Record<IndicatorKey, string> = {
  MA: 'text-amber-400 border-amber-400/40 bg-amber-400/10',
  EMA: 'text-cyan-400 border-cyan/40 bg-cyan/10',
  BB: 'text-sky-400 border-sky-400/40 bg-sky-400/10',
  VWAP: 'text-yellow-400 border-yellow-400/40 bg-yellow-400/10',
  RSI: 'text-purple-400 border-purple-400/40 bg-purple-400/10',
  MACD: 'text-emerald-400 border-emerald-400/40 bg-emerald-400/10',
};

export interface CandleChartProps {
  candles: Candle[];
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  symbol?: string;
  indicators?: CandleIndicators;
  depthCurve?: DepthPoint[];
  midPrice?: number;
  priceLines?: ChartPriceLineSpec[];
  onActivePriceChange?: (price: number) => void;
}

interface OhlcvBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

type ChartViewMode = 'chart' | 'depth';

const UP = '#00C076';
const DOWN = '#F6465D';
const VOL_UP = 'rgba(0, 192, 118, 0.32)';
const VOL_DOWN = 'rgba(246, 70, 93, 0.32)';

const MONTHS_UTC = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toUtcDate(time: Time): Date | null {
  if (typeof time === 'number') {
    return new Date(time * 1000);
  }
  if (typeof time === 'string') {
    const parsed = new Date(time);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (time && typeof time === 'object' && 'year' in time) {
    return new Date(Date.UTC(time.year, time.month - 1, time.day));
  }
  return null;
}

function formatUtcCrosshairTime(time: Time): string {
  const d = toUtcDate(time);
  if (!d) return '';
  const yyyy = d.getUTCFullYear();
  const mm = pad2(d.getUTCMonth() + 1);
  const dd = pad2(d.getUTCDate());
  const hh = pad2(d.getUTCHours());
  const min = pad2(d.getUTCMinutes());
  return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

function formatUtcTickMark(time: Time, tickMarkType: TickMarkType): string {
  const d = toUtcDate(time);
  if (!d) return '';
  const yyyy = d.getUTCFullYear();
  const mmm = MONTHS_UTC[d.getUTCMonth()];
  const dd = pad2(d.getUTCDate());
  const hh = pad2(d.getUTCHours());
  const min = pad2(d.getUTCMinutes());
  const ss = pad2(d.getUTCSeconds());

  switch (tickMarkType) {
    case TickMarkType.Year:
      return `${yyyy}`;
    case TickMarkType.Month:
      return `${mmm} '${String(yyyy).slice(-2)}`;
    case TickMarkType.DayOfMonth:
      return `${dd} ${mmm}`;
    case TickMarkType.TimeWithSeconds:
      return `${hh}:${min}:${ss}`;
    case TickMarkType.Time:
    default:
      return `${hh}:${min}`;
  }
}

function mapLineStyle(style?: ChartPriceLineSpec['lineStyle']): LineStyle {
  switch (style) {
    case 'solid':
      return LineStyle.Solid;
    case 'dotted':
      return LineStyle.Dotted;
    case 'dashed':
    default:
      return LineStyle.Dashed;
  }
}

function priceLineEqual(a: ChartPriceLineSpec, b: ChartPriceLineSpec): boolean {
  return (
    a.price === b.price &&
    a.title === b.title &&
    a.color === b.color &&
    a.lineStyle === b.lineStyle &&
    a.lineWidth === b.lineWidth &&
    a.axisLabelVisible === b.axisLabelVisible
  );
}

function syncOverlayLineSeries(
  series: ISeriesApi<'Line'> | null,
  points: TimeSeriesPoint[] | undefined,
  visible: boolean,
  isIncremental: boolean,
  wasVisible: boolean,
): void {
  if (!series) return;
  series.applyOptions({ visible });
  if (!visible) return;
  const list = points ?? [];
  if (list.length === 0) {
    series.setData([]);
    return;
  }
  if (isIncremental && wasVisible) {
    const last = list[list.length - 1];
    series.update({ time: last.time, value: last.value });
  } else {
    series.setData(list as LineData<UTCTimestamp>[]);
  }
}

export const CandleChart = memo(function CandleChart({
  candles,
  timeframe,
  onTimeframeChange,
  symbol,
  indicators,
  depthCurve,
  midPrice,
  priceLines,
  onActivePriceChange,
}: CandleChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [viewMode, setViewMode] = useState<ChartViewMode>('chart');
  const [activeIndicators, setActiveIndicators] = useState<Set<IndicatorKey>>(
    () => new Set<IndicatorKey>(['MA']),
  );
  const [hoverBar, setHoverBar] = useState<OhlcvBar | null>(null);

  const showMa = activeIndicators.has('MA');
  const showEma = activeIndicators.has('EMA');
  const showBb = activeIndicators.has('BB');
  const showVwap = activeIndicators.has('VWAP');
  const showRsi = activeIndicators.has('RSI');
  const showMacd = activeIndicators.has('MACD');
  const hasOscillatorPane = showRsi || showMacd;

  // Main chart refs
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  // Overlay series refs
  const ma7SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ma25SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema12SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema26SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbMiddleSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Oscillator sub-chart refs
  const oscContainerRef = useRef<HTMLDivElement>(null);
  const oscChartRef = useRef<IChartApi | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdHistSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const macdLineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Incremental + diffing refs
  const prevFirstTimeRef = useRef<number | null>(null);
  const prevCountRef = useRef<number>(0);
  const prevSymbolRef = useRef<string | undefined>(symbol);
  const prevTimeframeRef = useRef<Timeframe>(timeframe);
  const prevVisibleRef = useRef<{
    ma: boolean;
    ema: boolean;
    bb: boolean;
    vwap: boolean;
    rsi: boolean;
    macd: boolean;
  }>({ ma: false, ema: false, bb: false, vwap: false, rsi: false, macd: false });
  const priceLinesMapRef = useRef<
    Map<string, { spec: ChartPriceLineSpec; line: IPriceLine }>
  >(new Map());
  const syncingRangeRef = useRef(false);
  const lastNotifiedPriceRef = useRef<number | null>(null);

  const latestCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const activeBar: OhlcvBar | null = hoverBar ?? latestCandle;
  const effectiveMidPrice =
    midPrice && midPrice > 0 ? midPrice : (latestCandle?.close ?? 0);

  const toggleIndicator = (key: IndicatorKey) => {
    setActiveIndicators((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Notify parent when active/latest close price changes
  useEffect(() => {
    if (!latestCandle || !onActivePriceChange) return;
    if (lastNotifiedPriceRef.current !== latestCandle.close) {
      lastNotifiedPriceRef.current = latestCandle.close;
      onActivePriceChange(latestCandle.close);
    }
  }, [latestCandle, onActivePriceChange]);

  // Create main chart, candlestick series, volume histogram, and overlay series once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0A0B0D' : '#FFFFFF' },
        textColor: isDark ? '#8E929E' : '#6B7087',
        fontFamily: "'JetBrains Mono', 'Inter', system-ui, sans-serif",
        fontSize: 11,
      },
      localization: {
        timeFormatter: formatUtcCrosshairTime,
      },
      grid: {
        vertLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
        horzLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
        horzLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
      },
      rightPriceScale: {
        borderColor: isDark ? '#22252C' : '#DFE2EC',
        scaleMargins: { top: 0.08, bottom: 0.2 },
      },
      timeScale: {
        borderColor: isDark ? '#22252C' : '#DFE2EC',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: formatUtcTickMark,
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

    const makeOverlayLine = (
      color: string,
      lineWidth: 1 | 2 = 1,
      lineStyle: LineStyle = LineStyle.Solid,
    ) =>
      chart.addLineSeries({
        color,
        lineWidth,
        lineStyle,
        visible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

    ma7SeriesRef.current = makeOverlayLine('#F59E0B', 1);
    ma25SeriesRef.current = makeOverlayLine('#A855F7', 1);
    ema12SeriesRef.current = makeOverlayLine('#22D3EE', 1);
    ema26SeriesRef.current = makeOverlayLine('#F6465D', 1);
    bbUpperSeriesRef.current = makeOverlayLine('#38BDF8', 1);
    bbMiddleSeriesRef.current = makeOverlayLine('#94A3B8', 1, LineStyle.Dashed);
    bbLowerSeriesRef.current = makeOverlayLine('#38BDF8', 1);
    vwapSeriesRef.current = makeOverlayLine('#FACC15', 2);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
        setHoverBar(null);
        return;
      }
      const cData = param.seriesData.get(candleSeries) as
        | CandlestickData<UTCTimestamp>
        | undefined;
      const vData = param.seriesData.get(volumeSeries) as
        | HistogramData<UTCTimestamp>
        | undefined;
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
          chart.applyOptions({
            width: e.contentRect.width,
            height: e.contentRect.height,
          });
        }
      }
    });
    ro.observe(el);

    const priceLinesMap = priceLinesMapRef.current;

    return () => {
      ro.disconnect();
      priceLinesMap.clear();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      ma7SeriesRef.current = null;
      ma25SeriesRef.current = null;
      ema12SeriesRef.current = null;
      ema26SeriesRef.current = null;
      bbUpperSeriesRef.current = null;
      bbMiddleSeriesRef.current = null;
      bbLowerSeriesRef.current = null;
      vwapSeriesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update main chart theme dynamically when light/dark mode toggles.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0A0B0D' : '#FFFFFF' },
        textColor: isDark ? '#8E929E' : '#6B7087',
      },
      grid: {
        vertLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
        horzLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
      },
      crosshair: {
        vertLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
        horzLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
      },
      rightPriceScale: { borderColor: isDark ? '#22252C' : '#DFE2EC' },
      timeScale: { borderColor: isDark ? '#22252C' : '#DFE2EC' },
    });
  }, [isDark]);

  // Ensure main chart resizes cleanly when switching back from Depth view.
  useEffect(() => {
    if (viewMode !== 'chart') return;
    const el = containerRef.current;
    const chart = chartRef.current;
    if (!el || !chart) return;
    if (el.clientWidth > 0 && el.clientHeight > 0) {
      chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
    }
  }, [viewMode, hasOscillatorPane]);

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

  // Sync open order / position / TP / SL / liquidation price lines via diffing.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    const existing = priceLinesMapRef.current;
    const nextList = priceLines ?? [];
    const nextById = new Map<string, ChartPriceLineSpec>();
    for (let i = 0; i < nextList.length; i++) {
      const spec = nextList[i];
      if (Number.isFinite(spec.price) && spec.price > 0) {
        nextById.set(spec.id, spec);
      }
    }

    // Remove lines no longer present
    for (const [id, entry] of existing.entries()) {
      if (!nextById.has(id)) {
        candleSeries.removePriceLine(entry.line);
        existing.delete(id);
      }
    }

    // Add or recreate changed lines
    for (const [id, spec] of nextById.entries()) {
      const prev = existing.get(id);
      if (prev && priceLineEqual(prev.spec, spec)) {
        continue;
      }
      if (prev) {
        candleSeries.removePriceLine(prev.line);
        existing.delete(id);
      }
      const created = candleSeries.createPriceLine({
        id: spec.id,
        price: spec.price,
        color: spec.color,
        lineWidth: (spec.lineWidth === 2 || spec.lineWidth === 3 || spec.lineWidth === 4
          ? spec.lineWidth
          : 1) as 1 | 2 | 3 | 4,
        lineStyle: mapLineStyle(spec.lineStyle),
        axisLabelVisible: spec.axisLabelVisible ?? true,
        title: spec.title,
      });
      existing.set(id, { spec, line: created });
    }
  }, [priceLines]);

  // Create / tear down RSI14 & MACD bottom sub-chart when toggled.
  useEffect(() => {
    if (!hasOscillatorPane || viewMode !== 'chart') {
      return;
    }
    const el = oscContainerRef.current;
    const mainChart = chartRef.current;
    if (!el) return;

    const oscChart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0A0B0D' : '#FFFFFF' },
        textColor: isDark ? '#8E929E' : '#6B7087',
        fontFamily: "'JetBrains Mono', 'Inter', system-ui, sans-serif",
        fontSize: 10,
      },
      localization: {
        timeFormatter: formatUtcCrosshairTime,
      },
      grid: {
        vertLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
        horzLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
        horzLine: {
          color: isDark ? '#4B5160' : '#9CA3AF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#1E2026' : '#374151',
        },
      },
      rightPriceScale: {
        borderColor: isDark ? '#22252C' : '#DFE2EC',
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: isDark ? '#22252C' : '#DFE2EC',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: formatUtcTickMark,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const macdHist = oscChart.addHistogramSeries({
      priceScaleId: 'right',
      visible: showMacd,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    const macdLine = oscChart.addLineSeries({
      color: '#22D3EE',
      lineWidth: 1,
      priceScaleId: 'right',
      visible: showMacd,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    const macdSignal = oscChart.addLineSeries({
      color: '#F59E0B',
      lineWidth: 1,
      priceScaleId: 'right',
      visible: showMacd,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    const rsiLine = oscChart.addLineSeries({
      color: '#A855F7',
      lineWidth: 2,
      priceScaleId: showMacd ? 'rsi' : 'right',
      visible: showRsi,
      lastValueVisible: true,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    if (showMacd) {
      oscChart.priceScale('rsi').applyOptions({
        scaleMargins: { top: 0.1, bottom: 0.1 },
      });
    }

    if (showRsi) {
      rsiLine.createPriceLine({
        price: 70,
        color: 'rgba(246, 70, 93, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '70',
      });
      rsiLine.createPriceLine({
        price: 30,
        color: 'rgba(0, 192, 118, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '30',
      });
    }

    oscChartRef.current = oscChart;
    rsiSeriesRef.current = rsiLine;
    macdHistSeriesRef.current = macdHist;
    macdLineSeriesRef.current = macdLine;
    macdSignalSeriesRef.current = macdSignal;

    // Seed oscillator data immediately
    if (showRsi && indicators?.rsi14?.length) {
      rsiLine.setData(indicators.rsi14 as LineData<UTCTimestamp>[]);
    }
    if (showMacd && indicators?.macd?.length) {
      macdHist.setData(
        indicators.macd.map((p) => ({
          time: p.time,
          value: p.histogram,
          color: p.histogram >= 0 ? 'rgba(0, 192, 118, 0.6)' : 'rgba(246, 70, 93, 0.6)',
        })),
      );
      macdLine.setData(indicators.macd.map((p) => ({ time: p.time, value: p.macd })));
      macdSignal.setData(
        indicators.macd.map((p) => ({ time: p.time, value: p.signal })),
      );
    }

    // Synchronize visible logical range with main chart
    const syncMainToOsc = () => {
      if (!mainChart || syncingRangeRef.current) return;
      const range = mainChart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      syncingRangeRef.current = true;
      oscChart.timeScale().setVisibleLogicalRange(range);
      syncingRangeRef.current = false;
    };
    const syncOscToMain = () => {
      if (!mainChart || syncingRangeRef.current) return;
      const range = oscChart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      syncingRangeRef.current = true;
      mainChart.timeScale().setVisibleLogicalRange(range);
      syncingRangeRef.current = false;
    };

    mainChart?.timeScale().subscribeVisibleLogicalRangeChange(syncMainToOsc);
    oscChart.timeScale().subscribeVisibleLogicalRangeChange(syncOscToMain);
    syncMainToOsc();

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0 && e.contentRect.height > 0) {
          oscChart.applyOptions({
            width: e.contentRect.width,
            height: e.contentRect.height,
          });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      mainChart?.timeScale().unsubscribeVisibleLogicalRangeChange(syncMainToOsc);
      oscChart.timeScale().unsubscribeVisibleLogicalRangeChange(syncOscToMain);
      oscChart.remove();
      oscChartRef.current = null;
      rsiSeriesRef.current = null;
      macdHistSeriesRef.current = null;
      macdLineSeriesRef.current = null;
      macdSignalSeriesRef.current = null;
    };
    // Re-initialize pane only when oscillator layout or viewMode toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOscillatorPane, showRsi, showMacd, viewMode]);

  // Update oscillator theme dynamically
  useEffect(() => {
    const osc = oscChartRef.current;
    if (!osc) return;
    osc.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0A0B0D' : '#FFFFFF' },
        textColor: isDark ? '#8E929E' : '#6B7087',
      },
      grid: {
        vertLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
        horzLines: {
          color: isDark ? '#181A20' : 'rgba(222,225,236,0.65)',
        },
      },
      rightPriceScale: { borderColor: isDark ? '#22252C' : '#DFE2EC' },
      timeScale: { borderColor: isDark ? '#22252C' : '#DFE2EC' },
    });
  }, [isDark]);

  // Push candle + volume + indicator updates incrementally to prevent flicker.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!candleSeries || !volumeSeries || candles.length === 0) return;

    const firstTime = candles[0].time as number;
    const last = candles[candles.length - 1];
    const sameSymbol = prevSymbolRef.current === symbol;
    const sameTimeframe = prevTimeframeRef.current === timeframe;
    const isIncremental =
      sameSymbol &&
      sameTimeframe &&
      prevFirstTimeRef.current === firstTime &&
      (prevCountRef.current === candles.length ||
        prevCountRef.current + 1 === candles.length);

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

    const prevVis = prevVisibleRef.current;

    // Overlay line series
    syncOverlayLineSeries(ma7SeriesRef.current, indicators?.ma7, showMa, isIncremental, prevVis.ma);
    syncOverlayLineSeries(ma25SeriesRef.current, indicators?.ma25, showMa, isIncremental, prevVis.ma);
    syncOverlayLineSeries(ema12SeriesRef.current, indicators?.ema12, showEma, isIncremental, prevVis.ema);
    syncOverlayLineSeries(ema26SeriesRef.current, indicators?.ema26, showEma, isIncremental, prevVis.ema);

    const bbPoints = indicators?.bb ?? [];
    const bbUpper = bbPoints.map((p) => ({ time: p.time, value: p.upper }));
    const bbMid = bbPoints.map((p) => ({ time: p.time, value: p.middle }));
    const bbLower = bbPoints.map((p) => ({ time: p.time, value: p.lower }));
    syncOverlayLineSeries(bbUpperSeriesRef.current, bbUpper, showBb, isIncremental, prevVis.bb);
    syncOverlayLineSeries(bbMiddleSeriesRef.current, bbMid, showBb, isIncremental, prevVis.bb);
    syncOverlayLineSeries(bbLowerSeriesRef.current, bbLower, showBb, isIncremental, prevVis.bb);

    syncOverlayLineSeries(vwapSeriesRef.current, indicators?.vwap, showVwap, isIncremental, prevVis.vwap);

    // Oscillator sub-chart series
    if (showRsi && rsiSeriesRef.current) {
      const rsiList = indicators?.rsi14 ?? [];
      if (rsiList.length === 0) {
        rsiSeriesRef.current.setData([]);
      } else if (isIncremental && prevVis.rsi) {
        const tail = rsiList[rsiList.length - 1];
        rsiSeriesRef.current.update({ time: tail.time, value: tail.value });
      } else {
        rsiSeriesRef.current.setData(rsiList as LineData<UTCTimestamp>[]);
      }
    }

    if (
      showMacd &&
      macdHistSeriesRef.current &&
      macdLineSeriesRef.current &&
      macdSignalSeriesRef.current
    ) {
      const macdList = indicators?.macd ?? [];
      if (macdList.length === 0) {
        macdHistSeriesRef.current.setData([]);
        macdLineSeriesRef.current.setData([]);
        macdSignalSeriesRef.current.setData([]);
      } else if (isIncremental && prevVis.macd) {
        const tail = macdList[macdList.length - 1];
        macdHistSeriesRef.current.update({
          time: tail.time,
          value: tail.histogram,
          color:
            tail.histogram >= 0
              ? 'rgba(0, 192, 118, 0.6)'
              : 'rgba(246, 70, 93, 0.6)',
        });
        macdLineSeriesRef.current.update({ time: tail.time, value: tail.macd });
        macdSignalSeriesRef.current.update({ time: tail.time, value: tail.signal });
      } else {
        macdHistSeriesRef.current.setData(
          macdList.map((p) => ({
            time: p.time,
            value: p.histogram,
            color:
              p.histogram >= 0
                ? 'rgba(0, 192, 118, 0.6)'
                : 'rgba(246, 70, 93, 0.6)',
          })),
        );
        macdLineSeriesRef.current.setData(
          macdList.map((p) => ({ time: p.time, value: p.macd })),
        );
        macdSignalSeriesRef.current.setData(
          macdList.map((p) => ({ time: p.time, value: p.signal })),
        );
      }
    }

    prevFirstTimeRef.current = firstTime;
    prevCountRef.current = candles.length;
    prevSymbolRef.current = symbol;
    prevTimeframeRef.current = timeframe;
    prevVisibleRef.current = {
      ma: showMa,
      ema: showEma,
      bb: showBb,
      vwap: showVwap,
      rsi: showRsi,
      macd: showMacd,
    };
  }, [
    candles,
    symbol,
    timeframe,
    indicators,
    showMa,
    showEma,
    showBb,
    showVwap,
    showRsi,
    showMacd,
  ]);

  const barUp = activeBar ? activeBar.close >= activeBar.open : true;
  const barPct =
    activeBar && activeBar.open > 0
      ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
      : 0;
  const barTone = barUp ? 'text-bull' : 'text-bear';

  const latestRsi = indicators?.rsi14?.length
    ? indicators.rsi14[indicators.rsi14.length - 1].value
    : null;
  const latestMacd = indicators?.macd?.length
    ? indicators.macd[indicators.macd.length - 1]
    : null;

  return (
    <div className="flex flex-col overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      {/* Top toolbar: timeframes, indicators, Chart|Depth toggle, OHLCV readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg-elevate px-2.5 py-1 dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Timeframes */}
          <div className="flex items-center gap-0.5">
            {TIMEFRAMES.map((tf) => {
              const active = tf.id === timeframe;
              return (
                <button
                  type="button"
                  key={tf.id}
                  onClick={() => onTimeframeChange(tf.id)}
                  className={`rounded-sm px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-brand text-onBrand'
                      : 'text-muted hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          <div className="hidden h-3.5 w-px bg-line dark:bg-[#22252C] sm:block" />

          {/* Indicator toggles */}
          <div className="flex flex-wrap items-center gap-1">
            {INDICATOR_KEYS.map((key) => {
              const active = activeIndicators.has(key);
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => toggleIndicator(key)}
                  aria-pressed={active}
                  className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    active
                      ? INDICATOR_COLORS[key]
                      : 'border-transparent text-muted hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]'
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'chart' && activeBar && (
            <div className="tabular tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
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

          {/* Chart | Depth toggle */}
          <div className="inline-flex items-center rounded-sm border border-line bg-bg-base p-0.5 dark:border-[#22252C] dark:bg-[#0A0B0D]">
            {(['chart', 'depth'] as const).map((mode) => {
              const active = viewMode === mode;
              return (
                <button
                  type="button"
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`rounded-sm px-2 py-0.5 text-[10px] font-semibold capitalize transition-colors ${
                    active
                      ? 'bg-bg-card text-white dark:bg-[#1E2026]'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {mode === 'chart' ? 'Chart' : 'Depth'}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Chart container (kept mounted for smooth pan/zoom retention) */}
      <div className={viewMode === 'chart' ? 'block' : 'hidden'}>
        <div
          ref={containerRef}
          className={`w-full ${
            hasOscillatorPane
              ? 'h-[260px] md:h-[320px]'
              : 'h-[320px] md:h-[430px]'
          }`}
        />

        {hasOscillatorPane && (
          <div className="relative border-t border-line dark:border-[#22252C]">
            <div className="pointer-events-none absolute left-2.5 top-1 z-10 flex items-center gap-3 text-[10px] font-semibold">
              {showRsi && (
                <span className="tabular tabular-nums text-purple-400">
                  RSI(14){' '}
                  {latestRsi !== null ? latestRsi.toFixed(2) : '—'}
                </span>
              )}
              {showMacd && (
                <span className="tabular tabular-nums flex items-center gap-2">
                  <span className="text-cyan-400">
                    MACD {latestMacd ? latestMacd.macd.toFixed(2) : '—'}
                  </span>
                  <span className="text-amber-400">
                    SIG {latestMacd ? latestMacd.signal.toFixed(2) : '—'}
                  </span>
                  <span
                    className={
                      latestMacd && latestMacd.histogram >= 0
                        ? 'text-bull'
                        : 'text-bear'
                    }
                  >
                    HIST {latestMacd ? latestMacd.histogram.toFixed(2) : '—'}
                  </span>
                </span>
              )}
            </div>
            <div ref={oscContainerRef} className="h-[120px] w-full md:h-[130px]" />
          </div>
        )}
      </div>

      {/* Depth Canvas view */}
      {viewMode === 'depth' && (
        <DepthCanvas
          depthCurve={depthCurve ?? []}
          midPrice={effectiveMidPrice}
          symbol={symbol}
          height={hasOscillatorPane ? 450 : 430}
        />
      )}
    </div>
  );
});
