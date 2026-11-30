/**
 * Glass3DTilt — Stage A Glassmorphism System
 *
 * A pointer-reactive 3D tilt wrapper using Framer Motion.
 * Applies smooth rotateX/rotateY on mouse/touch move with an optional
 * specular glare highlight that follows the pointer.
 *
 * Usage:
 *   <Glass3DTilt maxTilt={12} scaleOnHover={1.03} glare className="rounded-2xl">
 *     <YourCard />
 *   </Glass3DTilt>
 */

import React, { useRef, useCallback } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type SpringOptions,
} from 'framer-motion';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface Glass3DTiltProps {
  /** Child elements rendered inside the tilt container. */
  children: React.ReactNode;
  /**
   * Maximum tilt angle in degrees on each axis.
   * @default 10
   */
  maxTilt?: number;
  /**
   * Scale factor applied on hover.
   * @default 1.02
   */
  scaleOnHover?: number;
  /**
   * Show a specular glare highlight that follows the pointer.
   * @default false
   */
  glare?: boolean;
  /**
   * Additional className applied to the outer perspective wrapper.
   */
  className?: string;
  /**
   * Additional className applied to the inner tilt element.
   */
  innerClassName?: string;
  /**
   * Disable tilt and glare (e.g. for reduced-motion or touch-only flows).
   * @default false
   */
  disabled?: boolean;
  /**
   * Respect `prefers-reduced-motion` automatically.
   * When true (the default) and the user has requested reduced motion,
   * tilt and glare are silently disabled.
   * @default true
   */
  respectReducedMotion?: boolean;
  /** Spring config for the tilt motion values. */
  spring?: SpringOptions;
}

// ─── Defaults ─────────────────────────────────────────────────────────────────

const DEFAULT_SPRING: SpringOptions = {
  stiffness: 300,
  damping: 30,
  mass: 0.6,
};

// ─── Component ────────────────────────────────────────────────────────────────

const Glass3DTilt = React.forwardRef<HTMLDivElement, Glass3DTiltProps>(
  (
    {
      children,
      maxTilt = 10,
      scaleOnHover = 1.02,
      glare = false,
      className = '',
      innerClassName = '',
      disabled = false,
      respectReducedMotion = true,
      spring = DEFAULT_SPRING,
    },
    ref,
  ) => {
    // Detect reduced-motion preference
    const prefersReducedMotion =
      respectReducedMotion &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isDisabled = disabled || prefersReducedMotion;

    // Raw pointer-relative motion values (-0.5 … +0.5)
    const rawX = useMotionValue(0); // maps to rotateY
    const rawY = useMotionValue(0); // maps to rotateX

    // Glare position (0 … 100 %)
    const glareX = useMotionValue(50);
    const glareY = useMotionValue(50);

    // Smooth spring output
    const springX = useSpring(rawX, spring);
    const springY = useSpring(rawY, spring);
    const scale = useMotionValue(1);
    const springScale = useSpring(scale, spring);

    // Map spring values to rotate degrees
    const rotateY = useTransform(springX, [-0.5, 0.5], [-maxTilt, maxTilt]);
    const rotateX = useTransform(springY, [-0.5, 0.5], [maxTilt, -maxTilt]);

    // Ref for bounding-rect lookup
    const innerRef = useRef<HTMLDivElement | null>(null);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (isDisabled) return;
        const el = innerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        rawX.set(x);
        rawY.set(y);
        if (glare) {
          glareX.set(((e.clientX - rect.left) / rect.width) * 100);
          glareY.set(((e.clientY - rect.top) / rect.height) * 100);
        }
      },
      [isDisabled, rawX, rawY, glare, glareX, glareY],
    );

    const handlePointerEnter = useCallback(() => {
      if (isDisabled) return;
      scale.set(scaleOnHover);
    }, [isDisabled, scale, scaleOnHover]);

    const handlePointerLeave = useCallback(() => {
      rawX.set(0);
      rawY.set(0);
      scale.set(1);
      if (glare) {
        glareX.set(50);
        glareY.set(50);
      }
    }, [rawX, rawY, scale, glare, glareX, glareY]);

    // Merge forwarded ref with internal ref
    const setRef = useCallback(
      (node: HTMLDivElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }
      },
      [ref],
    );

    if (isDisabled) {
      // Render a plain div — no tilt, no glare, click events fully intact
      return (
        <div
          ref={setRef}
          className={`${className} ${innerClassName}`.trim()}
        >
          {children}
        </div>
      );
    }

    return (
      /* Outer perspective wrapper */
      <div className={`perspective-1000 ${className}`.trim()}>
        {/* Tilt + scale layer */}
        <motion.div
          ref={setRef}
          className={`preserve-3d relative ${innerClassName}`.trim()}
          style={{ rotateX, rotateY, scale: springScale }}
          onPointerMove={handlePointerMove}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          // keep pointer events on children working
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}

          {/* Optional specular glare overlay */}
          {glare && (
            <GlareOverlay glareX={glareX} glareY={glareY} />
          )}
        </motion.div>
      </div>
    );
  },
);

Glass3DTilt.displayName = 'Glass3DTilt';

// ─── Glare overlay sub-component ─────────────────────────────────────────────

interface GlareOverlayProps {
  glareX: ReturnType<typeof useMotionValue<number>>;
  glareY: ReturnType<typeof useMotionValue<number>>;
}

function GlareOverlay({ glareX, glareY }: GlareOverlayProps) {
  const background = useTransform(
    [glareX, glareY],
    ([x, y]: number[]) =>
      `radial-gradient(circle at ${x}% ${y}%, rgba(255,255,255,0.22) 0%, transparent 55%)`,
  );

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] backface-hidden"
      style={{ background }}
    />
  );
}

export default Glass3DTilt;
