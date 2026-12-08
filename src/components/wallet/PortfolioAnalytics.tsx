import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowUpRight,
  PieChart,
  TrendingUp,
} from 'lucide-react';

export interface PortfolioAssetHolding {
  asset: string;
  total: number;
  usdtValue: number;
  changePct24h: number;
}

export interface PortfolioAnalyticsProps {
  assets: PortfolioAssetHolding[];
  totalUsdt: number;
  totalDeltaUsdt: number;
  currencySymbol: string;
  convertAmount: (usdt: number) => number;
  hideBalance: boolean;
  className?: string;
}

type RangeId = '7D' | '30D' | '90D' | 'ALL';

interface DonutSlice {
  id: string;
  label: string;
  usdtValue: number;
  sharePct: number;
  changePct24h: number;
  color: string;
  startAngle: number;
  endAngle: number;
}

interface EquityPoint {
  index: number;
  dateLabel: string;
  equityUsdt: number;
  pnlUsdt: number;
  pnlPct: number;
}

const RANGES: { id: RangeId; points: number; spanDays: number }[] = [
  { id: '7D', points: 15, spanDays: 7 },
  { id: '30D', points: 30, spanDays: 30 },
  { id: '90D', points: 36, spanDays: 90 },
  { id: 'ALL', points: 48, spanDays: 365 },
];

const SLICE_COLORS = [
  '#00C076',
  '#22D3EE',
  '#6366F1',
  '#F59E0B',
  '#EC4899',
  '#64748B',
] as const;

function formatConvertedMoney(
  usdt: number,
  convertAmount: (u: number) => number,
  currencySymbol: string,
  hideBalance: boolean,
  compact = false,
): string {
  if (hideBalance) return '****';
  const converted = convertAmount(usdt);
  const abs = Math.abs(converted);
  const sign = converted < 0 ? '-' : '';
  const isSuffixCode = currencySymbol.length > 2 && !currencySymbol.includes('$');
  const locale = currencySymbol === '₹' ? 'en-IN' : 'en-US';

  let formatted: string;
  if (compact && abs >= 1_000_000) {
    formatted = `${(abs / 1_000_000).toFixed(2)}M`;
  } else if (compact && abs >= 10_000) {
    formatted = `${(abs / 1_000).toFixed(1)}K`;
  } else {
    formatted = abs.toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  return isSuffixCode
    ? `${sign}${formatted} ${currencySymbol}`
    : `${sign}${currencySymbol}${formatted}`;
}

function formatSignedMoney(
  usdt: number,
  convertAmount: (u: number) => number,
  currencySymbol: string,
  hideBalance: boolean,
): string {
  if (hideBalance) return '****';
  const prefix = usdt >= 0 ? '+' : '-';
  const formatted = formatConvertedMoney(
    Math.abs(usdt),
    convertAmount,
    currencySymbol,
    false,
  );
  return `${prefix}${formatted}`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = Math.min(359.98, Math.max(0.5, endAngle - startAngle));
  const safeEnd = startAngle + sweep;
  const largeArc = sweep > 180 ? 1 : 0;

  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, safeEnd);
  const p3 = polarToCartesian(cx, cy, innerR, safeEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function buildSmoothSvgPath(coords: { x: number; y: number }[]): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function hashPortfolioSeed(assets: PortfolioAssetHolding[], range: RangeId): number {
  let h = 2166136261;
  const key = `${range}:${assets.map((a) => a.asset).join(',')}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const PortfolioAnalytics = memo(function PortfolioAnalytics({
  assets,
  totalUsdt,
  totalDeltaUsdt,
  currencySymbol,
  convertAmount,
  hideBalance,
  className = '',
}: PortfolioAnalyticsProps) {
  const [selectedSliceIndex, setSelectedSliceIndex] = useState<number | null>(null);
  const [hoveredSliceIndex, setHoveredSliceIndex] = useState<number | null>(null);
  const [range, setRange] = useState<RangeId>('30D');
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);
  const gradientId = useId().replace(/:/g, '');

  // Build top 5 holdings + Other donut slices
  const slices = useMemo<DonutSlice[]>(() => {
    const positive = [...assets]
      .filter((a) => a.usdtValue > 0)
      .sort((a, b) => b.usdtValue - a.usdtValue);

    const sumPositive = positive.reduce((acc, item) => acc + item.usdtValue, 0);
    const denom = sumPositive > 0 ? sumPositive : totalUsdt;
    if (positive.length === 0 || denom <= 0) return [];

    const maxPrimary = positive.length > 6 ? 5 : positive.length;
    const primary = positive.slice(0, maxPrimary);
    const rest = positive.slice(maxPrimary);

    const grouped: {
      id: string;
      label: string;
      usdtValue: number;
      changePct24h: number;
    }[] = primary.map((a) => ({
      id: a.asset,
      label: a.asset,
      usdtValue: a.usdtValue,
      changePct24h: a.changePct24h,
    }));

    if (rest.length > 0) {
      const otherVal = rest.reduce((acc, a) => acc + a.usdtValue, 0);
      const weightedChange =
        otherVal > 0
          ? rest.reduce((acc, a) => acc + a.changePct24h * a.usdtValue, 0) / otherVal
          : 0;
      grouped.push({
        id: 'OTHER',
        label: `Other (${rest.length})`,
        usdtValue: otherVal,
        changePct24h: weightedChange,
      });
    }

    let cursorAngle = 0;
    return grouped.map((item, idx) => {
      const sharePct = (item.usdtValue / denom) * 100;
      const angleSpan = (item.usdtValue / denom) * 360;
      const startAngle = cursorAngle;
      const endAngle = cursorAngle + angleSpan;
      cursorAngle = endAngle;

      return {
        ...item,
        sharePct,
        color: SLICE_COLORS[idx % SLICE_COLORS.length],
        startAngle,
        endAngle,
      };
    });
  }, [assets, totalUsdt]);

  const activeSliceIndex = hoveredSliceIndex ?? selectedSliceIndex;
  const activeSlice =
    activeSliceIndex !== null && slices[activeSliceIndex] ? slices[activeSliceIndex] : null;

  // Build deterministic equity series anchored at live totalUsdt + totalDeltaUsdt
  const equitySeries = useMemo<EquityPoint[]>(() => {
    const cfg = RANGES.find((r) => r.id === range) ?? RANGES[1];
    const n = cfg.points;
    const now = Date.now();
    const stepMs = (cfg.spanDays * 86_400_000) / Math.max(1, n - 1);
    const seed = hashPortfolioSeed(assets, range);

    const safeEnd = Math.max(0, totalUsdt);
    const prev24h = Math.max(0, safeEnd - totalDeltaUsdt);

    // Horizon drift factor scaled gently by range and live 24h sentiment
    const driftScale =
      range === '7D' ? 0.045 : range === '30D' ? 0.095 : range === '90D' ? 0.16 : 0.28;
    const sentimentDir = totalDeltaUsdt >= 0 ? 1 : -0.6;
    const baseStart =
      safeEnd > 0
        ? Math.max(
            safeEnd * 0.45,
            prev24h * (1 - sentimentDir * driftScale * (0.55 + ((seed % 40) / 100))),
          )
        : 0;

    const rawValues: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i === n - 1) {
        rawValues.push(safeEnd);
      } else if (i === n - 2 && safeEnd > 0) {
        rawValues.push(prev24h);
      } else {
        const t = i / Math.max(1, n - 1);
        const trend = baseStart + (prev24h - baseStart) * Math.pow(t, 0.9);
        const phaseA = ((seed % 97) / 97) * Math.PI * 2;
        const phaseB = (((seed >> 4) % 89) / 89) * Math.PI * 2;
        const envelope = Math.sin(t * Math.PI); // taper smoothly at ends
        const wave =
          (Math.sin(t * Math.PI * 3.2 + phaseA) * 0.022 +
            Math.cos(t * Math.PI * 6.5 + phaseB) * 0.011) *
          envelope;
        rawValues.push(Math.max(0, trend * (1 + wave)));
      }
    }

    const startVal = rawValues[0] ?? 0;
    const fmtOpts: Intl.DateTimeFormatOptions =
      range === 'ALL'
        ? { month: 'short', day: 'numeric', year: '2-digit' }
        : { month: 'short', day: 'numeric' };
    const dateFormatter = new Intl.DateTimeFormat('en-US', fmtOpts);

    return rawValues.map((val, idx) => {
      const ts = now - (n - 1 - idx) * stepMs;
      const pnlUsdt = val - startVal;
      const pnlPct = startVal > 0 ? (pnlUsdt / startVal) * 100 : 0;
      return {
        index: idx,
        dateLabel: dateFormatter.format(new Date(ts)),
        equityUsdt: val,
        pnlUsdt,
        pnlPct,
      };
    });
  }, [assets, range, totalDeltaUsdt, totalUsdt]);

  // SVG chart geometry
  const W = 520;
  const H = 200;
  const PAD_L = 10;
  const PAD_R = 10;
  const PAD_T = 16;
  const PAD_B = 26;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const chartGeometry = useMemo(() => {
    const vals = equitySeries.map((p) => p.equityUsdt);
    const minRaw = Math.min(...vals);
    const maxRaw = Math.max(...vals);
    const span = Math.max(maxRaw - minRaw, Math.max(maxRaw * 0.02, 1));
    const minVal = Math.max(0, minRaw - span * 0.14);
    const maxVal = maxRaw + span * 0.14;
    const rangeY = Math.max(1, maxVal - minVal);

    const coords = equitySeries.map((pt, i) => {
      const x = PAD_L + (i / Math.max(1, equitySeries.length - 1)) * plotW;
      const y = PAD_T + plotH - ((pt.equityUsdt - minVal) / rangeY) * plotH;
      return { x, y };
    });

    const linePath = buildSmoothSvgPath(coords);
    const lastCoord = coords[coords.length - 1];
    const firstCoord = coords[0];
    const areaPath =
      coords.length > 1 && lastCoord && firstCoord
        ? `${linePath} L ${lastCoord.x.toFixed(2)} ${(PAD_T + plotH).toFixed(2)} L ${firstCoord.x.toFixed(2)} ${(PAD_T + plotH).toFixed(2)} Z`
        : '';

    const startY = coords[0]?.y ?? PAD_T + plotH / 2;

    return { coords, linePath, areaPath, minRaw, maxRaw, minVal, maxVal, startY };
  }, [equitySeries, plotH, plotW]);

  const displayedPoint =
    scrubIndex !== null && equitySeries[scrubIndex]
      ? equitySeries[scrubIndex]
      : equitySeries[equitySeries.length - 1];

  const isPositivePeriod = (displayedPoint?.pnlUsdt ?? 0) >= 0;
  const strokeColor = isPositivePeriod ? '#00C076' : '#F6465D';

  const updateScrubFromClientX = useCallback(
    (clientX: number) => {
      const svg = chartSvgRef.current;
      if (!svg || equitySeries.length === 0) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      const relX = ((clientX - rect.left) / rect.width) * W;
      const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
      const ratio = (clamped - PAD_L) / Math.max(1, plotW);
      const idx = Math.round(ratio * (equitySeries.length - 1));
      setScrubIndex(Math.max(0, Math.min(equitySeries.length - 1, idx)));
    },
    [equitySeries.length, plotW],
  );

  const activeCoord =
    scrubIndex !== null && chartGeometry.coords[scrubIndex]
      ? chartGeometry.coords[scrubIndex]
      : chartGeometry.coords[chartGeometry.coords.length - 1];

  return (
    <div className={`grid grid-cols-1 gap-4 lg:grid-cols-12 ${className}`}>
      {/* LEFT CARD: Interactive Balance Allocation Donut */}
      <div className="okx-panel rounded-2xl p-4 sm:p-5 lg:col-span-5 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-bg-elevate text-[#0A0B0D] dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
              <PieChart className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0B0D] dark:text-[#FFFFFF]">
                Asset Allocation
              </h3>
              <p className="text-[11px] text-muted">
                {slices.length > 0 ? `${assets.filter((a) => a.usdtValue > 0).length} active holdings` : 'Empty portfolio'}
              </p>
            </div>
          </div>

          {activeSlice && (
            <button
              type="button"
              onClick={() => {
                setSelectedSliceIndex(null);
                setHoveredSliceIndex(null);
              }}
              className="rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[11px] font-medium text-muted hover:text-[#0A0B0D] dark:border-[#22252C] dark:bg-[#17191E] dark:hover:text-[#FFFFFF]"
            >
              Reset
            </button>
          )}
        </div>

        <div className="my-3 flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Interactive SVG Donut */}
          <div className="relative flex h-[196px] w-[196px] shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 200 200"
              className="h-full w-full overflow-visible select-none"
              role="img"
              aria-label="Portfolio balance allocation donut chart"
            >
              {slices.length === 0 ? (
                <circle
                  cx={100}
                  cy={100}
                  r={70}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={22}
                  className="text-line dark:text-[#22252C]"
                />
              ) : (
                slices.map((slice, idx) => {
                  const isHighlighted = activeSliceIndex === idx;
                  const isDimmed = activeSliceIndex !== null && !isHighlighted;
                  const gapDeg = slices.length > 1 ? 1.8 : 0;
                  const d = describeDonutArc(
                    100,
                    100,
                    82,
                    56,
                    slice.startAngle + gapDeg / 2,
                    slice.endAngle - gapDeg / 2,
                  );

                  return (
                    <motion.path
                      key={slice.id}
                      d={d}
                      fill={slice.color}
                      initial={false}
                      animate={{
                        scale: isHighlighted ? 1.055 : 1,
                        opacity: isDimmed ? 0.35 : 1,
                      }}
                      transition={{ type: 'spring', stiffness: 340, damping: 24 }}
                      style={{ transformOrigin: '100px 100px', cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredSliceIndex(idx)}
                      onMouseLeave={() => setHoveredSliceIndex(null)}
                      onClick={() =>
                        setSelectedSliceIndex((prev) => (prev === idx ? null : idx))
                      }
                    />
                  );
                })
              )}
            </svg>

            {/* Center Label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              {activeSlice ? (
                <>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {activeSlice.label}
                  </span>
                  <span className="mt-0.5 text-lg font-bold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                    {activeSlice.sharePct.toFixed(1)}%
                  </span>
                  <span className="text-[11px] font-medium tabular text-muted">
                    {formatConvertedMoney(
                      activeSlice.usdtValue,
                      convertAmount,
                      currencySymbol,
                      hideBalance,
                      true,
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
                    Total Equity
                  </span>
                  <span className="mt-0.5 text-base font-bold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                    {formatConvertedMoney(
                      totalUsdt,
                      convertAmount,
                      currencySymbol,
                      hideBalance,
                      true,
                    )}
                  </span>
                  <span
                    className={`mt-0.5 text-[10px] font-semibold tabular ${
                      totalDeltaUsdt >= 0 ? 'text-bull' : 'text-bear'
                    }`}
                  >
                    {formatSignedMoney(totalDeltaUsdt, convertAmount, currencySymbol, hideBalance)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="w-full flex-1 space-y-1.5">
            {slices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted dark:border-[#22252C]">
                Deposit or trade assets to view allocation breakdown.
              </div>
            ) : (
              slices.map((slice, idx) => {
                const isActive = activeSliceIndex === idx;
                return (
                  <motion.button
                    key={slice.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onMouseEnter={() => setHoveredSliceIndex(idx)}
                    onMouseLeave={() => setHoveredSliceIndex(null)}
                    onClick={() =>
                      setSelectedSliceIndex((prev) => (prev === idx ? null : idx))
                    }
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      isActive
                        ? 'border-[#0A0B0D]/20 bg-bg-hover/80 dark:border-[#B8FF00]/40 dark:bg-[#17191E]'
                        : 'border-transparent hover:bg-bg-elevate dark:hover:bg-[#14161B]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="truncate text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                        {slice.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-medium tabular text-muted">
                        {formatConvertedMoney(
                          slice.usdtValue,
                          convertAmount,
                          currencySymbol,
                          hideBalance,
                          true,
                        )}
                      </span>
                      <span className="w-11 text-right text-xs font-semibold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                        {slice.sharePct.toFixed(1)}%
                      </span>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* RIGHT CARD: Interactive SVG Portfolio PnL & Equity Graph */}
      <div className="okx-panel rounded-2xl p-4 sm:p-5 lg:col-span-7 flex flex-col justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-bg-elevate text-[#0A0B0D] dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#FFFFFF]">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0B0D] dark:text-[#FFFFFF]">
                    Portfolio Performance
                  </h3>
                  <span className="rounded-md border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-medium text-muted dark:border-[#22252C] dark:bg-[#17191E]">
                    {displayedPoint?.dateLabel}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <span className="text-xl font-bold tabular tracking-[-0.02em] text-[#0A0B0D] dark:text-[#FFFFFF]">
                    {formatConvertedMoney(
                      displayedPoint?.equityUsdt ?? totalUsdt,
                      convertAmount,
                      currencySymbol,
                      hideBalance,
                    )}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular ${
                      isPositivePeriod
                        ? 'bg-bull/10 text-bull'
                        : 'bg-bear/10 text-bear'
                    }`}
                  >
                    {isPositivePeriod ? (
                      <ArrowUpRight className="h-3 w-3" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" />
                    )}
                    {formatSignedMoney(
                      displayedPoint?.pnlUsdt ?? 0,
                      convertAmount,
                      currencySymbol,
                      hideBalance,
                    )}
                    {!hideBalance && (
                      <span className="ml-0.5 opacity-90">
                        ({(displayedPoint?.pnlPct ?? 0) >= 0 ? '+' : ''}
                        {(displayedPoint?.pnlPct ?? 0).toFixed(2)}%)
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Range Selector Pills with spring layoutId="portfolio-pnl-range" */}
          <div
            role="tablist"
            aria-label="Portfolio performance timeframe"
            className="inline-flex self-start rounded-xl border border-line bg-bg-elevate p-0.5 dark:border-[#22252C] dark:bg-[#0E1014]"
          >
            {RANGES.map((r) => {
              const isActive = range === r.id;
              return (
                <motion.button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setRange(r.id);
                    setScrubIndex(null);
                  }}
                  className={`relative min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'text-[#0A0B0D] dark:text-[#FFFFFF]'
                      : 'text-muted hover:text-[#0A0B0D] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="portfolio-pnl-range"
                      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[#1E2128]"
                    />
                  )}
                  <span className="relative z-10">{r.id}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Interactive Scrubbable SVG Chart */}
        <div className="relative mt-3">
          <svg
            ref={chartSvgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="h-[190px] w-full overflow-visible touch-none select-none cursor-crosshair"
            role="img"
            aria-label="Interactive portfolio equity curve"
            onMouseMove={(e) => updateScrubFromClientX(e.clientX)}
            onMouseLeave={() => setScrubIndex(null)}
            onPointerDown={(e) => updateScrubFromClientX(e.clientX)}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === 'touch') {
                updateScrubFromClientX(e.clientX);
              }
            }}
            onPointerUp={() => setScrubIndex(null)}
            onPointerCancel={() => setScrubIndex(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.26" />
                <stop offset="85%" stopColor={strokeColor} stopOpacity="0.02" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Subtle Horizontal Grid Lines */}
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = PAD_T + plotH * ratio;
              return (
                <line
                  key={ratio}
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.08}
                  strokeDasharray="3 4"
                />
              );
            })}

            {/* Starting Equity Baseline */}
            <line
              x1={PAD_L}
              y1={chartGeometry.startY}
              x2={W - PAD_R}
              y2={chartGeometry.startY}
              stroke="currentColor"
              strokeOpacity={0.18}
              strokeDasharray="4 4"
            />

            {/* Area Fill */}
            {chartGeometry.areaPath && (
              <path d={chartGeometry.areaPath} fill={`url(#${gradientId})`} />
            )}

            {/* Smooth Equity Curve */}
            {chartGeometry.linePath && (
              <path
                d={chartGeometry.linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Crosshair & Active Scrub Dot */}
            {activeCoord && (
              <>
                {scrubIndex !== null && (
                  <line
                    x1={activeCoord.x}
                    y1={PAD_T - 4}
                    x2={activeCoord.x}
                    y2={PAD_T + plotH}
                    stroke={strokeColor}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                    strokeOpacity={0.75}
                  />
                )}
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r={scrubIndex !== null ? 9 : 7}
                  fill={strokeColor}
                  fillOpacity={0.18}
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r={4}
                  fill={strokeColor}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              </>
            )}

            {/* X-Axis Labels */}
            {equitySeries.length > 2 && (
              <>
                <text
                  x={PAD_L}
                  y={H - 4}
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.55}
                >
                  {equitySeries[0].dateLabel}
                </text>
                <text
                  x={W / 2}
                  y={H - 4}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.55}
                >
                  {equitySeries[Math.floor(equitySeries.length / 2)].dateLabel}
                </text>
                <text
                  x={W - PAD_R}
                  y={H - 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.55}
                >
                  {equitySeries[equitySeries.length - 1].dateLabel}
                </text>
              </>
            )}
          </svg>
        </div>

        {/* Footer Min/Max & Scrub Hint */}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-muted dark:border-[#22252C]">
          <span>
            {scrubIndex !== null
              ? `Inspecting ${displayedPoint?.dateLabel}`
              : 'Hover or drag across chart to inspect equity'}
          </span>
          <div className="flex items-center gap-3 tabular">
            <span>
              Low:{' '}
              <strong className="text-[#0A0B0D] dark:text-[#FFFFFF]">
                {formatConvertedMoney(
                  chartGeometry.minRaw,
                  convertAmount,
                  currencySymbol,
                  hideBalance,
                  true,
                )}
              </strong>
            </span>
            <span>
              High:{' '}
              <strong className="text-[#0A0B0D] dark:text-[#FFFFFF]">
                {formatConvertedMoney(
                  chartGeometry.maxRaw,
                  convertAmount,
                  currencySymbol,
                  hideBalance,
                  true,
                )}
              </strong>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

export default PortfolioAnalytics;
