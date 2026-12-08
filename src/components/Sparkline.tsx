import { memo, useCallback, useEffect, useRef } from 'react';
import { useTheme } from '@/context/ThemeContext';

export interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  className?: string;
}

function areSparklinePropsEqual(
  prev: SparklineProps,
  next: SparklineProps,
): boolean {
  if (
    prev.width !== next.width ||
    prev.height !== next.height ||
    prev.stroke !== next.stroke ||
    prev.fill !== next.fill ||
    prev.strokeWidth !== next.strokeWidth ||
    prev.className !== next.className
  ) {
    return false;
  }
  if (prev.data === next.data) return true;
  if (prev.data.length !== next.data.length) return false;
  for (let i = 0; i < prev.data.length; i++) {
    if (prev.data[i] !== next.data[i]) return false;
  }
  return true;
}

function drawSparkline(
  canvas: HTMLCanvasElement,
  cssW: number,
  cssH: number,
  data: number[],
  stroke: string | undefined,
  fill: string | undefined,
  strokeWidth: number,
  isDark: boolean,
): void {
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
  if (isDark) {
    ctx.fillStyle = '#0A0B0D';
    ctx.fillRect(0, 0, cssW, cssH);
  } else {
    ctx.clearRect(0, 0, cssW, cssH);
  }

  if (data.length < 2) return;

  let min = data[0];
  let max = data[0];
  for (let i = 1; i < data.length; i++) {
    const v = data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const up = data[data.length - 1] >= data[0];
  const lineColor = stroke ?? (up ? '#00C076' : '#F6465D');
  const areaColor =
    fill ?? (up ? 'rgba(0, 192, 118, 0.18)' : 'rgba(246, 70, 93, 0.18)');

  const pad = 2;
  const plotW = Math.max(cssW - pad * 2, 1);
  const plotH = Math.max(cssH - pad * 2, 1);
  const span = max - min || 1;
  const stepX = plotW / (data.length - 1);

  const ptsX = new Float64Array(data.length);
  const ptsY = new Float64Array(data.length);
  for (let i = 0; i < data.length; i++) {
    ptsX[i] = pad + i * stepX;
    ptsY[i] = pad + plotH * (1 - (data[i] - min) / span);
  }

  // Area gradient fill
  const grad = ctx.createLinearGradient(0, 0, 0, cssH);
  grad.addColorStop(0, areaColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.beginPath();
  ctx.moveTo(ptsX[0], ptsY[0]);
  for (let i = 1; i < data.length; i++) {
    ctx.lineTo(ptsX[i], ptsY[i]);
  }
  ctx.lineTo(ptsX[data.length - 1], cssH - pad);
  ctx.lineTo(ptsX[0], cssH - pad);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp stroke
  ctx.beginPath();
  ctx.moveTo(ptsX[0], ptsY[0]);
  for (let i = 1; i < data.length; i++) {
    ctx.lineTo(ptsX[i], ptsY[i]);
  }
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = strokeWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/**
 * High-DPI Canvas sparkline renderer with ResizeObserver support and
 * deep-equality memoization for zero-jitter market lists.
 */
export const Sparkline = memo(function Sparkline({
  data,
  width = 80,
  height = 28,
  stroke,
  fill,
  strokeWidth = 1.5,
  className,
}: SparklineProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const measuredSizeRef = useRef<{ w: number; h: number }>({
    w: width,
    h: height,
  });

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = measuredSizeRef.current;
    drawSparkline(
      canvas,
      w > 0 ? w : width,
      h > 0 ? h : height,
      data,
      stroke,
      fill,
      strokeWidth,
      isDark,
    );
  }, [data, width, height, stroke, fill, strokeWidth, isDark]);

  useEffect(() => {
    measuredSizeRef.current = { w: width, h: height };
    renderCanvas();
  }, [renderCanvas, width, height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        const h = Math.round(entry.contentRect.height);
        if (
          w > 0 &&
          h > 0 &&
          (w !== measuredSizeRef.current.w || h !== measuredSizeRef.current.h)
        ) {
          measuredSizeRef.current = { w, h };
          renderCanvas();
        }
      }
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [renderCanvas]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={`block shrink-0 ${className ?? ''}`}
      aria-hidden="true"
    />
  );
}, areSparklinePropsEqual);
