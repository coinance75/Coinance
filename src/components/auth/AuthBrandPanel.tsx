import { motion } from 'framer-motion';
import { Zap, ShieldCheck, Wallet, TrendingUp, TrendingDown } from 'lucide-react';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { CoinIcon } from '@/components/CoinIcon';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import { formatPct, formatPrice } from '@/utils/format';

const TRUST_HIGHLIGHTS = [
  {
    icon: Zap,
    title: 'Zero-Latency Spot & 125x Futures',
    subtitle: 'Institutional matching engine with live depth feeds',
  },
  {
    icon: ShieldCheck,
    title: 'Bank-Grade Multi-Sig & 2FA Custody',
    subtitle: 'Segregated wallets with hardware-ready protection',
  },
  {
    icon: Wallet,
    title: 'Instant INR/USDT On-Ramp & $50K Demo Start',
    subtitle: 'Start trading immediately with funded demo balances',
  },
] as const;

const PREVIEW_SYMBOLS = ['BTCUSDT', 'ETHUSDT'] as const;

export function AuthBrandPanel() {
  return (
    <div
      data-force-white="true"
      className="relative hidden md:flex md:w-[44%] shrink-0 flex-col justify-between overflow-hidden border-r border-white/10 bg-gradient-to-br from-[#0B0E14] via-[#121622] to-[#1D1221] p-7 text-white"
    >
      {/* Subtle architectural grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Animated ambient coral & emerald orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.12, 1], opacity: [0.32, 0.48, 0.32] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-brand/30 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.1, 1], opacity: [0.18, 0.3, 0.18] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="pointer-events-none absolute -bottom-20 -left-12 h-56 w-56 rounded-full bg-bull/20 blur-3xl"
      />

      {/* Top brand + headline */}
      <div className="relative z-10">
        <CoinanceLogo size={36} markClassName="shadow-glow" wordmarkClassName="text-xl" />

        <h2 className="font-display mt-6 text-2xl font-bold leading-snug tracking-tight text-white lg:text-[28px]">
          Trade Smarter on <span className="text-brand">Coinance</span>
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-white/65">
          Institutional-grade execution, deep liquidity, and unified multi-wallet custody built for active traders.
        </p>

        {/* 3 trust highlights */}
        <ul className="mt-6 space-y-3.5">
          {TRUST_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-brand">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">{item.title}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-white/60">{item.subtitle}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Bottom mini BTC/USDT & ETH/USDT stat card */}
      <div className="relative z-10 mt-6 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 backdrop-blur-md">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
            Live Market Pulse
          </span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-bull">
            <span className="h-1.5 w-1.5 rounded-full bg-bull animate-pulse" />
            24h Stream
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {PREVIEW_SYMBOLS.map((sym) => {
            const coin = COIN_BY_SYMBOL[sym];
            if (!coin) return null;
            const up = coin.changePct24h >= 0;
            return (
              <div
                key={sym}
                className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <CoinIcon base={coin.base} size={20} />
                    <span className="truncate text-xs font-semibold text-white">
                      {coin.base}
                      <span className="text-white/50">/USDT</span>
                    </span>
                  </div>
                </div>
                <div className="tabular mt-2 text-sm font-bold text-white">
                  ${formatPrice(coin.price)}
                </div>
                <div
                  className={`tabular mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold ${
                    up ? 'text-bull' : 'text-bear'
                  }`}
                >
                  {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {formatPct(coin.changePct24h)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
