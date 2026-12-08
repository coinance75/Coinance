import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  CandlestickChart,
  ChevronDown,
  Globe2,
  KeyRound,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { Coin, Page } from '@/types';
import { COIN_BY_SYMBOL, COINS } from '@/data/coins';
import { AnimatedCounter } from '@/motion/MotionPrimitives';
import {
  EASE_APPLE,
  fadeSlideUp,
  PRESS_TAP,
  SPRING_APPLE,
  SPRING_SNAPPY,
  staggerContainer,
  staggerItem,
  VIEWPORT_REVEAL,
} from '@/motion/tokens';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

export interface LandingStorySectionProps {
  onNavigate: (p: Page) => void;
  onSelectCoin: (coin: Coin) => void;
  onAuthClick?: (mode?: 'login' | 'signup') => void;
}

interface StoryStep {
  id: string;
  eyebrow: string;
  pillLabel: string;
  title: string;
  description: string;
  highlights: string[];
  metricLabel: string;
  metricValue: string;
  badgeText: string;
  symbol: string;
  ctaLabel: string;
  targetPage: Page;
}

const STORY_STEPS: StoryStep[] = [
  {
    id: 'multi-asset',
    eyebrow: '01 · Spot & Multi-Asset Execution',
    pillLabel: '01 · Spot & FX',
    title: 'Crypto, Forex & Metals on one unified rail',
    description:
      'Execute sub-second Spot orders alongside 24/5 Forex majors and commodities like Gold & WTI with deterministic tick rounding and real-time depth.',
    highlights: [
      'Direct Spot & Limit/OCO routing with 0.02% VIP maker fee',
      'Instant EUR/USD & XAU/USD pip calculator bridge',
      'Live WebSocket order book & sequence-verified ticks',
    ],
    metricLabel: 'Execution Latency',
    metricValue: '< 12 ms',
    badgeText: 'Spot + Forex 24/5',
    symbol: 'EURUSD',
    ctaLabel: 'Trade EUR/USD',
    targetPage: 'trade',
  },
  {
    id: 'perps-copy',
    eyebrow: '02 · 125x Perpetuals & Copy Engine',
    pillLabel: '02 · 125x Perps',
    title: 'Precision margin with risk-capped Copy Trading',
    description:
      'Switch seamlessly between Cross and Isolated margin up to 125x leverage, monitor real-time funding & mark price, or mirror ranked master traders.',
    highlights: [
      'Cross & Isolated leverage slider up to 125x',
      'Real-time liquidation buffer & mark-price telemetry',
      'Per-trader stop-loss caps on automated copy allocations',
    ],
    metricLabel: 'Max Margin Power',
    metricValue: '125x',
    badgeText: 'BTC/USDT Perp',
    symbol: 'BTCUSDT',
    ctaLabel: 'Open Futures',
    targetPage: 'futures',
  },
  {
    id: 'custody-p2p',
    eyebrow: '03 · Segregated Ledger & P2P Escrow',
    pillLabel: '03 · Custody & P2P',
    title: 'Double-entry custody meets 0%-fee INR P2P',
    description:
      'Isolate balances across Funding, Spot, and Futures wallets with instant internal transfers and arbitration-backed INR UPI & IMPS P2P desks.',
    highlights: [
      'Segregated double-entry ledger across 3 wallet tiers',
      '0% fee P2P escrow with verified merchant timers',
      'Instant portfolio allocation & PnL analytics curve',
    ],
    metricLabel: 'Escrow Fee',
    metricValue: '0.00%',
    badgeText: 'Segregated Vault',
    symbol: 'ETHUSDT',
    ctaLabel: 'Manage Wallets',
    targetPage: 'assets',
  },
];

const SECURITY_VAULT_ITEMS = [
  {
    title: 'Multi-Sig Cold Storage',
    description:
      'Threshold MPC quorum signing keeps the vast majority of client reserves offline in geographically distributed hardware vaults.',
    tag: 'Quorum MPC',
    icon: Lock,
  },
  {
    title: 'RFC 6238 TOTP 2FA',
    description:
      'Standards-compliant 30-second rotating verification codes guard account sign-ins, API key creation, and outbound withdrawals.',
    tag: 'Zero-Trust Auth',
    icon: KeyRound,
  },
  {
    title: 'Anti-Phishing Shield',
    description:
      'Every official Coinance email and security notice carries your personal cryptographic anti-phishing phrase.',
    tag: 'Verified Comms',
    icon: ShieldAlert,
  },
  {
    title: 'Withdrawal Whitelist',
    description:
      'Restrict transfers strictly to pre-approved wallet addresses with mandatory 24-hour cooldowns on newly added destinations.',
    tag: 'Address Lock',
    icon: ShieldCheck,
  },
] as const;

const KPI_STATS = [
  {
    label: '24h Deep Liquidity',
    value: 2.4,
    decimals: 1,
    prefix: '$',
    suffix: 'B+',
  },
  {
    label: 'Stream Uptime',
    value: 99.98,
    decimals: 2,
    prefix: '',
    suffix: '%',
  },
  {
    label: 'VIP Maker Fee',
    value: 0.02,
    decimals: 2,
    prefix: '',
    suffix: '%',
  },
  {
    label: 'Live Pairs',
    value: 52,
    decimals: 0,
    prefix: '',
    suffix: '+',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'How does Coinance segregate Funding, Spot, and Futures balances?',
    a: 'Every user account operates on an internal double-entry ledger with three isolated sub-wallets: Funding (for fiat on-ramps and P2P escrow), Spot (for spot & forex execution), and Futures (for cross or isolated margin collateral). Internal transfers between tiers settle instantaneously with zero fee.',
  },
  {
    q: 'Can I trade Forex majors and Commodities alongside Crypto?',
    a: 'Yes. Coinance unifies Crypto Spot, Perpetual Futures, Forex pairs like EUR/USD and GBP/USD, and Commodities such as Gold (XAU/USD) and WTI Crude inside one terminal. Our Forex Tools panel lets you compute pip value, margin requirements, and risk-to-reward before prefilling your order ticket.',
  },
  {
    q: 'How is zero-fee INR P2P Escrow protected?',
    a: 'When a P2P order opens, the seller’s USDT is locked inside Coinance’s escrow smart ledger until the buyer completes UPI or IMPS payment and confirms transfer. Built-in countdown timers and dedicated arbitration protect both parties against non-release or disputes.',
  },
  {
    q: 'What security protections guard withdrawals and API keys?',
    a: 'Accounts support RFC 6238 TOTP Two-Factor Authentication, personalized anti-phishing verification codes, withdrawal address whitelisting, and scoped read/trade-only API keys so funds remain locked even if an external trading bot key is exposed.',
  },
  {
    q: 'Does Coinance work seamlessly across desktop web and mobile?',
    a: 'Yes. Coinance is engineered as a 60fps responsive web terminal and native Capacitor Android & iOS build, sharing real-time WebSocket market streams, synchronized watchlists, and drag-friendly touch controls across every screen size.',
  },
] as const;

export function LandingStorySection({
  onNavigate,
  onSelectCoin,
  onAuthClick,
}: LandingStorySectionProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [activeStep, setActiveStep] = useState(0);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const railRef = useRef<HTMLDivElement>(null);
  const faqBaseId = useId();

  useEffect(() => {
    const root = railRef.current;
    if (!root || prefersReducedMotion || typeof window === 'undefined') {
      return;
    }

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      mm.add('(min-width: 1024px)', () => {
        const stepEls = gsap.utils.toArray<HTMLElement>('[data-story-step]');

        stepEls.forEach((el, idx) => {
          ScrollTrigger.create({
            trigger: el,
            start: 'top 58%',
            end: 'bottom 42%',
            onEnter: () => setActiveStep(idx),
            onEnterBack: () => setActiveStep(idx),
          });

          gsap.fromTo(
            el,
            { opacity: 0.72, y: 18 },
            {
              opacity: 1,
              y: 0,
              duration: 0.52,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 86%',
                once: true,
              },
            },
          );
        });
      });

      return () => {
        mm.revert();
      };
    }, root);

    return () => {
      ctx.revert();
    };
  }, [prefersReducedMotion]);

  const currentStep = STORY_STEPS[activeStep] ?? STORY_STEPS[0];

  const handleStepAction = (step: StoryStep) => {
    if (step.symbol === 'EURUSD' || step.symbol === 'BTCUSDT') {
      const targetCoin =
        COIN_BY_SYMBOL[step.symbol] ??
        COINS.find((c) => c.symbol === step.symbol);
      if (targetCoin) {
        onSelectCoin(targetCoin);
        return;
      }
    }
    onNavigate(step.targetPage);
  };

  return (
    <div className="space-y-6 md:space-y-8">
      {/* (a) 3-Step Scroll-Driven Feature Storytelling Rail */}
      <section
        ref={railRef}
        aria-labelledby="story-rail-heading"
        className="apple-glass-card relative rounded-3xl p-5 md:p-8"
      >
        <div className="flex flex-col gap-4 border-b border-line pb-5 dark:border-[#22252C] lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-elevate px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316]">
              <Layers className="h-3.5 w-3.5 text-white dark:text-[#B8FF00]" />
              Engineered for Precision
            </span>
            <h2
              id="story-rail-heading"
              className="font-display mt-3 text-2xl font-bold tracking-[-0.02em] text-white sm:text-3xl md:text-4xl"
            >
              One architecture from entry to execution
            </h2>
          </div>

          {/* Clickable Step Pills with shared layoutId */}
          <div
            role="tablist"
            aria-label="Platform storytelling steps"
            className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-bg-elevate p-1 dark:border-[#22252C] dark:bg-[#121316]"
          >
            {STORY_STEPS.map((step, idx) => {
              const isSelected = activeStep === idx;
              return (
                <motion.button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  whileTap={prefersReducedMotion ? undefined : PRESS_TAP}
                  onClick={() => setActiveStep(idx)}
                  className={`relative min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors md:min-h-[36px] ${
                    isSelected
                      ? 'text-onBrand dark:text-white'
                      : 'text-muted hover:text-white'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="story-step-pill"
                      transition={prefersReducedMotion ? { duration: 0.01 } : SPRING_APPLE}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-brand shadow-sm dark:bg-[#1E2128] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    />
                  )}
                  <span className="relative z-10">{step.pillLabel}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
          {/* Left: 3 Scroll-Linked Story Cards */}
          <div className="space-y-4">
            {STORY_STEPS.map((step, idx) => {
              const isActive = activeStep === idx;
              return (
                <div
                  key={step.id}
                  data-story-step={step.id}
                  onClick={() => setActiveStep(idx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveStep(idx);
                    }
                  }}
                  aria-pressed={isActive}
                  className={`cursor-pointer rounded-2xl border p-5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                    isActive
                      ? 'border-brand/50 bg-bg-elevate shadow-[0_10px_28px_-12px_rgba(0,0,0,0.28)] dark:border-[#B8FF00]/45 dark:bg-[#17191E]'
                      : 'border-line bg-bg-card/80 opacity-85 hover:opacity-100 dark:border-[#22252C] dark:bg-[#121316]/85'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-wider ${
                        isActive ? 'text-white dark:text-[#B8FF00]' : 'text-muted'
                      }`}
                    >
                      {step.eyebrow}
                    </span>
                    <span className="tabular rounded-full border border-line bg-bg-card px-2.5 py-0.5 text-[10px] font-semibold text-white dark:border-[#22252C] dark:bg-[#121316]">
                      {step.metricValue}
                    </span>
                  </div>

                  <h3 className="font-display mt-2 text-lg font-bold tracking-tight text-white md:text-xl">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted md:text-sm">
                    {step.description}
                  </p>

                  <ul className="mt-3 space-y-1.5">
                    {step.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-center gap-2 text-xs text-white/90"
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            isActive ? 'bg-bull dark:bg-[#B8FF00]' : 'bg-muted'
                          }`}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          {/* Right: Sticky Live Stage Preview */}
          <div className="lg:sticky lg:top-20">
            <div
              data-force-white="true"
              className="relative overflow-hidden rounded-3xl border border-[#22252C] bg-[#0A0B0D] p-5 text-white shadow-glass-lg md:p-6"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-[#B8FF00]/10 blur-3xl"
              />

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentStep.id}
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.01 }
                      : { duration: 0.24, ease: EASE_APPLE }
                  }
                  className="relative z-10 space-y-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22252C] bg-[#121316] px-3 py-1 text-[11px] font-semibold text-[#B8FF00]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#00C076]" />
                      {currentStep.badgeText}
                    </span>
                    <span className="tabular text-xs font-medium text-[#8E929E]">
                      {currentStep.metricLabel}:{' '}
                      <strong className="text-white">{currentStep.metricValue}</strong>
                    </span>
                  </div>

                  {/* Step-specific clean visual canvas */}
                  {activeStep === 0 && (
                    <div className="space-y-3 rounded-2xl border border-[#22252C] bg-[#121316] p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Globe2 className="h-4 w-4 text-[#B8FF00]" />
                          <span className="text-xs font-bold text-white">EUR / USD · Spot &amp; FX</span>
                        </div>
                        <span className="tabular text-xs font-bold text-[#00C076]">1.0842 (+0.18%)</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Spread</div>
                          <div className="tabular mt-0.5 font-bold text-white">0.6 pips</div>
                        </div>
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Lot Unit</div>
                          <div className="tabular mt-0.5 font-bold text-white">0.10 Std</div>
                        </div>
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Routing</div>
                          <div className="tabular mt-0.5 font-bold text-[#B8FF00]">Direct</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#22252C] bg-[#0A0B0D] px-3 py-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-[#8E929E]">
                          <CandlestickChart className="h-3.5 w-3.5 text-[#00C076]" />
                          Spot + Metals + FX Order Ticket
                        </span>
                        <span className="font-semibold text-white">Ready</span>
                      </div>
                    </div>
                  )}

                  {activeStep === 1 && (
                    <div className="space-y-3 rounded-2xl border border-[#22252C] bg-[#121316] p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="h-4 w-4 text-[#00C076]" />
                          <span className="text-xs font-bold text-white">BTCUSDT Perpetual</span>
                        </div>
                        <span className="tabular rounded border border-[#B8FF00]/35 bg-[#B8FF00]/10 px-2 py-0.5 text-[10px] font-bold text-[#B8FF00]">
                          Isolated 50x
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Unrealized PnL</div>
                          <div className="tabular mt-0.5 text-sm font-bold text-[#00C076]">
                            +$4,182.40
                          </div>
                        </div>
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">8h Funding</div>
                          <div className="tabular mt-0.5 text-sm font-bold text-white">+0.0100%</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#22252C] bg-[#0A0B0D] px-3 py-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-[#8E929E]">
                          <Users className="h-3.5 w-3.5 text-[#B8FF00]" />
                          Copy Guardrail Stop-Loss
                        </span>
                        <span className="font-semibold text-[#00C076]">Active</span>
                      </div>
                    </div>
                  )}

                  {activeStep === 2 && (
                    <div className="space-y-3 rounded-2xl border border-[#22252C] bg-[#121316] p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Wallet className="h-4 w-4 text-[#B8FF00]" />
                          <span className="text-xs font-bold text-white">Segregated 3-Tier Ledger</span>
                        </div>
                        <span className="text-[10px] font-semibold text-[#00C076]">
                          Double-Entry Verified
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Funding</div>
                          <div className="tabular mt-0.5 font-bold text-white">0% P2P</div>
                        </div>
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Spot</div>
                          <div className="tabular mt-0.5 font-bold text-white">Instant</div>
                        </div>
                        <div className="rounded-xl border border-[#22252C] bg-[#17191E] p-2.5">
                          <div className="text-[#8E929E]">Futures</div>
                          <div className="tabular mt-0.5 font-bold text-[#B8FF00]">Collateral</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#22252C] bg-[#0A0B0D] px-3 py-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-[#8E929E]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#00C076]" />
                          INR UPI Escrow &amp; Arbitration
                        </span>
                        <span className="font-semibold text-white">Protected</span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : PRESS_TAP}
                      onClick={() => handleStepAction(currentStep)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#0A0B0D] transition-opacity hover:opacity-90"
                    >
                      {currentStep.ctaLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </motion.button>
                    {onAuthClick && (
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : PRESS_TAP}
                        onClick={() => onAuthClick('signup')}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#22252C] bg-[#121316] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E2026]"
                      >
                        Create Free Account
                      </motion.button>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>

      {/* (b) Institutional Security Vault Grid */}
      <motion.section
        aria-labelledby="security-vault-heading"
        initial={prefersReducedMotion ? false : 'hidden'}
        whileInView="visible"
        viewport={VIEWPORT_REVEAL}
        variants={staggerContainer}
        className="space-y-4"
      >
        <motion.div
          variants={fadeSlideUp}
          className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-elevate px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316]">
              <ShieldCheck className="h-3.5 w-3.5 text-bull" />
              Institutional Security Vault
            </span>
            <h2
              id="security-vault-heading"
              className="font-display mt-2.5 text-2xl font-bold tracking-[-0.02em] text-white md:text-3xl"
            >
              Defense-in-depth custody &amp; account protection
            </h2>
          </div>
          {onAuthClick && (
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : PRESS_TAP}
              onClick={() => onAuthClick('signup')}
              className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-full border border-line bg-bg-card px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:self-auto"
            >
              Secure Your Account
              <ArrowRight className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </motion.div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SECURITY_VAULT_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.title}
                variants={staggerItem}
                className="apple-glass-card flex flex-col justify-between rounded-3xl p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-line bg-bg-elevate px-2.5 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#17191E]">
                      {item.tag}
                    </span>
                  </div>
                  <h3 className="font-display mt-4 text-base font-bold tracking-tight text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">{item.description}</p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* (c) Animated KPI Stats Band */}
      <motion.section
        aria-label="Platform key performance metrics"
        initial={prefersReducedMotion ? false : 'hidden'}
        whileInView="visible"
        viewport={VIEWPORT_REVEAL}
        variants={fadeSlideUp}
        className="apple-glass-card rounded-3xl p-5 md:p-7"
      >
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
          {KPI_STATS.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-line/70 bg-bg-elevate/70 px-4 py-3.5 dark:border-[#22252C] dark:bg-[#121316]/85"
            >
              <div className="font-display text-2xl font-bold tracking-[-0.02em] text-white sm:text-3xl">
                <AnimatedCounter
                  value={stat.value}
                  decimals={stat.decimals}
                  prefix={stat.prefix}
                  suffix={stat.suffix}
                />
              </div>
              <div className="mt-1 text-xs font-medium text-muted">{stat.label}</div>
            </div>
          ))}
        </div>
      </motion.section>

      {/* (d) Accessible Expandable FAQ Accordion */}
      <motion.section
        aria-labelledby="faq-heading"
        initial={prefersReducedMotion ? false : 'hidden'}
        whileInView="visible"
        viewport={VIEWPORT_REVEAL}
        variants={fadeSlideUp}
        className="apple-glass-card rounded-3xl p-5 md:p-8"
      >
        <div className="mb-5 flex flex-col gap-1.5 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Answers &amp; Transparency
            </span>
            <h2
              id="faq-heading"
              className="font-display mt-1 text-2xl font-bold tracking-[-0.02em] text-white md:text-3xl"
            >
              Frequently asked questions
            </h2>
          </div>
          <p className="text-xs text-muted">
            Everything about custody, fees, Forex tools, and 2FA protection.
          </p>
        </div>

        <div className="divide-y divide-line dark:divide-[#22252C]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            const buttonId = `${faqBaseId}-btn-${idx}`;
            const panelId = `${faqBaseId}-panel-${idx}`;

            return (
              <div key={item.q} className="py-1">
                <motion.button
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.995 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setOpenFaqIndex((prev) => (prev === idx ? null : idx))}
                  className="flex min-h-[48px] w-full items-center justify-between gap-4 py-3 text-left text-sm font-semibold text-white transition-colors hover:text-white/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 md:text-base"
                >
                  <span>{item.q}</span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.01 }
                        : { duration: 0.22, ease: EASE_APPLE }
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-bg-elevate text-muted dark:border-[#22252C] dark:bg-[#17191E]"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </motion.span>
                </motion.button>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  aria-hidden={!isOpen}
                  className={`grid transition-[grid-template-rows] duration-300 ease-apple ${
                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={
                        isOpen
                          ? { opacity: 1, y: 0 }
                          : { opacity: 0, y: -4 }
                      }
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.01 }
                          : { duration: 0.22, ease: EASE_APPLE }
                      }
                      className="pb-4 pr-10 text-xs leading-relaxed text-muted md:text-sm"
                    >
                      {item.a}
                    </motion.div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </motion.section>
    </div>
  );
}

export default LandingStorySection;
