import { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  CandlestickChart,
  CheckCircle2,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import type { Page } from '@/types';
import { COINS } from '@/data/coins';
import { CoinIcon } from '@/components/CoinIcon';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import { AnimatedCounter } from '@/motion/MotionPrimitives';
import { EASE_APPLE, PRESS_TAP, SPRING_SNAPPY } from '@/motion/tokens';

interface HeroBannerProps {
  isLoggedIn?: boolean;
  onDeposit: () => void;
  onBuyCrypto: () => void;
  onAuthClick?: (mode?: 'login' | 'signup') => void;
  onSignUpClick?: () => void;
  onNavigate?: (p: Page) => void;
}

const VAULT_ORBS = [
  {
    base: 'BTC',
    size: 32,
    posClass: 'left-3 top-2',
    z: 38,
    glow: '0 8px 22px rgba(184,255,0,0.16)',
    floatY: -6,
    duration: 4.2,
    delay: 0,
  },
  {
    base: 'ETH',
    size: 28,
    posClass: 'right-4 top-3',
    z: 32,
    glow: '0 8px 20px rgba(255,255,255,0.12)',
    floatY: -5,
    duration: 4.8,
    delay: 0.4,
  },
  {
    base: 'SOL',
    size: 26,
    posClass: 'left-6 bottom-12',
    z: 30,
    glow: '0 8px 20px rgba(0,192,118,0.18)',
    floatY: -5,
    duration: 3.9,
    delay: 0.8,
  },
  {
    base: 'USDT',
    size: 26,
    posClass: 'right-10 bottom-14 hidden sm:flex',
    z: 36,
    glow: '0 8px 20px rgba(0,192,118,0.18)',
    floatY: -6,
    duration: 4.5,
    delay: 1.1,
  },
] as const;

export function HeroBanner({
  isLoggedIn,
  onDeposit,
  onBuyCrypto,
  onAuthClick,
  onSignUpClick,
  onNavigate,
}: HeroBannerProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [quickContact, setQuickContact] = useState('');
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const vaultParallaxY = useTransform(
    scrollYProgress,
    [0, 1],
    [0, shouldReduceMotion ? 0 : -24],
  );
  const vaultParallaxScale = useTransform(
    scrollYProgress,
    [0, 1],
    [1, shouldReduceMotion ? 1 : 0.985],
  );

  const handleQuickSignup = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isLoggedIn) {
      onBuyCrypto();
      return;
    }
    const prefill = quickContact.trim();
    if (prefill) {
      try {
        sessionStorage.setItem('coinance.auth.prefill', prefill);
      } catch {
        /* ignore storage errors */
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('coinance:open-auth', {
          detail: { mode: 'signup', prefill },
        }),
      );
    }
    if (onSignUpClick) {
      onSignUpClick();
    } else {
      onAuthClick?.('signup');
    }
  };

  return (
    <section
      ref={heroRef}
      className="apple-glass-card relative overflow-hidden rounded-3xl p-5 md:p-8 lg:p-10"
    >
      {/* Crisp subtle hairline top accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-line to-transparent dark:via-[#2B303A]"
      />

      <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1.12fr_0.88fr]">
        <div>
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.35, ease: EASE_APPLE }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-bg-elevate px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316]">
              <span className="h-1.5 w-1.5 rounded-full bg-bull" />
              Institutional Spot &amp; 125x Perps
            </span>
          </motion.div>

          <motion.h1
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.42,
              delay: shouldReduceMotion ? 0 : 0.04,
              ease: EASE_APPLE,
            }}
            className="font-display mt-4 text-4xl font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-5xl lg:text-[64px] xl:text-[72px]"
          >
            Trade smarter with Coinance
          </motion.h1>

          <motion.p
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.4,
              delay: shouldReduceMotion ? 0 : 0.08,
              ease: EASE_APPLE,
            }}
            className="mt-4 max-w-lg text-sm leading-relaxed text-muted md:text-base"
          >
            Low-latency spot execution and 125x perpetual futures across{' '}
            <span className="tabular font-semibold text-white">
              <AnimatedCounter value={COINS.length} />
            </span>{' '}
            live markets with real-time Binance feeds and segregated ledger custody.
          </motion.p>

          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.4,
              delay: shouldReduceMotion ? 0 : 0.12,
              ease: EASE_APPLE,
            }}
            className="mt-6"
          >
            {isLoggedIn ? (
              <div className="flex flex-wrap items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                  transition={SPRING_SNAPPY}
                  onClick={onBuyCrypto}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-onBrand transition-opacity hover:opacity-90"
                >
                  Start Trading
                  <ArrowRight className="h-4 w-4" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                  transition={SPRING_SNAPPY}
                  onClick={onDeposit}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-bg-elevate px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]"
                >
                  <ArrowDownToLine className="h-4 w-4 text-white dark:text-[#B8FF00]" />
                  Deposit
                </motion.button>
              </div>
            ) : (
              <div className="space-y-3">
                <form
                  onSubmit={handleQuickSignup}
                  className="flex max-w-md flex-col gap-2 sm:flex-row sm:items-center sm:rounded-full sm:border sm:border-line sm:bg-bg-input sm:p-1.5 dark:sm:border-[#22252C] dark:sm:bg-[#121316]"
                >
                  <input
                    type="text"
                    value={quickContact}
                    onChange={(e) => setQuickContact(e.target.value)}
                    placeholder="Email or mobile number"
                    aria-label="Email or mobile number for instant signup"
                    className="h-11 flex-1 rounded-full border border-line bg-bg-input px-4 text-sm text-white placeholder:text-muted focus:border-brand/50 focus:outline-none dark:border-[#22252C] dark:bg-[#121316] sm:h-10 sm:border-0 sm:bg-transparent sm:px-3.5 dark:sm:bg-transparent"
                  />
                  <motion.button
                    type="submit"
                    whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                    transition={SPRING_SNAPPY}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-6 text-sm font-semibold text-onBrand transition-opacity hover:opacity-90 sm:h-10"
                  >
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                </form>

                <div className="flex flex-wrap items-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                    transition={SPRING_SNAPPY}
                    onClick={onDeposit}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-bg-elevate px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:min-h-0"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5 text-white dark:text-[#B8FF00]" />
                    Deposit Funds
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                    transition={SPRING_SNAPPY}
                    onClick={() => onAuthClick?.('login')}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-transparent px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-white sm:min-h-0"
                  >
                    Already have an account? Log in
                  </motion.button>
                </div>
              </div>
            )}
          </motion.div>

          {/* Quick platform shortcuts */}
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Explore</span>
            <div className="h-px w-4 bg-line dark:bg-[#22252C]" />
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              transition={SPRING_SNAPPY}
              onClick={() => onNavigate?.('trade')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-bg-elevate px-3 py-1.5 font-medium text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:min-h-0"
            >
              <CandlestickChart className="h-3.5 w-3.5 text-white dark:text-[#B8FF00]" /> Spot
            </motion.button>
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              transition={SPRING_SNAPPY}
              onClick={() => onNavigate?.('futures')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-bg-elevate px-3 py-1.5 font-medium text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:min-h-0"
            >
              <TrendingUp className="h-3.5 w-3.5 text-bull" /> Futures 125x
            </motion.button>
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              transition={SPRING_SNAPPY}
              onClick={() => onNavigate?.('futures')}
              className="hidden items-center gap-1.5 rounded-xl border border-line bg-bg-elevate px-3 py-1.5 font-medium text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:inline-flex"
            >
              <Users className="h-3.5 w-3.5 text-white dark:text-[#B8FF00]" /> Copy Trade
            </motion.button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-bg-elevate/70 px-3 py-1 dark:border-[#22252C] dark:bg-[#121316]">
              <ShieldCheck className="h-3.5 w-3.5 text-bull" /> Double-entry ledger
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-bg-elevate/70 px-3 py-1 dark:border-[#22252C] dark:bg-[#121316]">
              <span className="h-1 w-1 rounded-full bg-muted" />
              <AnimatedCounter value={0.1} decimals={1} suffix="%" className="font-semibold text-white" />{' '}
              spot fee
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-bg-elevate/70 px-3 py-1 dark:border-[#22252C] dark:bg-[#121316]">
              <span className="h-1 w-1 rounded-full bg-muted" />
              <AnimatedCounter value={COINS.length} className="font-semibold text-white" />{' '}
              live pairs
            </span>
          </div>
        </div>

        {/* Right: Interactive 3D Perspective Obsidian Trading Canvas with GPU Scroll Parallax */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: shouldReduceMotion ? 0.01 : 0.45,
            delay: shouldReduceMotion ? 0 : 0.08,
            ease: EASE_APPLE,
          }}
          style={shouldReduceMotion ? undefined : { y: vaultParallaxY, scale: vaultParallaxScale }}
          className="flex flex-col gap-2.5 will-change-transform"
        >
          <div className="perspective-1200">
            <Glass3DTilt
              maxTilt={8}
              scaleOnHover={1.015}
              glare={false}
              className="rounded-2xl"
              innerClassName="rounded-2xl preserve-3d"
            >
              <div
                data-force-white="true"
                className="preserve-3d relative rounded-2xl border border-[#22252C] bg-[#0A0B0D] p-5 text-white"
              >
                {/* Clipped obsidian grid backdrop */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                >
                  <div
                    className="absolute inset-0 opacity-[0.06]"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
                      backgroundSize: '24px 24px',
                    }}
                  />
                  <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#22252C]" />
                  <div className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#B8FF00]/15" />
                </div>

                {/* Top Vault Status Header */}
                <div
                  className="preserve-3d relative z-10 flex items-center justify-between"
                  style={{ transform: 'translateZ(20px)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                      Matching Engine
                    </span>
                    <span className="rounded border border-[#B8FF00]/35 bg-[#B8FF00]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#B8FF00]">
                      Obsidian Core
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22252C] bg-[#121316] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00C076] animate-pulse" />
                    Live Depth
                  </span>
                </div>

                {/* 3D Layered Stage: Candlestick Chart + Floating Coin Orbs + Execution Cards */}
                <div className="preserve-3d relative z-10 mt-3 h-[205px] sm:h-[215px]">
                  {/* Layer 1: Crisp Candlestick + Lime/White Price Curve */}
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ transform: 'translateZ(10px)' }}
                  >
                    <svg viewBox="0 0 360 190" className="h-full w-full" aria-hidden="true">
                      <defs>
                        <linearGradient id="okxArea3D" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#B8FF00" stopOpacity="0.18" />
                          <stop offset="65%" stopColor="#00C076" stopOpacity="0.06" />
                          <stop offset="100%" stopColor="#0A0B0D" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="okxStroke3D" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#FFFFFF" />
                          <stop offset="55%" stopColor="#E2E5EB" />
                          <stop offset="100%" stopColor="#B8FF00" />
                        </linearGradient>
                      </defs>
                      {[36, 76, 116, 156].map((y) => (
                        <line
                          key={y}
                          x1="12"
                          y1={y}
                          x2="348"
                          y2={y}
                          stroke="#22252C"
                          strokeDasharray="3 3"
                        />
                      ))}
                      {[
                        { x: 34, y: 114, h: 28, up: true },
                        { x: 64, y: 100, h: 34, up: true },
                        { x: 94, y: 108, h: 22, up: false },
                        { x: 124, y: 86, h: 40, up: true },
                        { x: 154, y: 76, h: 32, up: true },
                        { x: 184, y: 90, h: 26, up: false },
                        { x: 214, y: 64, h: 42, up: true },
                        { x: 244, y: 52, h: 36, up: true },
                        { x: 274, y: 60, h: 24, up: false },
                        { x: 304, y: 36, h: 44, up: true },
                      ].map((c, idx) => (
                        <g key={idx} opacity={0.9}>
                          <line
                            x1={c.x + 6}
                            y1={c.y - 9}
                            x2={c.x + 6}
                            y2={c.y + c.h + 9}
                            stroke={c.up ? '#00C076' : '#F6465D'}
                            strokeWidth="2"
                          />
                          <rect
                            x={c.x}
                            y={c.y}
                            width="12"
                            height={c.h}
                            rx="2"
                            fill={c.up ? '#00C076' : '#F6465D'}
                          />
                        </g>
                      ))}
                      <path
                        d="M20,150 C80,134 120,106 175,94 C225,82 265,60 336,30 L336,176 L20,176 Z"
                        fill="url(#okxArea3D)"
                      />
                      <path
                        d="M20,150 C80,134 120,106 175,94 C225,82 265,60 336,30"
                        fill="none"
                        stroke="url(#okxStroke3D)"
                        strokeWidth="2.25"
                        strokeLinecap="round"
                      />
                      <circle cx="336" cy="30" r="4" fill="#B8FF00" />
                      <circle cx="336" cy="30" r="9" fill="#B8FF00" fillOpacity="0.22" />
                    </svg>
                  </div>

                  {/* Layer 2: Floating Obsidian Coin Badges */}
                  {VAULT_ORBS.map((orb) => (
                    <div
                      key={orb.base}
                      className={`preserve-3d pointer-events-none absolute ${orb.posClass}`}
                      style={{ transform: `translateZ(${orb.z}px)` }}
                    >
                      <motion.div
                        animate={shouldReduceMotion ? undefined : { y: [0, orb.floatY, 0] }}
                        transition={
                          shouldReduceMotion
                            ? undefined
                            : {
                                duration: orb.duration,
                                delay: orb.delay,
                                repeat: Infinity,
                                ease: 'easeInOut',
                              }
                        }
                        className="relative flex items-center justify-center rounded-full border border-[#22252C] bg-[#121316] p-1"
                        style={{ boxShadow: orb.glow }}
                      >
                        <CoinIcon
                          base={orb.base}
                          size={orb.size}
                          className="relative ring-1 ring-white/15"
                        />
                      </motion.div>
                    </div>
                  ))}

                  {/* Layer 3: Floating Perp PnL Card */}
                  <div
                    className="preserve-3d pointer-events-none absolute inset-x-0 top-5 flex justify-center sm:top-6 sm:justify-start sm:pl-14"
                    style={{ transform: 'translateZ(36px)' }}
                  >
                    <div className="w-[215px] rounded-xl border border-[#22252C] bg-[#121316]/95 px-3 py-2">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-semibold text-white">BTC/USDT Perp</span>
                        <span className="tabular rounded border border-[#B8FF00]/35 bg-[#B8FF00]/10 px-1.5 py-0.5 font-semibold text-[#B8FF00]">
                          25x
                        </span>
                      </div>
                      <div className="tabular mt-1 flex items-baseline gap-1.5 text-xs font-bold text-[#00C076]">
                        <span>+$2,840.50</span>
                        <span className="text-[10px] font-semibold text-[#00C076]">(+18.4%)</span>
                      </div>
                    </div>
                  </div>

                  {/* Layer 4: Floating Spot Execution Card */}
                  <div
                    className="preserve-3d pointer-events-none absolute bottom-1 right-1 sm:bottom-2 sm:right-2"
                    style={{ transform: 'translateZ(44px)' }}
                  >
                    <div className="rounded-xl border border-[#22252C] bg-[#121316]/95 px-3 py-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#B8FF00]">
                        <CheckCircle2 className="h-3 w-3 text-[#B8FF00]" />
                        <span>Spot Order Filled</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-3 text-xs">
                        <span className="tabular font-bold text-white">0.45 ETH</span>
                        <span className="tabular text-[10px] text-[#8E929E]">0.10% fee</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Bar */}
                <div
                  className="preserve-3d relative z-10 mt-2.5 flex items-center justify-between border-t border-[#22252C] pt-2.5 text-[11px]"
                  style={{ transform: 'translateZ(18px)' }}
                >
                  <span className="text-[#8E929E]">Coinance Execution Engine</span>
                  <span className="font-semibold text-[#00C076]">Real-time WebSocket</span>
                </div>
              </div>
            </Glass3DTilt>
          </div>

          {/* Stat tiles (KPI Pills with AnimatedCounter) */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="apple-glass-card rounded-2xl p-3 transition-colors hover:border-brand/35">
              <div className="tabular text-sm font-bold text-white md:text-base">
                <AnimatedCounter value={COINS.length} suffix=" Pairs" />
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-muted">Markets</div>
            </div>
            <div className="apple-glass-card rounded-2xl p-3 transition-colors hover:border-brand/35">
              <div className="tabular text-sm font-bold text-white md:text-base">
                <AnimatedCounter value={125} suffix="x" />
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-muted">Max Leverage</div>
            </div>
            <div className="apple-glass-card rounded-2xl p-3 transition-colors hover:border-brand/35">
              <div className="tabular text-sm font-bold text-white md:text-base">
                <AnimatedCounter value={0.1} decimals={2} suffix="%" />
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-muted">Spot Fee</div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
