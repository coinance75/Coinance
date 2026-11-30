import { memo, useEffect, useRef, useState } from 'react';

interface PriceFlashProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  align?: 'left' | 'right';
}

/**
 * Renders a numeric value that briefly flashes green/red whenever it changes,
 * mimicking exchange price-tape behavior.
 */
export const PriceFlash = memo(function PriceFlash({
  value,
  format,
  className,
  align = 'right',
}: PriceFlashProps) {
  const prev = useRef(value);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (value !== prev.current) {
      setFlash(value > prev.current ? 'up' : 'down');
      prev.current = value;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setFlash(null), 600);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [value]);

  const color =
    flash === 'up' ? 'text-bull' : flash === 'down' ? 'text-bear' : '';
  const bg = flash === 'up' ? 'bg-bull/10' : flash === 'down' ? 'bg-bear/10' : '';

  return (
    <span
      className={`tabular rounded px-1 transition-colors duration-500 ${color} ${bg} ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className ?? ''}`}
    >
      {format(value)}
    </span>
  );
});
