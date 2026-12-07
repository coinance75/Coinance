import { memo, useLayoutEffect, useRef } from 'react';

export interface PriceFlashProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  align?: 'left' | 'right';
}

const OVERLAY_BASE =
  'pointer-events-none absolute inset-0 rounded opacity-0';

/**
 * Renders a numeric value that flashes green/red on every tick using
 * CSS-only GPU-composited keyframes (`opacity` + `transform`) and keyframe
 * name alternation — zero `useState` churn and zero `setTimeout` timers.
 */
export const PriceFlash = memo(function PriceFlash({
  value,
  format,
  className,
  align = 'right',
}: PriceFlashProps) {
  const prevRef = useRef(value);
  const phaseRef = useRef(false);
  const overlayRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!Number.isFinite(value)) return;
    const prev = prevRef.current;
    if (value === prev) return;

    const dir = value > prev ? 'up' : 'down';
    prevRef.current = value;

    const overlay = overlayRef.current;
    if (!overlay) return;

    phaseRef.current = !phaseRef.current;
    const suffix = phaseRef.current ? 'a' : 'b';
    overlay.className = `${OVERLAY_BASE} okx-flash-${dir}-${suffix}`;
  }, [value]);

  const hasTextTone = /\btext-(bull|bear|brand|emerald|rose|amber|cyan|muted)\b/.test(
    className ?? '',
  );

  return (
    <span
      className={`tabular tabular-nums relative inline-block overflow-hidden rounded px-1 ${
        hasTextTone ? '' : 'text-white'
      } ${align === 'right' ? 'text-right' : 'text-left'} ${className ?? ''}`}
    >
      <span ref={overlayRef} aria-hidden="true" className={OVERLAY_BASE} />
      <span className="relative z-10">{format(value)}</span>
    </span>
  );
});
