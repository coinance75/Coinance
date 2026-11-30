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
import Glass3DTilt from '@/components/ui/Glass3DTilt';

interface HomePageProps {
  prices: Record<string, TickerPrice>;
  onNavigate: (p: Page) => void;
  onSelectCoin: (coin: Coin) => void;
  isLoggedIn?: boolean;
  onAuthClick?: (mode?: 'login' | 'signup') => void;
  onProfileClick?: () => void;
  onOpenFees?: () => void;
  onOpenOnRamp?: (mode: OnRampMode) => void;
  onAdminLoginClick?: () => void;
}

export function HomePage({
  prices,
  onNavigate,
  onSelectCoin,
  isLoggedIn = false,
  onAuthClick,
  onProfileClick,
  onOpenFees,
  onOpenOnRamp,
  onAdminLoginClick,
}: HomePageProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pb-nav pt-4 md:px-6 md:pt-6">
      {/* Mobile brand header with Theme toggle & Auth */}
      <div className="flex items-center justify-between md:hidden">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="Go to Coinance Home"
          className="flex items-center rounded-xl py-1 pr-2 active:scale-[0.98]"
        >
          <CoinanceLogo size="md" markClassName="shadow-glow" />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-line/80 bg-bg-card/85 text-muted backdrop-blur-md transition-colors hover:border-brand/40 hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => (isLoggedIn ? onProfileClick?.() : onAuthClick?.('login'))}
            className="rounded-xl bg-gradient-to-r from-brand to-brand-400 px-3.5 py-2 text-xs font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98]"
          >
            {isLoggedIn ? 'Account' : 'Log In'}
          </button>
        </div>
      </div>

      <HeroBanner
        isLoggedIn={isLoggedIn}
        onDeposit={() => onOpenOnRamp?.('bank') ?? onNavigate('assets')}
        onBuyCrypto={() => onOpenOnRamp?.('card') ?? onNavigate('trade')}
        onAuthClick={onAuthClick}
        onSignUpClick={() => onAuthClick?.('signup')}
        onNavigate={onNavigate}
      />

      {/* Mobile & Quick Fiat On-Ramp Bar */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 md:gap-3">
        {[
          {
            mode: 'card' as OnRampMode,
            title: 'Credit/Debit Card',
            subtitle: 'Simplex, XanPool and more',
            icon: CreditCard,
          },
          {
            mode: 'p2p' as OnRampMode,
            title: 'P2P',
            subtitle: 'Bank transfer and more',
            icon: Users,
          },
          {
            mode: 'bank' as OnRampMode,
            title: 'Bank Transfer',
            subtitle: 'Bank transfer and more',
            icon: Landmark,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Glass3DTilt
              key={item.mode}
              maxTilt={6}
              scaleOnHover={1.02}
              glare
              className="rounded-2xl"
              innerClassName="rounded-2xl h-full"
            >
              <button
                type="button"
                onClick={() => onOpenOnRamp?.(item.mode)}
                className="glass-panel glass-shimmer group relative flex h-full w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left transition-all hover:border-brand/50 active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand transition-transform duration-200 group-hover:scale-105">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display truncate text-sm font-semibold text-white">
                      {item.title}
                    </div>
                    <div className="truncate text-xs text-muted">{item.subtitle}</div>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" />
              </button>
            </Glass3DTilt>
          );
        })}
      </div>

      <AnnouncementStrip prices={prices} onSelectCoin={onSelectCoin} onNavigate={onNavigate} />

      <div className="glass-panel-elevated overflow-hidden rounded-2xl">
        <TickerStrip prices={prices} symbols={TICKER_SYMBOLS} />
      </div>

      <MarketMovers prices={prices} onSelect={onSelectCoin} />

      <CrossPlatformShowcase prices={prices} onNavigate={onNavigate} />

      <PortalFooterAndTrust
        isLoggedIn={isLoggedIn}
        onNavigate={onNavigate}
        onOpenFees={() => onOpenFees?.()}
        onAuthClick={() => onAuthClick?.()}
        onProfileClick={() => onProfileClick?.()}
        onAdminLoginClick={() => onAdminLoginClick?.()}
      />
    </div>
  );
}
