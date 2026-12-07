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
import { AnimatePresence, motion } from 'framer-motion';
import type { OnRampMode, Page } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import { QrMatrixSvg } from '@/components/DownloadAppModal';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';
import { useStreamTelemetry } from '@/hooks/useMarketStore';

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
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'buy' | 'trade' | null>(null);
  const navRef = useRef<HTMLDivElement>(null);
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
    <header className="glass-header sticky top-0 z-40 hidden md:block backdrop-blur-2xl safe-top">
      <div
        ref={navRef}
        className="mx-auto flex h-16 max-w-7xl items-center gap-2.5 px-4 safe-left safe-right lg:gap-4 lg:px-6 xl:gap-5"
      >
        <button
          type="button"
          onClick={handleGoHome}
          aria-label="Go to Coinance Home"
          className="group -ml-2 flex shrink-0 items-center rounded-xl px-2 py-1.5 transition-all hover:bg-bg-hover/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 active:scale-[0.98]"
        >
          <CoinanceLogo
            size="md"
            markClassName="shadow-glow-brand transition-transform duration-200 group-hover:scale-105"
            wordmarkClassName="transition-colors group-hover:text-brand"
          />
        </button>

        {/* Primary Exchange Navigation */}
        <nav className="flex min-w-0 items-center gap-0.5 lg:gap-1">
          {/* Buy Crypto dropdown (inspired by KoinPro) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((d) => (d === 'buy' ? null : 'buy'))}
              className={`flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium transition-all hover:bg-bg-hover/70 lg:px-3 ${
                openDropdown === 'buy' ? 'bg-bg-hover/70 text-white' : 'text-muted hover:text-white'
              }`}
            >
              Buy Crypto
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openDropdown === 'buy' ? 'rotate-180 text-brand' : ''
                }`}
              />
            </button>
            <AnimatePresence>
              {openDropdown === 'buy' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="glass-panel-elevated absolute left-0 top-12 z-50 w-64 rounded-2xl p-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onOpenOnRamp?.('card');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 text-brand transition-transform group-hover:scale-105">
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
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 text-brand transition-transform group-hover:scale-105">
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
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-bull/20 bg-bull/10 text-bull transition-transform group-hover:scale-105">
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
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 text-brand transition-transform group-hover:scale-105">
                      <Landmark className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">Bank Transfer</div>
                      <div className="text-[11px] text-muted">Bank transfer and more</div>
                    </div>
                  </button>

                  <div className="my-1 border-t border-line/60" />

                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('assets');
                    }}
                    className="flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <ArrowDownToLine className="mt-0.5 h-4 w-4 text-brand" />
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
                    className="flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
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

          <button
            type="button"
            onClick={() => {
              closeAll();
              onNavigate('markets');
            }}
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium transition-all hover:bg-bg-hover/70 lg:px-3 ${
              page === 'markets' ? 'text-brand' : 'text-muted hover:text-white'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <LayoutDashboard className="h-4 w-4" />
              Markets
            </span>
            {page === 'markets' && <NavUnderline />}
          </button>

          {/* Trade dropdown (Spot / Futures / Copy / Fees) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenDropdown((d) => (d === 'trade' ? null : 'trade'))}
              className={`relative flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium transition-all hover:bg-bg-hover/70 lg:px-3 ${
                page === 'trade' || page === 'futures' ? 'text-brand' : 'text-muted hover:text-white'
              }`}
            >
              <CandlestickChart className="h-4 w-4" />
              Trade
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openDropdown === 'trade' ? 'rotate-180 text-brand' : ''
                }`}
              />
              {(page === 'trade' || page === 'futures') && <NavUnderline />}
            </button>
            <AnimatePresence>
              {openDropdown === 'trade' && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="glass-panel-elevated absolute left-0 top-12 z-50 w-64 rounded-2xl p-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onNavigate('trade');
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 text-brand transition-transform group-hover:scale-105">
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
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-bull/20 bg-bull/10 text-bull transition-transform group-hover:scale-105">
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
                    className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 text-brand transition-transform group-hover:scale-105">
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
                      className="group flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-all hover:bg-bg-hover/80"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/80 bg-bg-elevate text-muted transition-colors group-hover:text-white">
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
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium transition-all hover:bg-bg-hover/70 lg:px-3 ${
              page === 'p2p' ? 'text-brand' : 'text-muted hover:text-white'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Users className="h-4 w-4" />
              P2P
            </span>
            {page === 'p2p' && <NavUnderline />}
          </button>

          <button
            type="button"
            onClick={() => {
              closeAll();
              onNavigate('assets');
            }}
            className={`relative whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium transition-all hover:bg-bg-hover/70 lg:px-3 ${
              page === 'assets' ? 'text-brand' : 'text-muted hover:text-white'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4" />
              Assets
            </span>
            {page === 'assets' && <NavUnderline />}
          </button>
        </nav>

        {/* Right utilities */}
        <div className="relative ml-auto flex shrink-0 items-center gap-1.5 lg:gap-2">
          <div className="relative hidden xl:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={searchQuery}
              onChange={(e) => {
                onSearchChange?.(e.target.value);
                if (page !== 'markets') onNavigate('markets');
              }}
              onFocus={() => onNavigate('markets')}
              placeholder="Search markets"
              aria-label="Search markets"
              className="glass-panel h-9 w-48 rounded-xl pl-9 pr-8 text-sm text-white placeholder:text-muted transition-all focus:w-56 focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange?.('')}
                aria-label="Clear market search"
                className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 text-muted transition-colors hover:text-white"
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
            className="glass-panel flex h-9 shrink-0 items-center rounded-xl p-0.5 text-[11px] font-semibold"
          >
            <button
              type="button"
              onClick={() => {
                if (workspaceMode !== 'pro') toggleWorkspaceMode();
              }}
              aria-pressed={workspaceMode === 'pro'}
              className={`rounded-lg px-2 py-1 transition-all ${
                workspaceMode === 'pro'
                  ? 'bg-brand text-onBrand shadow-sm'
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
              className={`rounded-lg px-2 py-1 transition-all ${
                workspaceMode === 'simple'
                  ? 'bg-brand text-onBrand shadow-sm'
                  : 'text-muted hover:text-white'
              }`}
            >
              Simple
            </button>
          </div>

          {/* Theme toggle (Light / Dark) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="glass-panel flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-all hover:border-brand/40 hover:text-white active:scale-95"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* Mobile App QR popover (web only) */}
          {!isNative && (
            <button
              type="button"
              onClick={() => {
                setQrOpen((q) => !q);
                setNotifOpen(false);
                setMenuOpen(false);
                setOpenDropdown(null);
              }}
              aria-label="Mobile App"
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-95 ${
                qrOpen
                  ? 'border-brand/50 bg-brand/15 text-brand shadow-glow-brand'
                  : 'glass-panel text-muted hover:border-brand/40 hover:text-white'
              }`}
            >
              <Smartphone className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setNotifOpen((o) => !o);
              setMenuOpen(false);
              setQrOpen(false);
              setOpenDropdown(null);
            }}
            aria-label="Notifications"
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-95 ${
              notifOpen
                ? 'border-brand/50 bg-brand/15 text-brand shadow-glow-brand'
                : 'glass-panel text-muted hover:border-brand/40 hover:text-white'
            }`}
          >
            <Bell className="h-4 w-4" />
          </button>

          {isLoggedIn ? (
            <>
              <button
                type="button"
                onClick={onProfileClick}
                className="glass-panel flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium text-white transition-all hover:border-brand/40 active:scale-[0.98]"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-400 text-xs font-bold text-onBrand shadow-sm">
                  {(displayName ?? '?')[0].toUpperCase()}
                </div>
                <span className="max-w-[96px] truncate">{displayName ?? 'Account'}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="glass-panel flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-all hover:border-bear/40 hover:bg-bear/10 hover:text-bear active:scale-95"
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onAuthClick('login')}
              className="glass-shimmer flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand to-brand-400 px-4 text-sm font-semibold text-onBrand shadow-glow-brand transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <LogIn className="h-4 w-4" />
              Log In
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMenuOpen((o) => !o);
              setNotifOpen(false);
              setQrOpen(false);
              setOpenDropdown(null);
            }}
            aria-label="Quick menu"
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all active:scale-95 ${
              menuOpen
                ? 'border-brand/50 bg-brand/15 text-brand shadow-glow-brand'
                : 'glass-panel text-muted hover:border-brand/40 hover:text-white'
            }`}
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* App QR Popover */}
          <AnimatePresence>
            {qrOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="glass-panel-elevated absolute right-20 top-12 z-50 w-72 rounded-2xl p-4 text-center"
              >
                <div className="font-display text-xs font-bold text-white">Coinance Mobile App</div>
                <div className="mt-0.5 text-[11px] text-muted">
                  Scan to install Android APK or open on iOS &amp; Android
                </div>
                <div className="mx-auto mt-3 inline-flex rounded-xl border border-line bg-white p-2 shadow-sm">
                  <QrMatrixSvg value={downloadShareUrl} sizePx={96} />
                </div>

                <div className="mt-3 space-y-2">
                  <a
                    href={apkUrl}
                    download="coinance-latest.apk"
                    onClick={() => setQrOpen(false)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-bull/35 bg-bull/10 py-2 text-xs font-semibold text-bull transition-colors hover:bg-bull/15"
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
                        className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:border-brand/50"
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
                        className="rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/50 hover:text-white"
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
                        className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-white transition-colors hover:border-brand/50"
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
                        className="rounded-lg border border-line bg-bg-elevate px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/50 hover:text-white"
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
                    className="w-full rounded-xl bg-gradient-to-r from-brand to-brand-400 py-2 text-xs font-semibold text-onBrand shadow-glow transition-all hover:brightness-110"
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
                      className="w-full rounded-xl border border-line bg-bg-elevate py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-white"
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
                transition={{ duration: 0.15 }}
                className="glass-panel-elevated absolute right-12 top-12 z-50 w-72 rounded-2xl p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-line/60 pb-2">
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
                      className="w-full rounded-xl border border-line/80 py-1.5 text-center text-[11px] font-semibold text-brand transition-colors hover:border-brand/40 hover:bg-bg-hover"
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
                      className="w-full rounded-xl bg-gradient-to-r from-brand to-brand-400 px-3 py-2 text-xs font-semibold text-onBrand shadow-glow transition-all hover:brightness-110"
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
                transition={{ duration: 0.15 }}
                className="glass-panel-elevated thin-scroll absolute right-0 top-12 z-50 max-h-[calc(100vh-5rem)] w-64 overflow-y-auto rounded-2xl p-1.5"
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
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                        page === item.id ? 'bg-brand/15 text-brand' : 'text-muted hover:bg-bg-hover hover:text-white'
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
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    page === 'download'
                      ? 'bg-brand/15 text-brand'
                      : 'text-muted hover:bg-bg-hover hover:text-white'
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
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
                  >
                    <Percent className="h-3.5 w-3.5" />
                    Fee Schedule
                  </button>
                )}
                <div className="my-1 border-t border-line/60" />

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
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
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
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-brand transition-colors hover:bg-brand/10"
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
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-brand transition-colors hover:bg-brand/10"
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

function NavUnderline() {
  return (
    <motion.div
      layoutId="nav-underline"
      className="absolute inset-x-2 -bottom-[1px] h-0.5 rounded-full bg-brand"
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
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
    <div className="rounded-xl border border-line/60 bg-bg-elevate/70 p-2.5">
      <div className="flex items-center justify-between font-medium text-white">
        <span>Market Feed</span>
        <span className={isLive ? 'text-bull' : 'text-brand'}>{label}</span>
      </div>
      <div className="mt-0.5 text-[11px]">
        Real-time prices &amp; klines synced across terminals.
      </div>
    </div>
  );
}
