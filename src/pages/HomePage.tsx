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
  const { theme, toggleTheme, workspaceMode, toggleWorkspaceMode } = useTheme();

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
    <div className="mx-auto max-w-7xl space-y-4 px-4 pb-nav pt-4 md:space-y-5 md:px-6 md:pt-5">
      {/* Mobile brand header with Workspace Mode, Theme toggle & Auth */}
      <div className="flex items-center justify-between gap-1.5 md:hidden">
        <button
          type="button"
          onClick={handleGoHome}
          aria-label="Go to Coinance Home"
          className="flex min-w-0 shrink items-center rounded-xl py-1 pr-1 active:scale-[0.98]"
        >
          <CoinanceLogo size="sm" />
        </button>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <StreamStatusBadge compact />
          <div
            role="group"
            aria-label="Workspace mode"
            className="flex h-8 items-center rounded-lg border border-line bg-bg-card p-0.5 text-[10px] font-semibold dark:border-[#22252C] dark:bg-[#121316] sm:h-9"
          >
            <button
              type="button"
              onClick={() => {
                if (workspaceMode !== 'pro') toggleWorkspaceMode();
              }}
              aria-pressed={workspaceMode === 'pro'}
              className={`rounded-md px-1.5 py-1 transition-colors ${
                workspaceMode === 'pro'
                  ? 'bg-brand text-onBrand'
                  : 'text-muted hover:text-white'
              }`}
            >
              Pro
            </button>
            <button
              type="button"
              onClick={() => {
                if (workspaceMode !== 'simple') toggleWorkspaceMode();
              }}
              aria-pressed={workspaceMode === 'simple'}
              className={`rounded-md px-1.5 py-1 transition-colors ${
                workspaceMode === 'simple'
                  ? 'bg-brand text-onBrand'
                  : 'text-muted hover:text-white'
              }`}
            >
              Simple
            </button>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-bg-card text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316] sm:h-9 sm:w-9"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleMobileAccountClick}
            className="rounded-full bg-brand px-3 py-1.5 text-[11px] font-semibold text-onBrand transition-opacity hover:opacity-90 active:scale-[0.98] sm:px-4 sm:py-2 sm:text-xs"
          >
            {isLoggedIn ? 'Account' : 'Log in'}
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

      {/* Quick Fiat On-Ramp Bar — crisp obsidian hairline cards */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 md:gap-3">
        {ONRAMP_CARDS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.mode}
              type="button"
              onClick={() => onOpenOnRamp?.(item.mode)}
              className="group flex w-full items-center justify-between rounded-2xl border border-line bg-bg-card px-4 py-3.5 text-left transition-colors hover:border-brand/40 hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026] active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display truncate text-sm font-bold text-white">
                    {item.title}
                  </div>
                  <div className="truncate text-xs text-muted">{item.subtitle}</div>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white dark:group-hover:text-[#B8FF00]" />
            </button>
          );
        })}
      </div>

      <AnnouncementStrip onSelectCoin={onSelectCoin} onNavigate={onNavigate} />

      <div className="overflow-hidden rounded-2xl border border-line bg-bg-card dark:border-[#22252C] dark:bg-[#121316]">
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
