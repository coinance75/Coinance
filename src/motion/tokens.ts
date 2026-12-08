import type { TargetAndTransition, Variants } from 'framer-motion';

/**
 * Apple-grade spring physics (fluid modal & sheet transitions).
 */
export const SPRING_APPLE = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
  mass: 0.9,
};

/**
 * Snappy tactile spring for buttons, tabs, and compact micro-interactions.
 */
export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

/**
 * Signature Apple cubic-bezier deceleration curve.
 */
export const EASE_APPLE = [0.22, 1, 0.36, 1] as const;

/**
 * Shared viewport trigger configuration for scroll-linked reveals.
 */
export const VIEWPORT_REVEAL = {
  once: true,
  amount: 0.18,
} as const;

/**
 * Tactile press scale feedback for interactive controls (GPU transform only).
 */
export const PRESS_TAP: TargetAndTransition = {
  scale: 0.97,
};

/**
 * GPU-only (transform + opacity) upward fade-in reveal variant.
 */
export const fadeSlideUp: Variants = {
  hidden: {
    opacity: 0,
    y: 18,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.48,
      ease: EASE_APPLE,
    },
  },
};

/**
 * Parent container variant orchestrating staggered child entrances.
 */
export const staggerContainer: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

/**
 * Child item variant paired with `staggerContainer` (transform + opacity only).
 */
export const staggerItem: Variants = {
  hidden: {
    opacity: 0,
    y: 14,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.42,
      ease: EASE_APPLE,
    },
  },
};
