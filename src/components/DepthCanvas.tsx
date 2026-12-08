import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import type { DepthPoint } from '@/realtime/types';
import { useTheme } from '@/context/ThemeContext';
import { formatCompact, formatPrice } from '@/utils/format';

export interface DepthCanvasProps {
  depthCurve: DepthPoint[];
  midPrice: number;
  symbol?: string;
  height?: number;
  className?: string;
}

interface ChartGeometry {
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  plotW: number;
  plotH: number;
  minPrice: number;
  maxPrice: number;
  maxCum: number;
  bids: DepthPoint[];
  asks: DepthPoint[];
}

const PAD_LEFT = 12;
const PAD_RIGHT = 54;
const PAD_TOP = 28;
const PAD_BOTTOM = 26;

function findNearestPoint(
  points: DepthPoint[],
  targetPrice: number,
): DepthPoint | null {
  if (points.length === 0) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].price < targetPrice) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0) {
    const prev = points[lo - 1];
    const curr = points[lo];
    if (Math.abs(prev.price - targetPrice) < Math.abs(curr.price - targetPrice)) {
      return prev;
    }
  }
  return points[lo];
}

/**
 * High-DPI Canvas market depth chart rendering stepped cumulative bid/ask
 * liquidity, spread readout, and zero-React-churn hover crosshair.
 */
export const DepthCanvas = memo(function DepthCanvas({
  depthCurve,
  midPrice,
  symbol,
  height = 380,
  className,
}: DepthCanvasProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const sideLabelRef = useRef<HTMLSpanElement>(null);
  const priceLabelRef = useRef<HTMLSpanElement>(null);
  const sizeLabelRef = useRef<HTMLSpanElement>(null);
  const cumLabelRef = useRef<HTMLSpanElement>(null);
  const distLabelRef = useRef<HTMLSpanElement>(null);

  const sizeRef = useRef<{ w: number; h: number }>({ w: 600, h: height });
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const rafRef = useRef<number | null>(null);
  const geometryRef = useRef<ChartGeometry | null>(null);

  const { bids, asks, spreadText } = useMemo(() => {
    const bidList: DepthPoint[] = [];
    const askList: DepthPoint[] = [];
    for (let i = 0; i < depthCurve.length; i++) {
      const pt = depthCurve[i];
      if (pt.side === 'bid') bidList.push(pt);
      else askList.push(pt);
    }
    bidList.sort((a, b) => a.price - b.price);
    askList.sort((a, b) => a.price - b.price);

    const bestBid = bidList.length > 0 ? bidList[bidList.length - 1].price : 0;
    const bestAsk = askList.length > 0 ? askList[0].price : 0;
    const spread = bestAsk > 0 && bestBid > 0 ? Math.max(bestAsk - bestBid, 0) : 0;
    const refMid =
      midPrice > 0 ? midPrice : bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : 0;
    const spreadPct = refMid > 0 ? (spread / refMid) * 100 : 0;

    return {
      bids: bidList,
      asks: askList,
      spreadText:
        spread > 0
          ? `Spread ${formatPrice(spread, symbol)} (${spreadPct.toFixed(3)}%)`
          : 'Market Depth',
    };
  }, [depthCurve, midPrice, symbol]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cssW = sizeRef.current.w;
    const cssH = sizeRef.current.h;
    if (cssW <= 0 || cssH <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Theme palette
    const bg = isDark ? '#0A0B0D' : '#FFFFFF';
    const gridColor = isDark ? '#181A20' : 'rgba(222,225,236,0.75)';
    const textMuted = isDark ? '#8E929E' : '#6B7087';
    const textStrong = isDark ? '#FFFFFF' : '#181A20';
    const midLineColor = isDark ? 'rgba(142,146,158,0.45)' : 'rgba(107,112,135,0.45)';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    if (bids.length === 0 && asks.length === 0) {
      ctx.fillStyle = textMuted;
      ctx.font = "12px 'Inter', system-ui, sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Waiting for order book depth...', cssW / 2, cssH / 2);
      geometryRef.current = null;
      return;
    }

    const plotW = Math.max(cssW - PAD_LEFT - PAD_RIGHT, 1);
    const plotH = Math.max(cssH - PAD_TOP - PAD_BOTTOM, 1);

    const minPrice =
      bids.length > 0 ? bids[0].price : asks[0].price;
    const maxPrice =
      asks.length > 0 ? asks[asks.length - 1].price : bids[bids.length - 1].price;
    const priceSpan = Math.max(maxPrice - minPrice, 1e-9);

    let maxCum = 1;
    for (let i = 0; i < bids.length; i++) {
      if (bids[i].cumulative > maxCum) maxCum = bids[i].cumulative;
    }
    for (let i = 0; i < asks.length; i++) {
      if (asks[i].cumulative > maxCum) maxCum = asks[i].cumulative;
    }
    maxCum *= 1.08;

    const xForPrice = (p: number) =>
      PAD_LEFT + ((p - minPrice) / priceSpan) * plotW;
    const yForCum = (c: number) =>
      PAD_TOP + plotH * (1 - Math.min(Math.max(c / maxCum, 0), 1));

    geometryRef.current = {
      padLeft: PAD_LEFT,
      padRight: PAD_RIGHT,
      padTop: PAD_TOP,
      padBottom: PAD_BOTTOM,
      plotW,
      plotH,
      minPrice,
      maxPrice,
      maxCum,
      bids,
      asks,
    };

    // Grid lines (4 horizontal + 4 vertical)
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const y = Math.round(PAD_TOP + (plotH * i) / 4) + 0.5;
      ctx.moveTo(PAD_LEFT, y);
      ctx.lineTo(PAD_LEFT + plotW, y);
    }
    for (let i = 1; i < 4; i++) {
      const x = Math.round(PAD_LEFT + (plotW * i) / 4) + 0.5;
      ctx.moveTo(x, PAD_TOP);
      ctx.lineTo(x, PAD_TOP + plotH);
    }
    ctx.stroke();

    // Right Y-axis depth labels
    ctx.fillStyle = textMuted;
    ctx.font = "10px 'JetBrains Mono', monospace";
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const val = maxCum * (1 - i / 4);
      const y = PAD_TOP + (plotH * i) / 4;
      ctx.fillText(formatCompact(val), PAD_LEFT + plotW + 6, y);
    }

    // Bottom X-axis price labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xTicks = 5;
    for (let i = 0; i < xTicks; i++) {
      const ratio = i / (xTicks - 1);
      const p = minPrice + priceSpan * ratio;
      const x = PAD_LEFT + plotW * ratio;
      const clampedX = Math.max(PAD_LEFT + 28, Math.min(PAD_LEFT + plotW - 28, x));
      ctx.fillText(formatPrice(p, symbol), clampedX, PAD_TOP + plotH + 7);
    }

    // Stepped Bid area (green)
    if (bids.length > 0) {
      const bidGrad = ctx.createLinearGradient(0, PAD_TOP, 0, PAD_TOP + plotH);
      bidGrad.addColorStop(0, 'rgba(0, 192, 118, 0.28)');
      bidGrad.addColorStop(1, 'rgba(0, 192, 118, 0.03)');

      ctx.beginPath();
      const firstX = xForPrice(bids[0].price);
      const firstY = yForCum(bids[0].cumulative);
      ctx.moveTo(firstX, PAD_TOP + plotH);
      ctx.lineTo(firstX, firstY);

      for (let i = 1; i < bids.length; i++) {
        const nextX = xForPrice(bids[i].price);
        const prevY = yForCum(bids[i - 1].cumulative);
        const nextY = yForCum(bids[i].cumulative);
        ctx.lineTo(nextX, prevY);
        ctx.lineTo(nextX, nextY);
      }

      const lastBidX = xForPrice(bids[bids.length - 1].price);
      ctx.lineTo(lastBidX, PAD_TOP + plotH);
      ctx.closePath();
      ctx.fillStyle = bidGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(firstX, firstY);
      for (let i = 1; i < bids.length; i++) {
        const nextX = xForPrice(bids[i].price);
        const prevY = yForCum(bids[i - 1].cumulative);
        const nextY = yForCum(bids[i].cumulative);
        ctx.lineTo(nextX, prevY);
        ctx.lineTo(nextX, nextY);
      }
      ctx.strokeStyle = '#00C076';
      ctx.lineWidth = 1.75;
      ctx.stroke();
    }

    // Stepped Ask area (red)
    if (asks.length > 0) {
      const askGrad = ctx.createLinearGradient(0, PAD_TOP, 0, PAD_TOP + plotH);
      askGrad.addColorStop(0, 'rgba(246, 70, 93, 0.30)');
      askGrad.addColorStop(1, 'rgba(246, 70, 93, 0.03)');

      ctx.beginPath();
      const firstX = xForPrice(asks[0].price);
      const firstY = yForCum(asks[0].cumulative);
      ctx.moveTo(firstX, PAD_TOP + plotH);
      ctx.lineTo(firstX, firstY);

      for (let i = 1; i < asks.length; i++) {
        const nextX = xForPrice(asks[i].price);
        const prevY = yForCum(asks[i - 1].cumulative);
        const nextY = yForCum(asks[i].cumulative);
        ctx.lineTo(nextX, prevY);
        ctx.lineTo(nextX, nextY);
      }

      const lastAskX = xForPrice(asks[asks.length - 1].price);
      ctx.lineTo(lastAskX, PAD_TOP + plotH);
      ctx.closePath();
      ctx.fillStyle = askGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(firstX, firstY);
      for (let i = 1; i < asks.length; i++) {
        const nextX = xForPrice(asks[i].price);
        const prevY = yForCum(asks[i - 1].cumulative);
        const nextY = yForCum(asks[i].cumulative);
        ctx.lineTo(nextX, prevY);
        ctx.lineTo(nextX, nextY);
      }
      ctx.strokeStyle = '#F6465D';
      ctx.lineWidth = 1.75;
      ctx.stroke();
    }

    // Mid-price dashed vertical divider + spread badge
    const effectiveMid =
      midPrice > 0
        ? midPrice
        : bids.length > 0 && asks.length > 0
          ? (bids[bids.length - 1].price + asks[0].price) / 2
          : (minPrice + maxPrice) / 2;

    if (effectiveMid >= minPrice && effectiveMid <= maxPrice) {
      const midX = Math.round(xForPrice(effectiveMid)) + 0.5;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = midLineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, PAD_TOP);
      ctx.lineTo(midX, PAD_TOP + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Top-center spread pill
    ctx.font = "600 10px 'JetBrains Mono', monospace";
    const pillText = spreadText;
    const textW = ctx.measureText(pillText).width;
    const pillW = textW + 16;
    const pillX = PAD_LEFT + (plotW - pillW) / 2;
    const pillY = 6;
    ctx.fillStyle = isDark ? 'rgba(18, 19, 22, 0.94)' : 'rgba(245, 246, 250, 0.94)';
    ctx.strokeStyle = isDark ? '#22252C' : '#DFE2EC';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = textStrong;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, pillX + pillW / 2, pillY + 9);

    // Hover crosshair & DOM tooltip update (no React state)
    const ptr = pointerRef.current;
    const tooltip = tooltipRef.current;
    if (
      ptr.active &&
      ptr.x >= PAD_LEFT &&
      ptr.x <= PAD_LEFT + plotW &&
      ptr.y >= PAD_TOP &&
      ptr.y <= PAD_TOP + plotH
    ) {
      const hoverPrice =
        minPrice + ((ptr.x - PAD_LEFT) / plotW) * priceSpan;

      const bestBidPrice = bids.length > 0 ? bids[bids.length - 1].price : -Infinity;
      const bestAskPrice = asks.length > 0 ? asks[0].price : Infinity;
      const useBid =
        bids.length > 0 &&
        (asks.length === 0 ||
          hoverPrice <= bestBidPrice ||
          Math.abs(hoverPrice - bestBidPrice) < Math.abs(hoverPrice - bestAskPrice));

      const snapped = useBid
        ? findNearestPoint(bids, hoverPrice)
        : findNearestPoint(asks, hoverPrice);

      if (snapped) {
        const sx = xForPrice(snapped.price);
        const sy = yForCum(snapped.cumulative);
        const dotColor = snapped.side === 'bid' ? '#00C076' : '#F6465D';

        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.38)' : 'rgba(24,26,32,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, PAD_TOP);
        ctx.lineTo(sx, PAD_TOP + plotH);
        ctx.moveTo(PAD_LEFT, sy);
        ctx.lineTo(PAD_LEFT + plotW, sy);
        ctx.stroke();
        ctx.restore();

        // Active point ring
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = bg;
        ctx.stroke();

        if (tooltip) {
          const tipW = 168;
          const tipH = 82;
          const placeLeft = sx + tipW + 16 > cssW - PAD_RIGHT;
          const tx = Math.max(8, placeLeft ? sx - tipW - 12 : sx + 12);
          const ty = Math.max(PAD_TOP, Math.min(cssH - tipH - 8, sy - tipH / 2));

          tooltip.style.opacity = '1';
          tooltip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;

          if (sideLabelRef.current) {
            sideLabelRef.current.textContent =
              snapped.side === 'bid' ? 'BID DEPTH' : 'ASK DEPTH';
            sideLabelRef.current.className = `text-[10px] font-bold tracking-wider ${
              snapped.side === 'bid' ? 'text-bull' : 'text-bear'
            }`;
          }
          if (priceLabelRef.current) {
            priceLabelRef.current.textContent = formatPrice(snapped.price, symbol);
          }
          if (sizeLabelRef.current) {
            sizeLabelRef.current.textContent = formatCompact(snapped.amount);
          }
          if (cumLabelRef.current) {
            cumLabelRef.current.textContent = formatCompact(snapped.cumulative);
          }
          if (distLabelRef.current) {
            const pctFromMid =
              effectiveMid > 0
                ? ((snapped.price - effectiveMid) / effectiveMid) * 100
                : 0;
            distLabelRef.current.textContent = `${pctFromMid >= 0 ? '+' : ''}${pctFromMid.toFixed(2)}%`;
          }
        }
      }
    } else if (tooltip) {
      tooltip.style.opacity = '0';
    }
  }, [asks, bids, isDark, midPrice, spreadText, symbol]);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      draw();
    });
  }, [draw]);

  useEffect(() => {
    sizeRef.current = { w: containerRef.current?.clientWidth || sizeRef.current.w, h: height };
    draw();
  }, [draw, height]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        const h = Math.round(entry.contentRect.height) || height;
        if (w > 0 && h > 0) {
          sizeRef.current = { w, h };
          scheduleDraw();
        }
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [height, scheduleDraw]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      pointerRef.current.x = e.clientX - rect.left;
      pointerRef.current.y = e.clientY - rect.top;
      pointerRef.current.active = true;
      scheduleDraw();
    },
    [scheduleDraw],
  );

  const handleMouseLeave = useCallback(() => {
    pointerRef.current.active = false;
    if (tooltipRef.current) {
      tooltipRef.current.style.opacity = '0';
    }
    scheduleDraw();
  }, [scheduleDraw]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`relative w-full select-none overflow-hidden ${className ?? ''}`}
    >
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="block h-full w-full cursor-crosshair"
      />
      <div
        ref={tooltipRef}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="pointer-events-none absolute left-0 top-0 z-20 w-[168px] rounded border border-line bg-bg-card px-2.5 py-2 text-[11px] transition-opacity duration-75 dark:border-[#22252C] dark:bg-[#121316]"
      >
        <div className="mb-1 flex items-center justify-between">
          <span ref={sideLabelRef} className="text-[10px] font-bold">
            DEPTH
          </span>
          <span ref={distLabelRef} className="tabular tabular-nums text-[10px] text-muted">
            0.00%
          </span>
        </div>
        <div className="flex items-center justify-between py-0.5">
          <span className="text-[10px] text-muted">Price</span>
          <span ref={priceLabelRef} className="tabular tabular-nums font-semibold text-white">
            —
          </span>
        </div>
        <div className="flex items-center justify-between py-0.5">
          <span className="text-[10px] text-muted">Size</span>
          <span ref={sizeLabelRef} className="tabular tabular-nums text-white">
            —
          </span>
        </div>
        <div className="flex items-center justify-between py-0.5">
          <span className="text-[10px] text-muted">Cumulative</span>
          <span ref={cumLabelRef} className="tabular tabular-nums font-semibold text-white">
            —
          </span>
        </div>
      </div>
    </div>
  );
});
