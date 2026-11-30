import { ArrowDownToLine, Sparkles, ShieldCheck, CandlestickChart, TrendingUp, Users, CheckCircle2 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { Page } from '@/types';
import { COINS } from '@/data/coins';
import { CoinIcon } from '@/components/CoinIcon';
import Glass3DTilt from '@/components/ui/Glass3DTilt';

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
    glow: '0 8px 24px rgba(251,85,119,0.42)',
    floatY: -6,
    duration: 4.2,
    delay: 0,
  },
  {
    base: 'ETH',
    size: 28,
    posClass: 'right-4 top-3',
    z: 32,
    glow: '0 8px 22px rgba(98,126,234,0.42)',
    floatY: -5,
    duration: 4.8,
    delay: 0.4,
  },
  {
    base: 'SOL',
    size: 26,
    posClass: 'left-6 bottom-12',
    z: 30,
    glow: '0 8px 22px rgba(34,211,238,0.38)',
    floatY: -5,
    duration: 3.9,
    delay: 0.8,
  },
  {
    base: 'USDT',
    size: 26,
    posClass: 'right-10 bottom-14 hidden sm:flex',
    z: 36,
    glow: '0 8px 22px rgba(14,203,129,0.36)',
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
  const shouldReduceMotion = useReducedMotion();

  return (
    <section className="glass-panel-elevated glass-mesh-bg relative overflow-hidden rounded-3xl p-5 md:p-8">
      {/* Decorative backdrop layer kept behind .glass-mesh-bg content */}
      <div
        aria-hidden="true"
        className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden rounded-3xl"
      >
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent" />
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand/15 blur-3xl" />
        <div className="absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-cyan/15 blur-3xl" />
      </div>

      <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1.12fr_0.88fr]">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/35 bg-brand/10 px-3 py-1 text-xs font-semibold text-brand backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" /> Institutional Crypto Exchange
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05 }}
            className="font-display mt-3.5 text-3xl font-bold leading-[1.12] tracking-tight text-white md:text-5xl"
          >
            Trade with{' '}
            <span className="bg-gradient-to-r from-brand via-brand-400 to-cyan bg-clip-text text-transparent">
              Coinance.
            </span>
            <br />
            Buy &amp; sell crypto
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="mt-3.5 max-w-lg text-sm leading-relaxed text-muted md:text-base"
          >
            Fast, secure spot &amp; 125x perpetual futures across{' '}
            <span className="tabular font-semibold text-white">{COINS.length}</span> live markets with
            real-time Binance price streams and segregated wallet custody.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.15 }}
            className="mt-6 flex flex-wrap items-center gap-3"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isLoggedIn) {
                  onBuyCrypto();
                } else {
                  (onSignUpClick ?? (() => onAuthClick?.('signup')))();
                }
              }}
              className="glass-shimmer flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand to-brand-400 px-5 py-3 text-sm font-semibold text-onBrand shadow-glow-brand transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4" />
              {isLoggedIn ? 'Start Trading' : 'Sign up with Email'}
            </button>
            <button
              type="button"
              onClick={onDeposit}
              className="glass-panel glass-shimmer flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all hover:border-brand/50 active:scale-[0.98]"
            >
              <ArrowDownToLine className="h-4 w-4 text-brand" />
              Deposit
            </button>
          </motion.div>

          {/* Quick platform shortcuts */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-muted">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Explore</span>
            <div className="h-px w-5 bg-line" />
            <button
              type="button"
              onClick={() => onNavigate?.('trade')}
              className="glass-panel glass-shimmer inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium text-white transition-all hover:border-brand/50 hover:text-brand active:scale-[0.98]"
            >
              <CandlestickChart className="h-3.5 w-3.5 text-brand" /> Spot
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('futures')}
              className="glass-panel glass-shimmer inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium text-white transition-all hover:border-brand/50 hover:text-brand active:scale-[0.98]"
            >
              <TrendingUp className="h-3.5 w-3.5 text-bull" /> Futures 125x
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('futures')}
              className="glass-panel glass-shimmer hidden items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium text-white transition-all hover:border-brand/50 hover:text-brand active:scale-[0.98] sm:inline-flex"
            >
              <Users className="h-3.5 w-3.5 text-brand" /> Copy Trade
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-bull" /> Double-entry ledger
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-1 rounded-full bg-muted" />{' '}
              <span className="tabular">0.1%</span> spot fee
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-1 rounded-full bg-muted" />{' '}
              <span className="tabular">{COINS.length}</span> live pairs
            </span>
          </div>
        </div>

        {/* Right: Interactive 3D Perspective Crypto Vault / Trading Terminal Stack */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="flex flex-col gap-3"
        >
          <div className="perspective-1200">
            <Glass3DTilt
              maxTilt={8}
              scaleOnHover={1.015}
              glare
              className="rounded-2xl"
              innerClassName="rounded-2xl preserve-3d"
            >
              <div
                data-force-white="true"
                className="glass-card-dark preserve-3d relative rounded-2xl p-5 text-white shadow-glass-dark"
              >
                {/* Clipped ambient vault backdrop */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                >
                  <div
                    className="absolute inset-0 opacity-[0.07]"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
                      backgroundSize: '24px 24px',
                    }}
                  />
                  <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-brand/30 blur-3xl" />
                  <div className="absolute -bottom-14 -left-10 h-40 w-40 rounded-full bg-cyan/20 blur-3xl" />
                  <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan/15 shadow-glow-cyan" />
                  <div className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand/20" />
                </div>

                {/* Top Vault Status Header */}
                <div
                  className="preserve-3d relative z-10 flex items-center justify-between"
                  style={{ transform: 'translateZ(20px)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                      Matching Engine
                    </span>
                    <span className="rounded-full border border-brand/40 bg-brand/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">
                      3D Vault
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan/35 bg-cyan/10 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300 shadow-glow-cyan">
                    <span className="h-1.5 w-1.5 rounded-full bg-bull animate-pulse" />
                    Live Depth
                  </span>
                </div>

                {/* 3D Layered Stage: Chart Backdrop + Floating Coin Orbs + Floating Order/PnL Glass Cards */}
                <div className="preserve-3d relative z-10 mt-3 h-[205px] sm:h-[215px]">
                  {/* Layer 1: Crisp Sparkline / Candlestick Depth Backdrop */}
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ transform: 'translateZ(10px)' }}
                  >
                    <svg viewBox="0 0 360 190" className="h-full w-full opacity-90" aria-hidden="true">
                      <defs>
                        <linearGradient id="nxArea3D" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#FB5577" stopOpacity="0.34" />
                          <stop offset="55%" stopColor="#22D3EE" stopOpacity="0.12" />
                          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="nxStroke3D" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#FB5577" />
                          <stop offset="55%" stopColor="#F23860" />
                          <stop offset="100%" stopColor="#22D3EE" />
                        </linearGradient>
                      </defs>
                      {[36, 76, 116, 156].map((y) => (
                        <line
                          key={y}
                          x1="12"
                          y1={y}
                          x2="348"
                          y2={y}
                          stroke="rgba(255,255,255,0.10)"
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
                        <g key={idx} opacity={0.85}>
                          <line
                            x1={c.x + 6}
                            y1={c.y - 9}
                            x2={c.x + 6}
                            y2={c.y + c.h + 9}
                            stroke={c.up ? '#0ECB81' : '#FB5577'}
                            strokeWidth="2"
                          />
                          <rect
                            x={c.x}
                            y={c.y}
                            width="12"
                            height={c.h}
                            rx="3"
                            fill={c.up ? '#0ECB81' : '#FB5577'}
                          />
                        </g>
                      ))}
                      <path
                        d="M20,150 C80,134 120,106 175,94 C225,82 265,60 336,30 L336,176 L20,176 Z"
                        fill="url(#nxArea3D)"
                      />
                      <path
                        d="M20,150 C80,134 120,106 175,94 C225,82 265,60 336,30"
                        fill="none"
                        stroke="url(#nxStroke3D)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      <circle cx="336" cy="30" r="4.5" fill="#22D3EE" />
                      <circle cx="336" cy="30" r="10" fill="#22D3EE" fillOpacity="0.25" />
                    </svg>
                  </div>

                  {/* Layer 2: Floating 3D Metallic/Glass Coin Orbs */}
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
                        className="relative flex items-center justify-center rounded-full border border-white/25 bg-gradient-to-br from-white/25 via-white/10 to-black/35 p-1 backdrop-blur-md"
                        style={{ boxShadow: orb.glow }}
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-white/35 via-transparent to-transparent"
                        />
                        <CoinIcon
                          base={orb.base}
                          size={orb.size}
                          className="relative ring-1 ring-white/25"
                        />
                      </motion.div>
                    </div>
                  ))}

                  {/* Layer 3: Floating Perp PnL Glass Card */}
                  <div
                    className="preserve-3d pointer-events-none absolute inset-x-0 top-5 flex justify-center sm:top-6 sm:justify-start sm:pl-14"
                    style={{ transform: 'translateZ(36px)' }}
                  >
                    <div className="w-[215px] rounded-xl border border-white/15 bg-[#0C1018]/85 px-3 py-2 backdrop-blur-xl shadow-glow-cyan">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-semibold text-white/85">BTC/USDT Perp</span>
                        <span className="tabular rounded-md border border-brand/35 bg-brand/15 px-1.5 py-0.5 font-semibold text-brand">
                          25x
                        </span>
                      </div>
                      <div className="tabular mt-1 flex items-baseline gap-1.5 text-xs font-bold text-bull">
                        <span>+$2,840.50</span>
                        <span className="text-[10px] font-semibold text-bull/90">(+18.4%)</span>
                      </div>
                    </div>
                  </div>

                  {/* Layer 4: Floating Spot Execution Glass Card */}
                  <div
                    className="preserve-3d pointer-events-none absolute bottom-1 right-1 sm:bottom-2 sm:right-2"
                    style={{ transform: 'translateZ(44px)' }}
                  >
                    <div className="rounded-xl border border-cyan/30 bg-[#0C1018]/85 px-3 py-2 backdrop-blur-xl shadow-glass-dark">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-cyan-300">
                        <CheckCircle2 className="h-3 w-3 text-cyan-300" />
                        <span>Spot Order Filled</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-3 text-xs">
                        <span className="tabular font-bold text-white">0.45 ETH</span>
                        <span className="tabular text-[10px] text-white/60">0.10% fee</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Bar */}
                <div
                  className="preserve-3d relative z-10 mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]"
                  style={{ transform: 'translateZ(18px)' }}
                >
                  <span className="text-white/65">Coinance Execution Engine</span>
                  <span className="font-semibold text-bull">Real-time WebSocket</span>
                </div>
              </div>
            </Glass3DTilt>
          </div>

          {/* Stat tiles */}
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Markets', value: `${COINS.length} Pairs` },
              { label: 'Max Leverage', value: '125x' },
              { label: 'Spot Fee', value: '0.10%' },
            ].map((s) => (
              <div
                key={s.label}
                className="glass-panel glass-shimmer rounded-2xl p-3 transition-all hover:border-brand/40"
              >
                <div className="tabular text-sm font-bold text-white md:text-base">{s.value}</div>
                <div className="mt-0.5 text-[11px] font-medium text-muted">{s.label}</div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
