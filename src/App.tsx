import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { MotionConfig } from 'framer-motion';
import type { Coin, OnRampMode, Page } from '@/types';
import type { WorkspaceModeId } from '@/components/WorkspaceModeBar';
import { scrollWindowTop, useLenisScroll } from '@/motion/useLenisScroll';
import { DesktopNav } from '@/components/DesktopNav';
import { BottomNav } from '@/components/BottomNav';
import { HomePage } from '@/pages/HomePage';
import { MarketsPage } from '@/pages/MarketsPage';
import { TradePage } from '@/pages/TradePage';
import { FuturesPage } from '@/pages/FuturesPage';
import { AssetsPage } from '@/pages/AssetsPage';
import { DownloadPage } from '@/pages/DownloadPage';
import { P2pPage } from '@/pages/P2pPage';
import { OrdersProvider } from '@/context/OrdersContext';
import { FuturesProvider } from '@/context/FuturesContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { WalletProvider, useWallet } from '@/context/WalletContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { AdminProvider } from '@/context/AdminContext';
import { AuthModal, ProfileDrawer } from '@/components/AuthModal';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { AdminLoginPage } from '@/components/admin/AdminLoginPage';
import { FeeScheduleModal } from '@/components/home/FeeScheduleModal';
import { DownloadAppModal } from '@/components/DownloadAppModal';
import { CardBuyModal } from '@/components/onramp/CardBuyModal';
import { P2pModal } from '@/components/onramp/P2pModal';
import { BankTransferModal } from '@/components/onramp/BankTransferModal';
import { COINS } from '@/data/coins';
import { marketStore } from '@/realtime/marketStore';

const FEED_SYMBOLS = COINS.map((c) => c.symbol);
const DEFAULT_SYMBOL = 'BTCUSDT';

export interface AuthPrefillState {
  email?: string;
  phone?: string;
  channel?: 'email' | 'phone';
  nonce: number;
}

interface NavigateEventDetail {
  page?: Page | WorkspaceModeId;
  mode?: WorkspaceModeId;
  symbol?: string;
  openOnRamp?: OnRampMode;
}

interface OpenAuthEventDetail {
  mode?: 'login' | 'signup';
  channel?: 'email' | 'phone';
  email?: string;
  phone?: string;
  prefill?: string;
  identifier?: string;
  value?: string;
}

function parseOpenAuthDetail(detail?: OpenAuthEventDetail): {
  mode: 'login' | 'signup';
  prefill: AuthPrefillState | null;
} {
  const emailVal = detail?.email?.trim();
  const phoneVal = detail?.phone?.trim();
  const rawVal = (detail?.prefill ?? detail?.identifier ?? detail?.value ?? '').trim();
  const hasAnyPrefill = Boolean(emailVal || phoneVal || rawVal);
  const mode: 'login' | 'signup' =
    detail?.mode === 'login' || detail?.mode === 'signup'
      ? detail.mode
      : hasAnyPrefill
        ? 'signup'
        : 'login';

  if (!hasAnyPrefill) {
    return { mode, prefill: null };
  }

  const nonce = Date.now() + Math.random();
  if (emailVal) {
    return { mode, prefill: { email: emailVal, channel: detail?.channel ?? 'email', nonce } };
  }
  if (phoneVal) {
    return { mode, prefill: { phone: phoneVal, channel: detail?.channel ?? 'phone', nonce } };
  }

  const looksLikePhone = !rawVal.includes('@') && /^[\d+\s()-]{4,}$/.test(rawVal);
  if (detail?.channel === 'phone' || looksLikePhone) {
    return { mode, prefill: { phone: rawVal, channel: 'phone', nonce } };
  }
  return { mode, prefill: { email: rawVal, channel: 'email', nonce } };
}
const LOCAL_ADMIN_SESSION_KEY = 'coinance.localAdmin.v1';
const LEGACY_LOCAL_ADMIN_SESSION_KEY = 'novax.localAdmin.v1';
const EXCHANGE_TITLE =
  "India's Safest Crypto Exchange & Trading Platform for Crypto Investing | Coinance";

type AdminView = 'login' | 'console' | null;

function readLocalAdminSession(): boolean {
  try {
    const current = sessionStorage.getItem(LOCAL_ADMIN_SESSION_KEY);
    if (current !== null) return current === 'true';
    return sessionStorage.getItem(LEGACY_LOCAL_ADMIN_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

function detectAdminRoute(): AdminView {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  const pageParam = new URLSearchParams(window.location.search).get('page')?.toLowerCase();

  if (path === '/admin/login' || hash === '#/admin/login' || pageParam === 'admin-login') {
    return 'login';
  }
  if (path === '/admin' || hash === '#/admin') {
    return 'console';
  }
  return null;
}

function detectPageRoute(): Page | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  const pageParam = new URLSearchParams(window.location.search).get('page')?.toLowerCase();

  if (path === '/download' || hash === '#/download' || pageParam === 'download') {
    return 'download';
  }
  if (path === '/p2p' || hash === '#/p2p' || pageParam === 'p2p') {
    return 'p2p';
  }
  return null;
}

function detectDownloadParam(): boolean {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return false;
  if (detectPageRoute() === 'download') return false;
  return new URLSearchParams(window.location.search).get('download')?.toLowerCase() === 'app';
}

function pushPageUrl(target: '/' | '/download' | '/p2p') {
  if (typeof window === 'undefined') return;
  try {
    if (window.location.protocol === 'file:') {
      window.location.hash = target === '/' ? '' : `#${target}`;
      return;
    }
    if (
      import.meta.env.BASE_URL === '/' &&
      (window.location.pathname !== target ||
        window.location.search !== '' ||
        window.location.hash !== '')
    ) {
      window.history.pushState(null, '', target);
    }
  } catch {
    window.location.hash = target === '/' ? '' : `#${target}`;
  }
}

function pushAdminUrl(target: '/' | '/admin' | '/admin/login') {
  if (typeof window === 'undefined') return;
  try {
    if (window.location.protocol === 'file:') {
      window.location.hash = target === '/' ? '' : `#${target}`;
      return;
    }
    if (
      window.location.pathname !== target ||
      window.location.search !== '' ||
      window.location.hash !== ''
    ) {
      window.history.pushState(null, '', target);
    }
  } catch {
    window.location.hash = target === '/' ? '' : `#${target}`;
  }
}

function AppInner() {
  const [page, setPage] = useState<Page>(() => detectPageRoute() ?? 'home');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(DEFAULT_SYMBOL);
  const [marketSearch, setMarketSearch] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authPrefill, setAuthPrefill] = useState<AuthPrefillState | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState<boolean>(() => detectDownloadParam());
  const [onRampMode, setOnRampMode] = useState<OnRampMode | null>(null);
  const [adminView, setAdminView] = useState<AdminView>(() => detectAdminRoute());
  const [localAdminSession, setLocalAdminSession] = useState<boolean>(() =>
    readLocalAdminSession(),
  );
  const { user, profile, signOut, isAdmin } = useAuth();
  const { getBalance } = useWallet();

  useEffect(() => {
    marketStore.ensureSymbols(FEED_SYMBOLS);
  }, []);

  const isLoggedIn = Boolean(user);
  const showingAdminConsole = adminView === 'console' && (localAdminSession || isAdmin);
  const showingAdminLogin =
    adminView === 'login' || (adminView === 'console' && !localAdminSession && !isAdmin);
  const localAdmin = localAdminSession && !isAdmin;

  const isLenisPage =
    !showingAdminConsole &&
    !showingAdminLogin &&
    (page === 'home' ||
      page === 'markets' ||
      page === 'assets' ||
      page === 'download' ||
      page === 'p2p');
  useLenisScroll(isLenisPage);

  const prevPageRef = useRef<Page>(page);
  useEffect(() => {
    if (prevPageRef.current !== page) {
      prevPageRef.current = page;
      scrollWindowTop(true);
    }
  }, [page]);

  useEffect(() => {
    const handleRouteSync = () => {
      setAdminView(detectAdminRoute());
      const urlPage = detectPageRoute();
      if (urlPage) {
        setPage(urlPage);
      } else {
        setPage((prev) => (prev === 'download' || prev === 'p2p' ? 'home' : prev));
      }
    };
    window.addEventListener('popstate', handleRouteSync);
    window.addEventListener('hashchange', handleRouteSync);
    return () => {
      window.removeEventListener('popstate', handleRouteSync);
      window.removeEventListener('hashchange', handleRouteSync);
    };
  }, []);

  useEffect(() => {
    if (showingAdminConsole) {
      document.title = 'Admin Console | Coinance';
    } else if (showingAdminLogin) {
      document.title = 'Admin Login | Coinance';
    } else if (page === 'download') {
      document.title = 'Download Coinance App | Coinance';
    } else if (page === 'p2p') {
      document.title = 'P2P INR Marketplace & Escrow | Coinance';
    } else {
      document.title = EXCHANGE_TITLE;
    }
  }, [showingAdminConsole, showingAdminLogin, page]);

  const handleSelectCoin = useCallback((coin: Coin) => {
    setSelectedSymbol(coin.symbol);
    setPage(coin.category === 'Futures' ? 'futures' : 'trade');
    if (detectPageRoute() !== null) {
      pushPageUrl('/');
    }
  }, []);

  const handleSwitchSymbol = useCallback((coin: Coin) => {
    setSelectedSymbol(coin.symbol);
  }, []);

  const navigate = useCallback((p: Page) => {
    setPage(p);
    if (p === 'download') {
      pushPageUrl('/download');
    } else if (p === 'p2p') {
      pushPageUrl('/p2p');
    } else if (detectPageRoute() !== null) {
      pushPageUrl('/');
    }
  }, []);

  useEffect(() => {
    const handleNavigateEvent = (event: Event) => {
      const detail = (event as CustomEvent<NavigateEventDetail | undefined>).detail;
      if (!detail) return;

      const requested = detail.mode ?? detail.page;
      let nextPage: Page | undefined;
      let nextSymbol = detail.symbol?.trim();

      switch (requested) {
        case 'spot':
          nextPage = 'trade';
          break;
        case 'forex':
          nextPage = 'trade';
          if (!nextSymbol) {
            nextSymbol = 'EURUSD';
          }
          break;
        case 'convert':
        case 'wallet':
          nextPage = 'assets';
          break;
        case 'home':
        case 'markets':
        case 'trade':
        case 'futures':
        case 'assets':
        case 'download':
        case 'p2p':
          nextPage = requested;
          break;
        default:
          break;
      }

      if (nextSymbol) {
        setSelectedSymbol(nextSymbol);
      }
      if (nextPage) {
        navigate(nextPage);
      }
      if (detail.openOnRamp) {
        setOnRampMode(detail.openOnRamp);
      }
    };

    window.addEventListener('coinance:navigate', handleNavigateEvent);
    return () => window.removeEventListener('coinance:navigate', handleNavigateEvent);
  }, [navigate]);

  const openAuth = useCallback(
    (mode: 'login' | 'signup' = 'login', prefill: AuthPrefillState | null = null) => {
      setOnRampMode(null);
      setFeeModalOpen(false);
      setDownloadOpen(false);
      setProfileOpen(false);
      setAuthMode(mode);
      if (prefill) {
        setAuthPrefill(prefill);
      }
      setAuthOpen(true);
    },
    [],
  );

  useEffect(() => {
    const handleOpenAuthEvent = (event: Event) => {
      const detail = (event as CustomEvent<OpenAuthEventDetail | undefined>).detail;
      const parsed = parseOpenAuthDetail(detail);
      openAuth(parsed.mode, parsed.prefill);
    };
    window.addEventListener('coinance:open-auth', handleOpenAuthEvent);
    return () => window.removeEventListener('coinance:open-auth', handleOpenAuthEvent);
  }, [openAuth]);

  useEffect(() => {
    const handleOpenProfileEvent = () => {
      if (user) {
        setOnRampMode(null);
        setFeeModalOpen(false);
        setDownloadOpen(false);
        setAuthOpen(false);
        setProfileOpen(true);
      } else {
        openAuth('login');
      }
    };
    window.addEventListener('coinance:open-profile', handleOpenProfileEvent);
    return () => window.removeEventListener('coinance:open-profile', handleOpenProfileEvent);
  }, [user, openAuth]);

  const handleNavAuthClick = useCallback(
    (mode?: 'login' | 'signup') => {
      openAuth(mode ?? 'login');
    },
    [openAuth],
  );

  const handleCloseAuth = useCallback(() => setAuthOpen(false), []);
  const handleOpenProfile = useCallback(() => setProfileOpen(true), []);
  const handleCloseProfile = useCallback(() => setProfileOpen(false), []);
  const handleOpenFees = useCallback(() => setFeeModalOpen(true), []);
  const handleCloseFees = useCallback(() => setFeeModalOpen(false), []);
  const handleOpenDownload = useCallback(() => {
    setOnRampMode(null);
    setFeeModalOpen(false);
    setAuthOpen(false);
    setProfileOpen(false);
    setDownloadOpen(true);
  }, []);
  const handleCloseDownload = useCallback(() => {
    setDownloadOpen(false);
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('download')) {
          url.searchParams.delete('download');
          const next = `${url.pathname}${url.search}${url.hash}`;
          window.history.replaceState(null, '', next || '/');
        }
      } catch {
        /* ignore URL cleanup errors */
      }
    }
  }, []);
  const handleCloseOnRamp = useCallback(() => setOnRampMode(null), []);
  const handleSignOut = useCallback(() => {
    void signOut();
  }, [signOut]);

  const openAdminLogin = useCallback(() => {
    setOnRampMode(null);
    setFeeModalOpen(false);
    setDownloadOpen(false);
    setProfileOpen(false);
    setAuthOpen(false);
    setAdminView('login');
    pushAdminUrl('/admin/login');
  }, []);

  const enterSupabaseAdmin = useCallback(() => {
    setAdminView('console');
    pushAdminUrl('/admin');
  }, []);

  const handleEnterAdminFromProfile = useCallback(() => {
    setProfileOpen(false);
    enterSupabaseAdmin();
  }, [enterSupabaseAdmin]);

  const handleLocalAdminSuccess = useCallback(() => {
    try {
      sessionStorage.setItem(LOCAL_ADMIN_SESSION_KEY, 'true');
    } catch {
      /* ignore storage errors */
    }
    setLocalAdminSession(true);
    setAdminView('console');
    pushAdminUrl('/admin');
  }, []);

  const exitAdmin = useCallback(() => {
    try {
      sessionStorage.removeItem(LOCAL_ADMIN_SESSION_KEY);
      sessionStorage.removeItem(LEGACY_LOCAL_ADMIN_SESSION_KEY);
    } catch {
      /* ignore storage errors */
    }
    setLocalAdminSession(false);
    setAdminView(null);
    pushAdminUrl('/');
  }, []);

  // Standalone Admin Console (Supabase admin or Local Demo Mode)
  if (showingAdminConsole) {
    return (
      <AdminProvider localAdmin={localAdmin}>
        <AdminLayout localAdmin={localAdmin} onExit={exitAdmin} />
      </AdminProvider>
    );
  }

  // Standalone Admin Login page
  if (showingAdminLogin) {
    return <AdminLoginPage onSuccess={handleLocalAdminSuccess} onBack={exitAdmin} />;
  }

  // Sync the futures wallet balance from Supabase into the FuturesContext.
  const futuresWalletBalance = user ? getBalance('USDT', 'futures') : 10_000;

  return (
    <FuturesProvider initialBalance={futuresWalletBalance}>
      <div className="min-h-screen bg-bg-base dark:bg-[#000000] text-white safe-top safe-left safe-right">
        <DesktopNav
          page={page}
          onNavigate={navigate}
          isLoggedIn={isLoggedIn}
          isAdmin={isAdmin}
          displayName={profile?.displayName}
          searchQuery={marketSearch}
          onSearchChange={setMarketSearch}
          onOpenOnRamp={setOnRampMode}
          onOpenFees={handleOpenFees}
          onOpenDownload={handleOpenDownload}
          onOpenP2pPage={() => navigate('p2p')}
          onAuthClick={handleNavAuthClick}
          onProfileClick={handleOpenProfile}
          onEnterAdmin={enterSupabaseAdmin}
          onSignOut={handleSignOut}
        />

        <main key={page} className="page-fade-in">
          {page === 'home' && (
            <HomePage
              onNavigate={navigate}
              onSelectCoin={handleSelectCoin}
              isLoggedIn={isLoggedIn}
              onAuthClick={handleNavAuthClick}
              onProfileClick={handleOpenProfile}
              onOpenFees={handleOpenFees}
              onOpenOnRamp={setOnRampMode}
              onOpenDownload={handleOpenDownload}
              onAdminLoginClick={openAdminLogin}
            />
          )}
          {page === 'markets' && (
            <MarketsPage
              onSelectCoin={handleSelectCoin}
              externalQuery={marketSearch}
            />
          )}
          {page === 'trade' && (
            <TradePage
              selectedSymbol={selectedSymbol}
              onSelectCoin={handleSwitchSymbol}
            />
          )}
          {page === 'futures' && (
            <FuturesPage
              selectedSymbol={selectedSymbol}
              onSelectCoin={handleSwitchSymbol}
            />
          )}
          {page === 'assets' && <AssetsPage />}
          {page === 'download' && (
            <DownloadPage onNavigate={navigate} onBack={() => navigate('home')} />
          )}
          {page === 'p2p' && <P2pPage />}
        </main>

        <BottomNav
          page={page}
          onNavigate={navigate}
          isLoggedIn={isLoggedIn}
          onAuthClick={handleNavAuthClick}
          onProfileClick={handleOpenProfile}
        />

        <AuthModal
          open={authOpen}
          initialMode={authMode}
          prefill={authPrefill}
          onClose={handleCloseAuth}
        />
        <FeeScheduleModal open={feeModalOpen} onClose={handleCloseFees} />
        <DownloadAppModal
          open={downloadOpen}
          onClose={handleCloseDownload}
          onOpenDownloadPage={() => {
            setDownloadOpen(false);
            navigate('download');
          }}
        />
        <CardBuyModal open={onRampMode === 'card'} onClose={handleCloseOnRamp} />
        <P2pModal open={onRampMode === 'p2p'} onClose={handleCloseOnRamp} />
        <BankTransferModal open={onRampMode === 'bank'} onClose={handleCloseOnRamp} />
        <ProfileDrawer
          open={profileOpen}
          onClose={handleCloseProfile}
          onEnterAdmin={handleEnterAdminFromProfile}
        />
      </div>
    </FuturesProvider>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <WalletProvider>
            <OrdersProvider>
              <AppInner />
            </OrdersProvider>
          </WalletProvider>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

export default App;
