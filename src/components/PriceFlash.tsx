import { memo, useLayoutEffect, useRef } from 'react';

export interface PriceFlashProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  align?: 'left' | 'right';
}

const OVERLAY_BASE =
  'pointer-events-none absolute inset-0 rounded opacity-0';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let reducedMotionMq: MediaQueryList | null | undefined;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  if (reducedMotionMq === undefined) {
    reducedMotionMq = window.matchMedia(REDUCED_MOTION_QUERY);
  }
  return Boolean(reducedMotionMq?.matches);
}

/**
 * Renders a numeric value that flashes green/red on every tick using
 * CSS-only GPU-composited keyframes (`opacity` + `transform`) and keyframe
 * name alternation — zero `useState` churn and zero `setTimeout` timers.
 * Respects `prefers-reduced-motion` cleanly without React re-renders.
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
  const textRef = useRef<HTMLSpanElement>(null);
  const textAnimRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (!Number.isFinite(value)) return;
    const prev = prevRef.current;
    if (value === prev) return;

    const dir = value > prev ? 'up' : 'down';
    prevRef.current = value;

    const overlay = overlayRef.current;
    const textEl = textRef.current;

    if (prefersReducedMotion()) {
      textAnimRef.current?.cancel();
      if (overlay) {
        overlay.className = OVERLAY_BASE;
      }
      return;
    }

    if (overlay) {
      phaseRef.current = !phaseRef.current;
      const suffix = phaseRef.current ? 'a' : 'b';
      overlay.className = `${OVERLAY_BASE} okx-flash-${dir}-${suffix}`;
    }

    if (textEl && typeof textEl.animate === 'function') {
      textAnimRef.current?.cancel();
      const offsetY = dir === 'up' ? 1.5 : -1.5;
      textAnimRef.current = textEl.animate(
        [
          { opacity: 0.78, transform: `translate3d(0, ${offsetY}px, 0)` },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        {
          duration: 220,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        },
      );
    }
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
      <span ref={textRef} className="relative z-10 inline-block tabular-nums will-change-transform">
        {format(value)}
      </span>
    </span>
  );
});
