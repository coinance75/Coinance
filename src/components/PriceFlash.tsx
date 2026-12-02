import { memo, useEffect, useRef, useState } from 'react';

interface PriceFlashProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  align?: 'left' | 'right';
}

/**
 * Renders a numeric value that briefly flashes green/red whenever it changes,
 * using paint-only CSS transitions for high-FPS price tapes.
 */
export const PriceFlash = memo(function PriceFlash({
  value,
  format,
  className,
  align = 'right',
}: PriceFlashProps) {
  const prevRef = useRef(value);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!Number.isFinite(value)) return;
    if (value !== prevRef.current) {
      setFlash(value > prevRef.current ? 'up' : 'down');
      prevRef.current = value;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setFlash(null);
        timerRef.current = null;
      }, 450);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const flashClass =
    flash === 'up'
      ? 'text-bull bg-bull/12'
      : flash === 'down'
        ? 'text-bear bg-bear/12'
        : 'text-white bg-transparent';

  return (
    <span
      className={`tabular inline-block rounded px-1 transition-colors duration-300 ${flashClass} ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className ?? ''}`}
    >
      {format(value)}
    </span>
  );
});
