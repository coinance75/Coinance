import { memo, useId, useMemo } from 'react';

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  className?: string;
}

function normPath(data: number[], w: number, h: number, pad = 2): string {
  if (data.length < 2) return '';
  let min = data[0];
  let max = data[0];
  for (let i = 1; i < data.length; i++) {
    if (data[i] < min) min = data[i];
    if (data[i] > max) max = data[i];
  }
  const span = max - min || 1;
  const stepX = (w - pad * 2) / (data.length - 1);
  const parts: string[] = [];
  for (let i = 0; i < data.length; i++) {
    const x = pad + i * stepX;
    const y = pad + (h - pad * 2) * (1 - (data[i] - min) / span);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return parts.join(' ');
}

function areSparklinePropsEqual(prev: SparklineProps, next: SparklineProps): boolean {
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

export const Sparkline = memo(function Sparkline({
  data,
  width = 80,
  height = 28,
  stroke,
  fill,
  strokeWidth = 1.5,
  className,
}: SparklineProps) {
  const uid = useId();
  const up = data.length >= 2 && data[data.length - 1] >= data[0];
  const color = stroke ?? (up ? '#0ECB81' : '#F6465D');
  const fillColor = fill ?? (up ? 'rgba(14,203,129,0.14)' : 'rgba(246,70,93,0.14)');

  const { linePath, areaPath } = useMemo(() => {
    const line = normPath(data, width, height);
    const area = line ? `${line} L${width - 2},${height - 2} L2,${height - 2} Z` : '';
    return { linePath: line, areaPath: area };
  }, [data, width, height]);

  const gid = `spark-${uid}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fillColor} />
          <stop offset="100%" stopColor="transparent" />
        </linearGradient>
      </defs>
      {areaPath && <path d={areaPath} fill={`url(#${gid})`} stroke="none" />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}, areSparklinePropsEqual);
