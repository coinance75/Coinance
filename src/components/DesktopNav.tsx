import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  LayoutDashboard,
  CandlestickChart,
  Wallet,
  Coins,
  Search,
  Bell,
  Menu,
  LogIn,
  LogOut,
  Shield,
  X,
  ChevronDown,
  Sun,
  Moon,
  Smartphone,
  Percent,
  Users,
  ArrowDownToLine,
  CreditCard,
  Download,
  ExternalLink,
  Landmark,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { OnRampMode, Page } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import { QrMatrixSvg } from '@/components/DownloadAppModal';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import { useStreamTelemetry } from '@/hooks/useMarketStore';
import { PRESS_TAP, SPRING_APPLE } from '@/motion/tokens';

interface DesktopNavProps {
  page: Page;
  onNavigate: (p: Page) => void;
  isLoggedIn: boolean;
  isAdmin?: boolean;
  displayName?: string | null;
  searchQuery?: string;
  /** @deprecated Telemetry is read directly via StreamStatusBadge / marketStore. */
  feedSource?: 'binance' | 'simulated';
  onSearchChange?: (q: string) => void;
  onOpenOnRamp?: (mode: OnRampMode) => void;
  onOpenFees?: () => void;
  onOpenDownload?: () => void;
  onOpenP2pPage?: () => void;
  onAuthClick: (mode?: 'login' | 'signup') => void;
  onProfileClick: () => void;
  onEnterAdmin?: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'markets', label: 'Markets', icon: LayoutDashboard },
  { id: 'trade', label: 'Trade', icon: CandlestickChart },
  { id: 'futures', label: 'Futures', icon: Coins },
  { id: 'p2p', label: 'P2P Marketplace', icon: Users },
  { id: 'assets', label: 'Assets', icon: Wallet },
];

export function DesktopNav({
  page,
  onNavigate,
  isLoggedIn,
  isAdmin,
  displayName,
  searchQuery = '',
  feedSource,
  onSearchChange,
  onOpenOnRamp,
  onOpenFees,
  onOpenDownload,
  onOpenP2pPage,
  onAuthClick,
  onProfileClick,
  onEnterAdmin,
  onSignOut,
}: DesktopNavProps) {
  const { theme, toggleTheme, workspaceMode, toggleWorkspaceMode } = useTheme();
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [scrolled, setScrolled] = useState(() =>
    typeof window !== 'undefined' ? window.scrollY > 24 : false,
  );
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'buy' | 'trade' | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleScroll = () => {
      const next = window.scrollY > 24;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);
  const isNative = Capacitor.isNativePlatform();
  const apkUrl = import.meta.env.VITE_APK_DOWNLOAD_URL?.trim() || '/downloads/coinance-latest.apk';
  const playStoreUrl = import.meta.env.VITE_PLAY_STORE_URL?.trim() || '';
  const appStoreUrl = import.meta.env.VITE_APP_STORE_URL?.trim() || '';
  const downloadShareUrl =
    typeof window !== 'undefined' && window.location.protocol.startsWith('http')
      ? `${window.location.origin}/?download=app`
      : 'https://coinance.in/?download=app';

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setMenuOpen(false);
        setQrOpen(false);
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const closeAll = () => {
    setNotifOpen(false);
    setMenuOpen(false);
    setQrOpen(false);
    setOpenDropdown(null);
  };

  const handleGoHome = () => {
    closeAll();
    if (
      typeof window !== 'undefined' &&
      window.location.protocol.startsWith('http') &&
      import.meta.env.BASE_URL === '/' &&
      window.location.pathname !== '/'
    ) {
      window.history.replaceState(null, '', '/');
    }
    onNavigate('home');
  };

  return (
    <header
      className={`apple-glass-nav sticky top-0 z-40 hidden bg-white/85 dark:bg-[#0A0B0D]/80 md:block safe-top transition-shadow duration-200 ${
        scrolled
          ? 'shadow-[0_6px_24px_-12px_rgba(10,11,13,0.18)] dark:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.65)]'
          : ''
      }`}
    >
      <div
        ref={navRef}
        className={`mx-auto flex max-w-7xl items-center gap-2 px-4 safe-left safe-right transition-[height] duration-200 ease-apple lg:gap-3.5 lg:px-6 xl:gap-4 ${
          scrolled ? 'h-14' : 'h-16'
        }`}
      >
        <motion.button
          type="button"
          whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
          onClick={handleGoHome}
          aria-label="Go to Coinance Home"
          className="group -ml-2 flex shrink-0 items-center rounded-lg px-2 py-1 transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
        >
          <CoinanceLogo
            size="md"
            markClassName="transition-transform duration-200 group-hover:scale-105"
            wordmarkClassName="transition-colors group-hover:text-white"
          />
        </motion.button>

        {/* Primary Exchange Navigation */}
        <nav className="flex min-w-0 items-center gap-0.5 lg:gap-1">
          {/* Buy Crypto dropdown */}
          <div className="relative">
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              onClick={() => setOpenDropdown((d) => (d === 'buy' ? null : 'buy'))}
              className={`flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026] lg:px-3 ${
                openDropdown === 'buy' ? 'bg-bg-hover text-white dark:bg-[#1E2026]' : 'text-muted hover:text-white'
              }`}
            >
              Buy Crypto
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openDropdown === 'buy' ? 'rotate-180 text-white' : ''
                }`}
              />
            </motion.button>
            <AnimatePresence>
              {openDropdown === 'buy' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 top-11 z-50 w-64 rounded-xl border border-line bg-bg-card p-1.5 shadow-glass-dark dark:border-[#22252C] dark:bg-[#121316]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onOpenOnRamp?.('card');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E]">
                      <CreditCard className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Credit/Debit Card</div>
                      <div className="text-[11px] text-muted">Simplex, XanPool and more</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onOpenOnRamp?.('p2p');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E]">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">P2P Express</div>
                      <div className="text-[11px] text-muted">Quick INR UPI &amp; bank transfer modal</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      if (onOpenP2pPage) {
                        onOpenP2pPage();
                      } else {
                        onNavigate('p2p');
                      }
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-bull/25 bg-bull/10 text-bull">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Full P2P Marketplace</div>
                      <div className="text-[11px] text-muted">0% fee escrow desks &amp; arbitration</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onOpenOnRamp?.('bank');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E]">
                      <Landmark className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Bank Transfer</div>
                      <div className="text-[11px] text-muted">Bank transfer and more</div>
                    </div>
                  </button>

                  <div className="my-1 border-t border-line dark:border-[#22252C]" />

                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('assets');
                    }}
                    className="flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <ArrowDownToLine className="mt-0.5 h-4 w-4 text-white dark:text-[#B8FF00]" />
                    <div>
                      <div className="text-xs font-semibold text-white">Deposit Funds</div>
                      <div className="text-[11px] text-muted">USDT, BTC, ETH, SOL on-chain</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('trade');
                    }}
                    className="flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <CandlestickChart className="mt-0.5 h-4 w-4 text-bull" />
                    <div>
                      <div className="text-xs font-semibold text-white">Instant Spot Market</div>
                      <div className="text-[11px] text-muted">Buy &amp; sell 26 pairs instantly</div>
                    </div>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={() => {
              closeAll();
              onNavigate('markets');
            }}
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-bg-hover/70 dark:hover:bg-[#1E2026]/70 lg:px-3 ${
              page === 'markets' ? 'text-white' : 'text-muted hover:text-white'
            }`}
          >
            {page === 'markets' && <NavActivePill reduced={shouldReduceMotion} />}
            <span className="relative z-10 flex items-center gap-1.5">
              <LayoutDashboard className="h-3.5 w-3.5" />
              Markets
            </span>
          </motion.button>

          {/* Trade dropdown (Spot / Futures / Copy / Fees) */}
          <div className="relative">
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              onClick={() => setOpenDropdown((d) => (d === 'trade' ? null : 'trade'))}
              className={`relative flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-bg-hover/70 dark:hover:bg-[#1E2026]/70 lg:px-3 ${
                page === 'trade' || page === 'futures' ? 'text-white' : 'text-muted hover:text-white'
              }`}
            >
              {(page === 'trade' || page === 'futures') && (
                <NavActivePill reduced={shouldReduceMotion} />
              )}
              <span className="relative z-10 flex items-center gap-1">
                <CandlestickChart className="h-3.5 w-3.5" />
                Trade
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    openDropdown === 'trade' ? 'rotate-180 text-white' : ''
                  }`}
                />
              </span>
            </motion.button>
            <AnimatePresence>
              {openDropdown === 'trade' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 top-11 z-50 w-64 rounded-xl border border-line bg-bg-card p-1.5 shadow-glass-dark dark:border-[#22252C] dark:bg-[#121316]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('trade');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E]">
                      <CandlestickChart className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Spot Terminal</div>
                      <div className="text-[11px] text-muted">Limit, Market &amp; Stop-Limit</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('futures');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-bull/25 bg-bull/10 text-bull">
                      <Coins className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Perpetual Futures</div>
                      <div className="text-[11px] text-muted">Up to 125x Cross &amp; Isolated</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('futures');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-white dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Copy Trading</div>
                      <div className="text-[11px] text-muted">Follow ranked master traders</div>
                    </div>
                  </button>
                  {onOpenFees && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAll();
                        onOpenFees();
                      }}
                      className="group flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate text-muted transition-colors group-hover:text-white dark:border-[#22252C] dark:bg-[#17191E]">
                        <Percent className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-white">Fee Schedule</div>
                        <div className="text-[11px] text-muted">Live spot, futures &amp; withdrawal fees</div>
                      </div>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={() => {
              closeAll();
              if (onOpenP2pPage) {
                onOpenP2pPage();
              } else {
                onNavigate('p2p');
              }
            }}
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-bg-hover/70 dark:hover:bg-[#1E2026]/70 lg:px-3 ${
              page === 'p2p' ? 'text-white' : 'text-muted hover:text-white'
            }`}
          >
            {page === 'p2p' && <NavActivePill reduced={shouldReduceMotion} />}
            <span className="relative z-10 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              P2P
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={() => {
              closeAll();
              onNavigate('assets');
            }}
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-bg-hover/70 dark:hover:bg-[#1E2026]/70 lg:px-3 ${
              page === 'assets' ? 'text-white' : 'text-muted hover:text-white'
            }`}
          >
            {page === 'assets' && <NavActivePill reduced={shouldReduceMotion} />}
            <span className="relative z-10 flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" />
              Assets
            </span>
          </motion.button>
        </nav>

        {/* Right utilities */}
        <div className="relative ml-auto flex shrink-0 items-center gap-1.5">
          <div className="relative hidden xl:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={searchQuery}
              onChange={(e) => {
                onSearchChange?.(e.target.value);
                if (page !== 'markets') onNavigate('markets');
              }}
              onFocus={() => onNavigate('markets')}
              placeholder="Search markets"
              aria-label="Search markets"
              className="h-8 w-44 rounded-lg border border-line bg-bg-input pl-8 pr-7 text-xs text-white placeholder:text-muted transition-all focus:w-52 focus:border-brand/50 focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange?.('')}
                aria-label="Clear market search"
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 text-muted transition-colors hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Stream Telemetry Badge (full on lg+, compact on md) */}
          <StreamStatusBadge className="hidden lg:inline-flex" />
          <StreamStatusBadge compact className="inline-flex lg:hidden" />

          {/* Workspace Mode toggle (Pro | Simple) */}
          <div
            role="group"
            aria-label="Workspace mode"
            className="flex h-8 shrink-0 items-center rounded-lg border border-line bg-bg-card p-0.5 text-[11px] font-semibold dark:border-[#22252C] dark:bg-[#121316]"
          >
            <button
              type="button"
              onClick={() => {
                if (workspaceMode !== 'pro') toggleWorkspaceMode();
              }}
              aria-pressed={workspaceMode === 'pro'}
              className={`rounded-md px-2 py-0.5 transition-colors ${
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
              className={`rounded-md px-2 py-0.5 transition-colors ${
                workspaceMode === 'simple'
                  ? 'bg-brand text-onBrand'
                  : 'text-muted hover:text-white'
              }`}
            >
              Simple
            </button>
          </div>

          {/* Theme toggle (Light / Dark) */}
          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-bg-card text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </motion.button>

          {/* Mobile App QR popover (web only) */}
          {!isNative && (
            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
              onClick={() => {
                setQrOpen((q) => !q);
                setNotifOpen(false);
                setMenuOpen(false);
                setOpenDropdown(null);
              }}
              aria-label="Mobile App"
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                qrOpen
                  ? 'border-brand/50 bg-bg-hover text-white dark:border-white/35 dark:bg-[#1E2026]'
                  : 'border-line bg-bg-card text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]'
              }`}
            >
              <Smartphone className="h-4 w-4" />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={() => {
              setNotifOpen((o) => !o);
              setMenuOpen(false);
              setQrOpen(false);
              setOpenDropdown(null);
            }}
            aria-label="Notifications"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              notifOpen
                ? 'border-brand/50 bg-bg-hover text-white dark:border-white/35 dark:bg-[#1E2026]'
                : 'border-line bg-bg-card text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]'
            }`}
          >
            <Bell className="h-4 w-4" />
          </motion.button>

          {isLoggedIn ? (
            <>
              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                onClick={onProfileClick}
                className="flex h-8 items-center gap-2 rounded-full border border-line bg-bg-card px-2.5 text-xs font-medium text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]"
              >
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-onBrand">
                  {(displayName ?? '?')[0].toUpperCase()}
                </div>
                <span className="max-w-[92px] truncate">{displayName ?? 'Account'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                onClick={onSignOut}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-bg-card text-muted transition-colors hover:border-bear/40 hover:bg-bear/10 hover:text-bear dark:border-[#22252C] dark:bg-[#121316]"
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" />
              </motion.button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                onClick={() => onAuthClick('login')}
                className="flex h-8 items-center whitespace-nowrap rounded-full border border-line bg-bg-card px-3.5 text-xs font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]"
              >
                Log in
              </motion.button>
              <motion.button
                type="button"
                whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
                onClick={() => onAuthClick('signup')}
                className="flex h-8 items-center whitespace-nowrap rounded-full bg-brand px-4 text-xs font-semibold text-onBrand transition-opacity hover:opacity-90"
              >
                Sign up
              </motion.button>
            </div>
          )}

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : PRESS_TAP}
            onClick={() => {
              setMenuOpen((o) => !o);
              setNotifOpen(false);
              setQrOpen(false);
              setOpenDropdown(null);
            }}
            aria-label="Quick menu"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              menuOpen
                ? 'border-brand/50 bg-bg-hover text-white dark:border-white/35 dark:bg-[#1E2026]'
                : 'border-line bg-bg-card text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#121316] dark:hover:bg-[#1E2026]'
            }`}
          >
            <Menu className="h-4 w-4" />
          </motion.button>

          {/* App QR Popover */}
          <AnimatePresence>
            {qrOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute right-20 top-11 z-50 w-72 rounded-xl border border-line bg-bg-card p-4 text-center shadow-glass-dark dark:border-[#22252C] dark:bg-[#121316]"
              >
                <div className="font-display text-xs font-bold text-white">Coinance Mobile App</div>
                <div className="mt-0.5 text-[11px] text-muted">
                  Scan to install Android APK or open on iOS &amp; Android
                </div>
                <div className="mx-auto mt-3 inline-flex rounded-xl border border-line bg-white p-2">
                  <QrMatrixSvg value={downloadShareUrl} sizePx={96} />
                </div>

                <div className="mt-3 space-y-2">
                  <a
                    href={apkUrl}
                    download="coinance-latest.apk"
                    onClick={() => setQrOpen(false)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-full border border-bull/35 bg-bull/10 py-2 text-xs font-semibold text-bull transition-colors hover:bg-bull/15"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Android APK
                  </a>

                  <div className="grid grid-cols-2 gap-1.5">
                    {playStoreUrl ? (
                      <a
                        href={playStoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setQrOpen(false)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:border-brand/50 dark:border-[#22252C] dark:bg-[#17191E]"
                      >
                        Google Play <ExternalLink className="h-3 w-3 text-muted" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQrOpen(false);
                          onOpenDownload?.();
                        }}
                        className="rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#17191E]"
                      >
                        Google Play
                      </button>
                    )}

                    {appStoreUrl ? (
                      <a
                        href={appStoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setQrOpen(false)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:border-brand/50 dark:border-[#22252C] dark:bg-[#17191E]"
                      >
                        App Store <ExternalLink className="h-3 w-3 text-muted" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQrOpen(false);
                          onOpenDownload?.();
                        }}
                        className="rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/50 hover:text-white dark:border-[#22252C] dark:bg-[#17191E]"
                      >
                        App Store
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setQrOpen(false);
                      onNavigate('download');
                    }}
                    className="w-full rounded-full bg-brand py-2 text-xs font-semibold text-onBrand transition-opacity hover:opacity-90"
                  >
                    Download Center Page
                  </button>
                  {onOpenDownload && (
                    <button
                      type="button"
                      onClick={() => {
                        setQrOpen(false);
                        onOpenDownload();
                      }}
                      className="w-full rounded-full border border-line bg-bg-elevate py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#17191E]"
                    >
                      Quick Download Modal
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Notifications popover */}
          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute right-12 top-11 z-50 w-72 rounded-xl border border-line bg-bg-card p-3.5 shadow-glass-dark dark:border-[#22252C] dark:bg-[#121316]"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2 dark:border-[#22252C]">
                  <span className="font-display text-xs font-bold text-white">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close notifications"
                    className="rounded-lg p-0.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5 text-xs text-muted">
                  <NotificationFeedCard legacyFeedSource={feedSource} />
                  {isLoggedIn ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigate('assets');
                      }}
                      className="w-full rounded-full border border-line py-1.5 text-center text-[11px] font-semibold text-white transition-colors hover:bg-bg-hover dark:border-[#22252C] dark:hover:bg-[#1E2026]"
                    >
                      View Wallet Activity
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onAuthClick();
                      }}
                      className="w-full rounded-full bg-brand px-3 py-2 text-xs font-semibold text-onBrand transition-opacity hover:opacity-90"
                    >
                      Log In for Trade Alerts
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Menu / Slide-out popover */}
          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="thin-scroll absolute right-0 top-11 z-50 max-h-[calc(100vh-5rem)] w-64 overflow-y-auto rounded-xl border border-line bg-bg-card p-1.5 shadow-glass-dark dark:border-[#22252C] dark:bg-[#121316]"
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        page === item.id
                          ? 'bg-bg-hover text-white dark:bg-[#1E2026] dark:text-[#B8FF00]'
                          : 'text-muted hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('download');
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    page === 'download'
                      ? 'bg-bg-hover text-white dark:bg-[#1E2026] dark:text-[#B8FF00]'
                      : 'text-muted hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Download Center Page
                </button>
                {onOpenFees && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenFees();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]"
                  >
                    <Percent className="h-3.5 w-3.5" />
                    Fee Schedule
                  </button>
                )}
                <div className="my-1 border-t border-line dark:border-[#22252C]" />

                {/* Workspace Mode & Theme controls inside menu */}
                <div className="space-y-1.5 px-2 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-muted">Workspace</span>
                    <div
                      role="group"
                      aria-label="Menu workspace mode"
                      className="flex items-center rounded-lg border border-line bg-bg-elevate p-0.5 text-[10px] font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (workspaceMode !== 'pro') toggleWorkspaceMode();
                        }}
                        aria-pressed={workspaceMode === 'pro'}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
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
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          workspaceMode === 'simple'
                            ? 'bg-brand text-onBrand'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        Simple
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-muted">Appearance</span>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:border-brand/40"
                    >
                      {theme === 'dark' ? (
                        <>
                          <Sun className="h-3 w-3 text-brand" />
                          Light
                        </>
                      ) : (
                        <>
                          <Moon className="h-3 w-3 text-brand" />
                          Dark
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="my-1 border-t border-line/60" />
                {isLoggedIn ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onProfileClick();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white dark:hover:bg-[#1E2026]"
                    >
                      Profile &amp; Security
                    </button>
                    {isAdmin && onEnterAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onEnterAdmin();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-bg-hover dark:text-[#B8FF00] dark:hover:bg-[#1E2026]"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Admin Panel
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onAuthClick();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In / Register
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

function NavActivePill({ reduced }: { reduced: boolean }) {
  return (
    <motion.span
      layoutId="desktop-nav-active-pill"
      aria-hidden="true"
      transition={reduced ? { duration: 0.01 } : SPRING_APPLE}
      className="absolute inset-0 rounded-xl bg-bg-hover shadow-[0_1px_2px_rgba(10,11,13,0.06)] dark:bg-[#1E2026] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]"
    />
  );
}

function NotificationFeedCard({
  legacyFeedSource,
}: {
  legacyFeedSource?: 'binance' | 'simulated';
}) {
  const telemetry = useStreamTelemetry();
  const isLive =
    legacyFeedSource !== undefined
      ? legacyFeedSource === 'binance'
      : telemetry.sourceMode !== 'worker-sim';
  const label =
    legacyFeedSource !== undefined
      ? legacyFeedSource === 'binance'
        ? 'Binance WS'
        : 'Simulated'
      : telemetry.sourceMode === 'ws-live'
        ? 'Live WS'
        : telemetry.sourceMode === 'hybrid'
          ? 'Hybrid WS'
          : 'Worker Sim';

  return (
    <div className="rounded-lg border border-line bg-bg-elevate p-2.5 dark:border-[#22252C] dark:bg-[#17191E]">
      <div className="flex items-center justify-between font-medium text-white">
        <span>Market Feed</span>
        <span className={isLive ? 'text-bull' : 'text-white dark:text-[#B8FF00]'}>{label}</span>
      </div>
      <div className="mt-0.5 text-[11px]">
        Real-time prices &amp; klines synced across terminals.
      </div>
    </div>
  );
}
