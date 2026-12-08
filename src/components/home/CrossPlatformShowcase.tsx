import { memo } from 'react';
import { Capacitor } from '@capacitor/core';
import { motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, Smartphone, Download, Shield } from 'lucide-react';
import type { Page, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { formatPct, formatPrice } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import { useSymbolPrice } from '@/hooks/useMarketStore';
import {
  fadeSlideUp,
  PRESS_TAP,
  SPRING_SNAPPY,
  staggerContainer,
  staggerItem,
  VIEWPORT_REVEAL,
} from '@/motion/tokens';

interface CrossPlatformShowcaseProps {
  prices?: Record<string, TickerPrice>;
  onNavigate: (p: Page) => void;
  onOpenDownload?: () => void;
}

const PREVIEW_SYMS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

const PreviewTickerRow = memo(function PreviewTickerRow({
  sym,
  fallbackTicker,
}: {
  sym: string;
  fallbackTicker?: TickerPrice;
}) {
  const coin = COIN_BY_SYMBOL[sym];
  const liveTp = useSymbolPrice(sym);
  if (!coin) return null;
  const tp = liveTp ?? fallbackTicker;
  const price = tp?.price ?? coin.price;
  const pct = tp?.changePct24h ?? coin.changePct24h;
  const up = pct >= 0;

  return (
    <div className="flex items-center justify-between rounded-xl border border-line bg-bg-card px-2.5 py-2 dark:border-[#22252C] dark:bg-[#17191E]">
      <div className="flex items-center gap-2">
        <CoinIcon base={coin.base} size={22} />
        <span className="text-xs font-semibold text-white">{coin.base}/USDT</span>
      </div>
      <div className="text-right">
        <div className="tabular text-xs font-semibold text-white">${formatPrice(price)}</div>
        <div className={`tabular text-[10px] font-semibold ${up ? 'text-bull' : 'text-bear'}`}>
          {formatPct(pct)}
        </div>
      </div>
    </div>
  );
});

export function CrossPlatformShowcase({
  prices,
  onNavigate,
  onOpenDownload,
}: CrossPlatformShowcaseProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  // Hide download marketing inside the native Android/iOS Capacitor app itself.
  if (Capacitor.isNativePlatform()) return null;

  return (
    <motion.section
      initial={shouldReduceMotion ? false : 'hidden'}
      whileInView="visible"
      viewport={VIEWPORT_REVEAL}
      variants={fadeSlideUp}
      className="apple-glass-card relative overflow-hidden rounded-3xl p-5 md:p-8"
    >
      <div className="relative z-10 grid items-center gap-6 md:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-elevate px-3 py-1 text-xs font-semibold text-white dark:border-[#22252C] dark:bg-[#121316] dark:text-[#B8FF00]">
            <Smartphone className="h-3.5 w-3.5" /> Multi-Platform Exchange
          </span>
          <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
            Trade Cryptos, Anytime, Anywhere
          </h2>
          <p className="mt-2 text-sm text-muted">
            Consistent spot, perpetual futures, and multi-wallet control synced seamlessly across web, Android, and iOS.
          </p>

          <motion.ul
            variants={staggerContainer}
            initial={shouldReduceMotion ? false : 'hidden'}
            whileInView="visible"
            viewport={VIEWPORT_REVEAL}
            className="mt-4 space-y-2.5 text-sm"
          >
            {[
              'All your Funding, Spot & Futures assets in one unified wallet',
              'Up to 125x perpetual futures & one-tap Copy Trading',
              'Safe-area optimized native Android & iOS mobile experience',
            ].map((line) => (
              <motion.li
                key={line}
                variants={staggerItem}
                className="flex items-start gap-2 text-white"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-bull" />
                <span>{line}</span>
              </motion.li>
            ))}
          </motion.ul>

          <div className="mt-5 flex flex-wrap gap-2.5">
            {onOpenDownload && (
              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                transition={SPRING_SNAPPY}
                onClick={onOpenDownload}
                className="flex min-h-[44px] items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-semibold text-onBrand transition-opacity hover:opacity-90 sm:min-h-0"
              >
                <Download className="h-4 w-4" /> Download App (APK / Stores)
              </motion.button>
            )}
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              transition={SPRING_SNAPPY}
              onClick={() => onNavigate('trade')}
              className="flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-bg-elevate px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:min-h-0"
            >
              <Smartphone className="h-4 w-4 text-white dark:text-[#B8FF00]" /> Launch Web Terminal
            </motion.button>
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              transition={SPRING_SNAPPY}
              onClick={() => onNavigate('assets')}
              className="flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-bg-elevate px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] sm:min-h-0"
            >
              <Shield className="h-4 w-4 text-white dark:text-[#B8FF00]" /> Manage Wallets
            </motion.button>
          </div>

          {onOpenDownload && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {[
                { label: 'Android APK', badge: 'Direct' },
                { label: 'Google Play', badge: 'Android' },
                { label: 'App Store', badge: 'iOS' },
              ].map((store) => (
                <motion.button
                  key={store.label}
                  type="button"
                  whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                  transition={SPRING_SNAPPY}
                  onClick={onOpenDownload}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-bg-elevate px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]"
                >
                  <span>{store.label}</span>
                  <span className="rounded bg-bg-hover px-1.5 py-0.5 text-[10px] text-muted dark:bg-[#1E2026]">
                    {store.badge}
                  </span>
                </motion.button>
              ))}
            </div>
          )}
        </div>

        {/* Crisp obsidian mobile preview frame */}
        <div className="perspective-1200 relative flex justify-center md:justify-end">
          <Glass3DTilt
            maxTilt={6}
            scaleOnHover={1.015}
            glare={false}
            className="w-full max-w-[290px] rounded-[28px]"
            innerClassName="rounded-[28px] preserve-3d"
          >
            <div className="preserve-3d relative w-full rounded-[28px] border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
              <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-line dark:bg-[#22252C]" />
              <div className="flex items-center justify-between">
                <CoinanceLogo
                  size="sm"
                  wordmarkSuffix="Mobile"
                  wordmarkClassName="text-xs"
                />
                <span className="rounded-full border border-bull/30 bg-bull/10 px-2 py-0.5 text-[10px] font-semibold text-bull">
                  Live
                </span>
              </div>

              <div
                className="mt-3 rounded-xl border border-line bg-bg-card p-3 dark:border-[#22252C] dark:bg-[#17191E]"
                style={{ transform: 'translateZ(14px)' }}
              >
                <div className="text-[10px] text-muted">Portfolio Snapshot</div>
                <div className="tabular mt-0.5 text-lg font-bold text-white">$70,000.00</div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <span className="rounded-lg bg-bull/15 py-1 text-center text-[10px] font-semibold text-bull">
                    Deposit
                  </span>
                  <span className="rounded-lg border border-line bg-bg-elevate py-1 text-center text-[10px] font-semibold text-white dark:border-[#22252C] dark:bg-[#121316]">
                    Transfer
                  </span>
                </div>
              </div>

              <div className="preserve-3d mt-3 space-y-1.5" style={{ transform: 'translateZ(10px)' }}>
                {PREVIEW_SYMS.map((sym) => (
                  <PreviewTickerRow key={sym} sym={sym} fallbackTicker={prices?.[sym]} />
                ))}
              </div>
            </div>
          </Glass3DTilt>
        </div>
      </div>
    </motion.section>
  );
}
