import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import gsap from 'gsap';
import { X } from 'lucide-react';
import { SPRING_APPLE } from './tokens';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    setReduced(mq.matches);

    const onChange = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }

    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return reduced;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktop(mq.matches);

    const onChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }

    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isDesktop;
}

// ─── AnimatedCounter ─────────────────────────────────────────────────────────

export interface AnimatedCounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  compact?: boolean;
  className?: string;
}

function formatCounterValue(
  raw: number,
  decimals: number,
  prefix: string,
  suffix: string,
  compact: boolean,
): string {
  const safeDecimals = Math.min(20, Math.max(0, Math.floor(decimals)));
  const safeValue = Number.isFinite(raw) ? raw : 0;

  const formatted = compact
    ? new Intl.NumberFormat('en-US', {
        notation: 'compact',
        minimumFractionDigits: safeDecimals,
        maximumFractionDigits: safeDecimals > 0 ? safeDecimals : 1,
      }).format(safeValue)
    : new Intl.NumberFormat('en-US', {
        minimumFractionDigits: safeDecimals,
        maximumFractionDigits: safeDecimals,
      }).format(safeValue);

  return `${prefix}${formatted}${suffix}`;
}

/**
 * IntersectionObserver-triggered smooth numeric count-up powered by GSAP.
 * Updates DOM text directly at 60fps without React re-renders and snaps
 * immediately to the final value when `prefers-reduced-motion` is enabled.
 */
export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  compact = false,
  className = '',
}: AnimatedCounterProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const hasEnteredRef = useRef(false);
  const currentValRef = useRef(0);
  const prefersReducedMotion = usePrefersReducedMotion();

  const targetValue = Number.isFinite(value) ? value : 0;

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const applyText = (num: number) => {
      el.textContent = formatCounterValue(num, decimals, prefix, suffix, compact);
    };

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      tweenRef.current?.kill();
      hasEnteredRef.current = true;
      currentValRef.current = targetValue;
      applyText(targetValue);
      return;
    }

    const startTween = (from: number, to: number, duration: number) => {
      tweenRef.current?.kill();
      const proxy = { val: from };
      tweenRef.current = gsap.to(proxy, {
        val: to,
        duration,
        ease: 'power3.out',
        overwrite: true,
        onUpdate: () => {
          currentValRef.current = proxy.val;
          applyText(proxy.val);
        },
        onComplete: () => {
          currentValRef.current = to;
          applyText(to);
        },
      });
    };

    if (hasEnteredRef.current) {
      startTween(currentValRef.current, targetValue, 0.55);
      return () => {
        tweenRef.current?.kill();
      };
    }

    applyText(0);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || !entry.isIntersecting) return;
        hasEnteredRef.current = true;
        observer.disconnect();
        startTween(0, targetValue, 1.05);
      },
      { threshold: 0.15 },
    );

    observer.observe(el);

    return () => {
      observer.disconnect();
      tweenRef.current?.kill();
    };
  }, [targetValue, decimals, prefix, suffix, compact, prefersReducedMotion]);

  return (
    <span
      ref={spanRef}
      className={`tabular-nums ${className}`.trim()}
      aria-label={formatCounterValue(targetValue, decimals, prefix, suffix, compact)}
    >
      {formatCounterValue(
        prefersReducedMotion ? targetValue : 0,
        decimals,
        prefix,
        suffix,
        compact,
      )}
    </span>
  );
}

// ─── Skeleton Primitives ─────────────────────────────────────────────────────

export interface SkeletonProps {
  className?: string;
}

/**
 * GPU-composited shimmer placeholder (`transform` only).
 */
export function Skeleton({ className = 'h-4 w-full' }: SkeletonProps) {
  return (
    <div
      aria-busy="true"
      className={`skeleton-shimmer rounded-lg bg-bg-hover/90 dark:bg-white/[0.06] ${className}`.trim()}
    />
  );
}

export interface SkeletonRowProps {
  columns?: number;
  className?: string;
}

/**
 * Multi-column table / market list shimmer row (`aria-busy="true"`).
 */
export function SkeletonRow({ columns = 4, className = '' }: SkeletonRowProps) {
  const count = Math.max(1, Math.floor(columns));

  return (
    <div
      aria-busy="true"
      className={`flex items-center gap-3 py-2.5 ${className}`.trim()}
    >
      {Array.from({ length: count }, (_, idx) => {
        const widthClass =
          idx === 0
            ? 'h-4 flex-[1.4]'
            : idx === count - 1
              ? 'h-4 w-16 shrink-0'
              : 'h-4 flex-1';
        return <Skeleton key={idx} className={widthClass} />;
      })}
    </div>
  );
}

export interface SkeletonCardProps {
  className?: string;
}

/**
 * Card-level shimmer placeholder (`aria-busy="true"`).
 */
export function SkeletonCard({ className = '' }: SkeletonCardProps) {
  return (
    <div
      aria-busy="true"
      className={`apple-glass-card rounded-card p-5 space-y-4 ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-14 rounded-full" />
      </div>
      <Skeleton className="h-8 w-44" />
      <div className="space-y-2 pt-1">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>
    </div>
  );
}

// ─── BottomSheet ─────────────────────────────────────────────────────────────

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
}

/**
 * Responsive modal / sheet wrapper:
 * - On `md:` desktop: centered animated modal (`modal-panel-in`)
 * - On `< md` mobile: drag-to-dismiss bottom sheet with 44px handle & `safe-bottom`
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}: BottomSheetProps) {
  const titleId = useId();
  const isDesktop = useIsDesktop();
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    if (info.offset.y > 88 || info.velocity.y > 480) {
      onClose();
    }
  };

  const handleContentPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.scrollTop > 0) {
      event.stopPropagation();
    }
  };

  const content = (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          className="fixed inset-0 z-[70] flex items-end justify-center md:items-center md:p-4"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          {isDesktop ? (
            /* Desktop centered modal */
            <div
              className={`modal-panel-in relative z-10 flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-card border border-line bg-bg-card shadow-glass-lg dark:border-[#22252C] dark:bg-[#121316]`}
            >
              {(title || subtitle) && (
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4 dark:border-[#22252C]">
                  <div className="min-w-0">
                    {title && (
                      <h2
                        id={titleId}
                        className="text-base font-semibold tracking-tight text-white"
                      >
                        {title}
                      </h2>
                    )}
                    {subtitle && (
                      <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="tap-target -mr-2 -mt-1 inline-flex shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-bg-hover hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {children}
              </div>
            </div>
          ) : (
            /* Mobile drag-to-dismiss bottom sheet */
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={prefersReducedMotion ? { duration: 0.01 } : SPRING_APPLE}
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0.05, bottom: 0.35 }}
              onDragEnd={handleDragEnd}
              className="safe-bottom relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] border-x border-t border-line bg-bg-card shadow-glass-lg dark:border-[#22252C] dark:bg-[#121316]"
            >
              {/* 44px drag handle bar */}
              <div
                aria-hidden="true"
                className="flex h-[44px] w-full shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              >
                <span className="h-1 w-10 rounded-full bg-line dark:bg-white/20" />
              </div>

              {(title || subtitle) && (
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 pb-3.5 dark:border-[#22252C]">
                  <div className="min-w-0">
                    {title && (
                      <h2
                        id={titleId}
                        className="text-base font-semibold tracking-tight text-white"
                      >
                        {title}
                      </h2>
                    )}
                    {subtitle && (
                      <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close sheet"
                    className="tap-target -mr-2 -mt-1 inline-flex shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-bg-hover hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div
                onPointerDown={handleContentPointerDown}
                className="ios-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4"
              >
                {children}
              </div>
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') {
    return content;
  }

  return createPortal(content, document.body);
}
