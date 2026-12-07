import { memo, useCallback } from 'react';
import { Sun, Moon, CreditCard, Users, Landmark, ArrowUpRight } from 'lucide-react';
import type { Coin, OnRampMode, Page, TickerPrice } from '@/types';
import { TICKER_SYMBOLS } from '@/data/coins';
import { useTheme } from '@/context/ThemeContext';
import { HeroBanner } from '@/components/HeroBanner';
import { TickerStrip } from '@/components/TickerStrip';
import { MarketMovers } from '@/components/MarketMovers';
import { AnnouncementStrip } from '@/components/home/AnnouncementStrip';
import { CrossPlatformShowcase } from '@/components/home/CrossPlatformShowcase';
import { PortalFooterAndTrust } from '@/components/home/PortalFooterAndTrust';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';

interface HomePageProps {
  prices?: Record<string, TickerPrice>;
  onNavigate: (p: Page) => void;
  onSelectCoin: (coin: Coin) => void;
  isLoggedIn?: boolean;
  onAuthClick?: (mode?: 'login' | 'signup') => void;
  onProfileClick?: () => void;
  onOpenFees?: () => void;
  onOpenOnRamp?: (mode: OnRampMode) => void;
  onOpenDownload?: () => void;
  onAdminLoginClick?: () => void;
}

const ONRAMP_CARDS = [
  {
    mode: 'card' as OnRampMode,
    title: 'Credit/Debit Card',
    subtitle: 'Simplex, XanPool and more',
    icon: CreditCard,
  },
  {
    mode: 'p2p' as OnRampMode,
    title: 'P2P Express',
    subtitle: 'Zero-fee escrow & UPI',
    icon: Users,
  },
  {
    mode: 'bank' as OnRampMode,
    title: 'Bank Transfer',
    subtitle: 'IMPS, NEFT & Wire',
    icon: Landmark,
  },
];

export const HomePage = memo(function HomePage({
  onNavigate,
  onSelectCoin,
  isLoggedIn = false,
  onAuthClick,
  onProfileClick,
  onOpenFees,
  onOpenOnRamp,
  onOpenDownload,
  onAdminLoginClick,
}: HomePageProps) {
  const { theme, toggleTheme } = useTheme();

  const handleGoHome = useCallback(() => onNavigate('home'), [onNavigate]);
  const handleDeposit = useCallback(
    () => (onOpenOnRamp ? onOpenOnRamp('bank') : onNavigate('assets')),
    [onOpenOnRamp, onNavigate],
  );
  const handleBuyCrypto = useCallback(
    () => (onOpenOnRamp ? onOpenOnRamp('card') : onNavigate('trade')),
    [onOpenOnRamp, onNavigate],
  );
  const handleSignUpClick = useCallback(() => onAuthClick?.('signup'), [onAuthClick]);
  const handleMobileAccountClick = useCallback(() => {
    if (isLoggedIn) {
      onProfileClick?.();
    } else {
      onAuthClick?.('login');
    }
  }, [isLoggedIn, onProfileClick, onAuthClick]);
  const handleOpenFees = useCallback(() => onOpenFees?.(), [onOpenFees]);
  const handleAuthDefault = useCallback(() => onAuthClick?.(), [onAuthClick]);
  const handleProfileDefault = useCallback(() => onProfileClick?.(), [onProfileClick]);
  const handleAdminDefault = useCallback(() => onAdminLoginClick?.(), [onAdminLoginClick]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pb-nav pt-4 md:px-6 md:pt-6">
      {/* Mobile brand header with Theme toggle & Auth */}
      <div className="flex items-center justify-between md:hidden">
        <button
          type="button"
          onClick={handleGoHome}
          aria-label="Go to Coinance Home"
          className="flex items-center rounded-xl py-1 pr-2 active:scale-[0.98]"
        >
          <CoinanceLogo size="md" markClassName="shadow-glow" />
        </button>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <StreamStatusBadge compact />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-bg-card text-muted transition-colors hover:border-brand/45 hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleMobileAccountClick}
            className="rounded-xl bg-gradient-to-r from-brand to-brand-400 px-3.5 py-2 text-xs font-semibold text-onBrand shadow-glow transition-opacity hover:opacity-95 active:scale-[0.98]"
          >
            {isLoggedIn ? 'Account' : 'Log In'}
          </button>
        </div>
      </div>

      <HeroBanner
        isLoggedIn={isLoggedIn}
        onDeposit={handleDeposit}
        onBuyCrypto={handleBuyCrypto}
        onAuthClick={onAuthClick}
        onSignUpClick={handleSignUpClick}
        onNavigate={onNavigate}
      />

      {/* Quick Fiat On-Ramp Bar — zero blur/tilt overhead on tick updates */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 md:gap-3">
        {ONRAMP_CARDS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.mode}
              type="button"
              onClick={() => onOpenOnRamp?.(item.mode)}
              className="okx-panel group flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left transition-colors hover:border-brand/55 hover:bg-bg-hover/65 active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display truncate text-sm font-bold text-white">
                    {item.title}
                  </div>
                  <div className="truncate text-xs text-muted">{item.subtitle}</div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />
            </button>
          );
        })}
      </div>

      <AnnouncementStrip onSelectCoin={onSelectCoin} onNavigate={onNavigate} />

      <div className="okx-panel-elevated overflow-hidden rounded-2xl">
        <TickerStrip symbols={TICKER_SYMBOLS} />
      </div>

      <MarketMovers onSelect={onSelectCoin} />

      <CrossPlatformShowcase
        onNavigate={onNavigate}
        onOpenDownload={onOpenDownload}
      />

      <PortalFooterAndTrust
        isLoggedIn={isLoggedIn}
        onNavigate={onNavigate}
        onOpenFees={handleOpenFees}
        onOpenDownload={onOpenDownload}
        onAuthClick={handleAuthDefault}
        onProfileClick={handleProfileDefault}
        onAdminLoginClick={handleAdminDefault}
      />
    </div>
  );
});
