import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Headphones, Percent, Users, ShieldCheck, Check, Mail } from 'lucide-react';
import type { Page } from '@/types';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import {
  fadeSlideUp,
  PRESS_TAP,
  SPRING_SNAPPY,
  staggerContainer,
  staggerItem,
  VIEWPORT_REVEAL,
} from '@/motion/tokens';

interface PortalFooterAndTrustProps {
  isLoggedIn: boolean;
  onNavigate: (p: Page) => void;
  onOpenFees: () => void;
  onOpenDownload?: () => void;
  onAuthClick: (mode?: 'login' | 'signup') => void;
  onProfileClick: () => void;
  onAdminLoginClick?: () => void;
}

export function PortalFooterAndTrust({
  isLoggedIn,
  onNavigate,
  onOpenFees,
  onOpenDownload,
  onAuthClick,
  onProfileClick,
  onAdminLoginClick,
}: PortalFooterAndTrustProps) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const shouldReduceMotion = Boolean(useReducedMotion());

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) return;
    setSubscribed(true);
    setEmail('');
    setTimeout(() => setSubscribed(false), 3500);
  };

  return (
    <div className="space-y-6">
      {/* Get in touch / Trust 2x2 Grid */}
      <motion.section
        initial={shouldReduceMotion ? false : 'hidden'}
        whileInView="visible"
        viewport={VIEWPORT_REVEAL}
        variants={staggerContainer}
      >
        <motion.h2
          variants={fadeSlideUp}
          className="font-display mb-4 text-center text-xl font-bold tracking-tight text-white md:text-2xl"
        >
          Get in touch. Stay in touch.
        </motion.h2>
        <div className="grid gap-3 md:grid-cols-2">
          <motion.button
            type="button"
            variants={staggerItem}
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            transition={SPRING_SNAPPY}
            onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick())}
            className="apple-glass-card flex min-h-[44px] items-start gap-3.5 rounded-3xl p-4 text-left transition-colors hover:border-brand/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">24 / 7 Support &amp; Account</div>
              <div className="mt-0.5 text-xs text-muted">
                Manage your account security, 2FA, and verification status anytime.
              </div>
            </div>
          </motion.button>

          <motion.button
            type="button"
            variants={staggerItem}
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            transition={SPRING_SNAPPY}
            onClick={onOpenFees}
            className="apple-glass-card flex min-h-[44px] items-start gap-3.5 rounded-3xl p-4 text-left transition-colors hover:border-brand/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
              <Percent className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Transparent Fee Structure</div>
              <div className="mt-0.5 text-xs text-muted">
                View real-time Spot, Perpetual Futures, and Withdrawal fee tiers.
              </div>
            </div>
          </motion.button>

          <motion.button
            type="button"
            variants={staggerItem}
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            transition={SPRING_SNAPPY}
            onClick={() => onNavigate('futures')}
            className="apple-glass-card flex min-h-[44px] items-start gap-3.5 rounded-3xl p-4 text-left transition-colors hover:border-brand/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bull/25 bg-bull/10 text-bull">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Copy Trading Community</div>
              <div className="mt-0.5 text-xs text-muted">
                Explore ranked master traders and allocate futures margin with stop-loss caps.
              </div>
            </div>
          </motion.button>

          <motion.button
            type="button"
            variants={staggerItem}
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            transition={SPRING_SNAPPY}
            onClick={() => onNavigate('assets')}
            className="apple-glass-card flex min-h-[44px] items-start gap-3.5 rounded-3xl p-4 text-left transition-colors hover:border-brand/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Multi-Wallet Ledger Security</div>
              <div className="mt-0.5 text-xs text-muted">
                Segregated Funding, Spot, and Futures wallets backed by double-entry accounting.
              </div>
            </div>
          </motion.button>
        </div>
      </motion.section>

      {/* Portal Multi-Column Footer */}
      <motion.footer
        initial={shouldReduceMotion ? false : 'hidden'}
        whileInView="visible"
        viewport={VIEWPORT_REVEAL}
        variants={fadeSlideUp}
        className="apple-glass-card relative overflow-hidden rounded-3xl p-5 md:p-6"
      >
        <div className="grid gap-6 md:grid-cols-3">
          <div>
            <CoinanceLogo size="md" />
            <p className="mt-2.5 text-xs leading-relaxed text-muted">
              Coinance is a multi-market crypto exchange combining live Binance market streams, spot &amp;
              125x perpetual futures trading, copy trading, and double-entry wallet custody.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="mb-2 font-semibold text-white">Exchange</div>
              <ul className="space-y-1.5 text-muted">
                <li>
                  <button onClick={() => onNavigate('markets')} className="hover:text-white">
                    Markets
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('trade')} className="hover:text-white">
                    Spot Trading
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('futures')} className="hover:text-white">
                    Perpetual Futures
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('assets')} className="hover:text-white">
                    Assets &amp; Wallets
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <div className="mb-2 font-semibold text-white">Resources</div>
              <ul className="space-y-1.5 text-muted">
                <li>
                  <button onClick={onOpenFees} className="hover:text-white">
                    Fee Schedule
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick())}
                    className="hover:text-white"
                  >
                    KYC &amp; 2FA Security
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('futures')} className="hover:text-white">
                    Copy Trading
                  </button>
                </li>
                {onOpenDownload && (
                  <>
                    <li>
                      <button type="button" onClick={onOpenDownload} className="hover:text-white">
                        Download Android APK
                      </button>
                    </li>
                    <li>
                      <button type="button" onClick={onOpenDownload} className="hover:text-white">
                        Mobile Apps (iOS &amp; Android)
                      </button>
                    </li>
                  </>
                )}
                {onAdminLoginClick && (
                  <li>
                    <button
                      type="button"
                      onClick={onAdminLoginClick}
                      className="text-muted/80 transition-colors hover:text-white"
                    >
                      Admin
                    </button>
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-white">Newsletter</div>
            <p className="mb-2.5 text-xs text-muted">
              Subscribe to receive new token listings, market alerts, and platform updates.
            </p>
            <form onSubmit={handleSubscribe} className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="h-9 w-full rounded-full border border-line bg-bg-input pl-8 pr-3 text-xs text-white placeholder:text-muted focus:border-brand/50 focus:outline-none dark:border-[#22252C] dark:bg-[#121316]"
                />
              </div>
              <motion.button
                type="submit"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                transition={SPRING_SNAPPY}
                className="h-9 rounded-full bg-brand px-4 text-xs font-semibold text-onBrand transition-opacity hover:opacity-90"
              >
                Subscribe
              </motion.button>
            </form>
            {subscribed && (
              <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-bull">
                <Check className="h-3.5 w-3.5" /> Subscribed to Coinance updates
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[11px] text-muted dark:border-[#22252C]">
          <span>© {new Date().getFullYear()} Coinance Exchange · coinance.in · All Rights Reserved</span>
          <span>support@coinance.in · Live Web &amp; Capacitor Mobile Build</span>
        </div>
      </motion.footer>
    </div>
  );
}
