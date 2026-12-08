import { useEffect, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let activeLenis: Lenis | null = null;

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Smoothly (or immediately) scrolls the window back to the top.
 * Uses the active Lenis instance when smooth scroll is running, falling back
 * to native `window.scrollTo` when Lenis is disabled or reduced motion is active.
 */
export function scrollWindowTop(instant = false): void {
  if (typeof window === 'undefined') return;

  const immediate = instant || isReducedMotionPreferred();

  if (activeLenis) {
    activeLenis.scrollTo(0, { immediate });
    return;
  }

  window.scrollTo({
    top: 0,
    behavior: immediate ? 'auto' : 'smooth',
  });
}

/**
 * Mounts Lenis smooth scrolling synchronized with GSAP ScrollTrigger.
 * Automatically skips Lenis when `enabled` is false or when the user prefers
 * reduced motion, and preserves native scrolling inside dense terminal panes
 * and modal dialogs.
 */
export function useLenisScroll(enabled = true): void {
  const [reducedMotion, setReducedMotion] = useState<boolean>(isReducedMotionPreferred);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    setReducedMotion(mq.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }

    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled || reducedMotion) {
      return;
    }

    const lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
      touchMultiplier: 1,
      wheelMultiplier: 1,
      respectReducedMotion: true,
      prevent: (node) =>
        Boolean(
          node instanceof Element &&
            node.closest(
              '[data-lenis-prevent], .thin-scroll, .ios-scroll, .tv-lightweight-charts, [role="dialog"]',
            ),
        ),
    });

    activeLenis = lenis;

    const handleScroll = () => {
      ScrollTrigger.update();
    };
    lenis.on('scroll', handleScroll);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.off('scroll', handleScroll);
      lenis.destroy();
      if (activeLenis === lenis) {
        activeLenis = null;
      }
    };
  }, [enabled, reducedMotion]);
}
