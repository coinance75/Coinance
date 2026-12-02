import { useState } from 'react';
import { Headphones, Percent, Users, ShieldCheck, Check, Mail } from 'lucide-react';
import type { Page } from '@/types';
import { CoinanceLogo } from '@/components/CoinanceLogo';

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
      <section>
        <h2 className="font-display mb-4 text-center text-xl font-bold tracking-tight text-white md:text-2xl">
          Get in touch. Stay in touch.
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick())}
            className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-bg-card/85 p-4 text-left shadow-card backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:bg-bg-elevate/90"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand/10 text-brand">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">24 / 7 Support &amp; Account</div>
              <div className="mt-0.5 text-xs text-muted">
                Manage your account security, 2FA, and verification status anytime.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenFees}
            className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-bg-card/85 p-4 text-left shadow-card backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:bg-bg-elevate/90"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand/10 text-brand">
              <Percent className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Transparent Fee Structure</div>
              <div className="mt-0.5 text-xs text-muted">
                View real-time Spot, Perpetual Futures, and Withdrawal fee tiers.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('futures')}
            className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-bg-card/85 p-4 text-left shadow-card backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:bg-bg-elevate/90"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bull/20 bg-bull/10 text-bull">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Copy Trading Community</div>
              <div className="mt-0.5 text-xs text-muted">
                Explore ranked master traders and allocate futures margin with stop-loss caps.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('assets')}
            className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-bg-card/85 p-4 text-left shadow-card backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:bg-bg-elevate/90"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/20 bg-brand/10 text-brand">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">Multi-Wallet Ledger Security</div>
              <div className="mt-0.5 text-xs text-muted">
                Segregated Funding, Spot, and Futures wallets backed by double-entry accounting.
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Portal Multi-Column Footer */}
      <footer className="relative overflow-hidden rounded-3xl border border-line/80 bg-bg-card/85 p-5 shadow-card backdrop-blur-xl md:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
        />
        <div className="grid gap-6 md:grid-cols-3">
          <div>
            <CoinanceLogo size="md" markClassName="shadow-glow" />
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
                  <button onClick={() => onNavigate('markets')} className="hover:text-brand">
                    Markets
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('trade')} className="hover:text-brand">
                    Spot Trading
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('futures')} className="hover:text-brand">
                    Perpetual Futures
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('assets')} className="hover:text-brand">
                    Assets &amp; Wallets
                  </button>
                </li>
              </ul>
            </div>
            <div>
              <div className="mb-2 font-semibold text-white">Resources</div>
              <ul className="space-y-1.5 text-muted">
                <li>
                  <button onClick={onOpenFees} className="hover:text-brand">
                    Fee Schedule
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick())}
                    className="hover:text-brand"
                  >
                    KYC &amp; 2FA Security
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('futures')} className="hover:text-brand">
                    Copy Trading
                  </button>
                </li>
                {onOpenDownload && (
                  <>
                    <li>
                      <button type="button" onClick={onOpenDownload} className="hover:text-brand">
                        Download Android APK
                      </button>
                    </li>
                    <li>
                      <button type="button" onClick={onOpenDownload} className="hover:text-brand">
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
                      className="text-muted/80 transition-colors hover:text-brand"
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
                  className="h-9 w-full rounded-lg border border-line bg-bg-input pl-8 pr-2 text-xs text-white placeholder:text-muted focus:border-brand/60 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-9 rounded-lg bg-brand px-3.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
              >
                Subscribe
              </button>
            </form>
            {subscribed && (
              <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-bull">
                <Check className="h-3.5 w-3.5" /> Subscribed to Coinance updates
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-4 text-[11px] text-muted">
          <span>© {new Date().getFullYear()} Coinance Exchange · coinance.in · All Rights Reserved</span>
          <span>support@coinance.in · Live Web &amp; Capacitor Mobile Build</span>
        </div>
      </footer>
    </div>
  );
}
