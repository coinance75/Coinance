import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { Coin, OnRampMode, Page } from '@/types';
import { DesktopNav } from '@/components/DesktopNav';
import { BottomNav } from '@/components/BottomNav';
import { HomePage } from '@/pages/HomePage';
import { MarketsPage } from '@/pages/MarketsPage';
import { TradePage } from '@/pages/TradePage';
import { FuturesPage } from '@/pages/FuturesPage';
import { AssetsPage } from '@/pages/AssetsPage';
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
import { useLiveFeed } from '@/hooks/useLiveFeed';
import { COINS } from '@/data/coins';

const FEED_SYMBOLS = COINS.map((c) => c.symbol);
const DEFAULT_SYMBOL = 'BTCUSDT';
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

function detectDownloadParam(): boolean {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return false;
  return new URLSearchParams(window.location.search).get('download')?.toLowerCase() === 'app';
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
  const [page, setPage] = useState<Page>('home');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(DEFAULT_SYMBOL);
  const [marketSearch, setMarketSearch] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [profileOpen, setProfileOpen] = useState(false);
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState<boolean>(() => detectDownloadParam());
  const [onRampMode, setOnRampMode] = useState<OnRampMode | null>(null);
  const [adminView, setAdminView] = useState<AdminView>(() => detectAdminRoute());
  const [localAdminSession, setLocalAdminSession] = useState<boolean>(() =>
    readLocalAdminSession(),
  );
  const { prices, source } = useLiveFeed(FEED_SYMBOLS);
  const { user, profile, signOut, isAdmin } = useAuth();
  const { getBalance } = useWallet();

  const isLoggedIn = Boolean(user);
  const showingAdminConsole = adminView === 'console' && (localAdminSession || isAdmin);
  const showingAdminLogin =
    adminView === 'login' || (adminView === 'console' && !localAdminSession && !isAdmin);
  const localAdmin = localAdminSession && !isAdmin;

  useEffect(() => {
    const handleRouteSync = () => {
      setAdminView(detectAdminRoute());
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
    } else {
      document.title = EXCHANGE_TITLE;
    }
  }, [showingAdminConsole, showingAdminLogin]);

  const handleSelectCoin = useCallback((coin: Coin) => {
    setSelectedSymbol(coin.symbol);
    setPage(coin.category === 'Futures' ? 'futures' : 'trade');
  }, []);

  const handleSwitchSymbol = useCallback((coin: Coin) => {
    setSelectedSymbol(coin.symbol);
  }, []);

  const navigate = useCallback((p: Page) => setPage(p), []);

  const openAuth = useCallback((mode: 'login' | 'signup' = 'login') => {
    setOnRampMode(null);
    setFeeModalOpen(false);
    setDownloadOpen(false);
    setProfileOpen(false);
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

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
      <div className="min-h-screen bg-bg-base text-white safe-top safe-left safe-right glass-mesh-bg">
        <DesktopNav
          page={page}
          onNavigate={navigate}
          isLoggedIn={isLoggedIn}
          isAdmin={isAdmin}
          displayName={profile?.displayName}
          searchQuery={marketSearch}
          feedSource={source}
          onSearchChange={setMarketSearch}
          onOpenOnRamp={setOnRampMode}
          onOpenFees={handleOpenFees}
          onOpenDownload={handleOpenDownload}
          onAuthClick={handleNavAuthClick}
          onProfileClick={handleOpenProfile}
          onEnterAdmin={enterSupabaseAdmin}
          onSignOut={handleSignOut}
        />

        <main key={page} className="page-fade-in">
          {page === 'home' && (
            <HomePage
              prices={prices}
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
              prices={prices}
              onSelectCoin={handleSelectCoin}
              externalQuery={marketSearch}
            />
          )}
          {page === 'trade' && (
            <TradePage
              selectedSymbol={selectedSymbol}
              prices={prices}
              onSelectCoin={handleSwitchSymbol}
            />
          )}
          {page === 'futures' && (
            <FuturesPage
              selectedSymbol={selectedSymbol}
              prices={prices}
              onSelectCoin={handleSwitchSymbol}
            />
          )}
          {page === 'assets' && <AssetsPage prices={prices} />}
        </main>

        <BottomNav
          page={page}
          onNavigate={navigate}
          isLoggedIn={isLoggedIn}
          onAuthClick={handleNavAuthClick}
          onProfileClick={handleOpenProfile}
        />

        <AuthModal open={authOpen} initialMode={authMode} onClose={handleCloseAuth} />
        <FeeScheduleModal open={feeModalOpen} onClose={handleCloseFees} />
        <DownloadAppModal open={downloadOpen} onClose={handleCloseDownload} />
        <CardBuyModal open={onRampMode === 'card'} onClose={handleCloseOnRamp} prices={prices} />
        <P2pModal open={onRampMode === 'p2p'} onClose={handleCloseOnRamp} prices={prices} />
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
    <ThemeProvider>
      <AuthProvider>
        <WalletProvider>
          <OrdersProvider>
            <AppInner />
          </OrdersProvider>
        </WalletProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
