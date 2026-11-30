import { memo } from 'react';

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
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const stepX = (w - pad * 2) / (data.length - 1);
  return data
    .map((v, i) => {
      const x = pad + i * stepX;
      const y = pad + (h - pad * 2) * (1 - (v - min) / span);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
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
  const up = data.length >= 2 && data[data.length - 1] >= data[0];
  const color = stroke ?? (up ? '#0ECB81' : '#F6465D');
  const fillColor = fill ?? (up ? 'rgba(14,203,129,0.12)' : 'rgba(246,70,93,0.12)');
  const linePath = normPath(data, width, height);
  const areaPath = linePath ? `${linePath} L${width - 2},${height - 2} L2,${height - 2} Z` : '';
  const gid = `spark-${up ? 'u' : 'd'}-${width}-${height}`;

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
});
