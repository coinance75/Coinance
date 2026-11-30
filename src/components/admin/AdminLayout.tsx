import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  ArrowLeftRight,
  CandlestickChart,
  Calculator,
  FileSpreadsheet,
  Settings,
  ArrowLeft,
  LogOut,
  Shield,
  Sun,
  Moon,
  Menu,
  X,
} from 'lucide-react';
import type { AdminSection } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import { AdminOverview } from '@/components/admin/AdminOverview';
import { AdminUsers } from '@/components/admin/AdminUsers';
import { AdminTransactions } from '@/components/admin/AdminTransactions';
import { AdminOrders } from '@/components/admin/AdminOrders';
import { AdminAccounting } from '@/components/admin/AdminAccounting';
import { AdminInvoicesTax, type TaxSuiteSubTab } from '@/components/admin/AdminInvoicesTax';
import { AdminSettings } from '@/components/admin/AdminSettings';

const SECTIONS: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users & KYC', icon: Users },
  { id: 'transactions', label: 'Deposits & Withdrawals', icon: ArrowLeftRight },
  { id: 'orders', label: 'Order Book & Trades', icon: CandlestickChart },
  { id: 'accounting', label: 'Accounting & Ledger', icon: Calculator },
  { id: 'invoices_tax', label: 'Invoices, TDS & Tax', icon: FileSpreadsheet },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

interface AdminLayoutProps {
  onExit: () => void;
  localAdmin?: boolean;
}

export function AdminLayout({ onExit, localAdmin = false }: AdminLayoutProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [taxSubTab, setTaxSubTab] = useState<TaxSuiteSubTab>('tds');
  const { user, isAdmin, profile } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  const isLocalDemo = localAdmin || !user || !isAdmin;

  const navigateToTaxSuite = (subTab: TaxSuiteSubTab = 'tds') => {
    setTaxSubTab(subTab);
    setSection('invoices_tax');
  };

  const renderSection = () => {
    switch (section) {
      case 'overview':
        return <AdminOverview />;
      case 'users':
        return <AdminUsers />;
      case 'transactions':
        return <AdminTransactions />;
      case 'orders':
        return <AdminOrders />;
      case 'accounting':
        return <AdminAccounting onNavigateToTaxSuite={navigateToTaxSuite} />;
      case 'invoices_tax':
        return <AdminInvoicesTax initialSubTab={taxSubTab} />;
      case 'settings':
        return <AdminSettings />;
    }
  };

  return (
    <div className="min-h-screen bg-bg-base tabular-nums safe-top safe-bottom safe-left safe-right print:bg-white">
      {/* Top bar — frosted glass */}
      <header className="glass-header sticky top-0 z-30 backdrop-blur-2xl safe-top print:hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35"
        />
        <div className="flex h-14 items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-2 rounded-lg border border-line/80 bg-bg-card/60 px-3 py-1.5 text-sm font-medium text-muted transition-all hover:border-brand/40 hover:bg-bg-hover/80 hover:text-brand"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back to Exchange</span>
            </button>
            <CoinanceLogo size="sm" wordmarkSuffix="Admin" />
          </div>

          <div className="flex items-center gap-2">
            {/* Local Demo Mode pill */}
            {isLocalDemo && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan/35 bg-cyan/10 px-2.5 py-1 text-[11px] font-semibold text-cyan">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan" />
                <span className="hidden sm:inline">Local Demo Mode</span>
                <span className="sm:hidden">Demo</span>
              </span>
            )}

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line/80 bg-bg-card/60 text-muted transition-all hover:border-brand/40 hover:bg-bg-hover/80 hover:text-brand"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Admin badge */}
            <span
              data-force-white="true"
              className="hidden sm:flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white shadow-[0_0_10px_rgba(251,85,119,0.35)]"
            >
              <Shield className="h-3.5 w-3.5" />
              {isLocalDemo ? 'Demo Admin' : (profile?.displayName ?? 'Admin')}
            </span>

            {/* Sign Out / Exit Admin */}
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-1.5 rounded-lg border border-line/80 bg-bg-card/60 px-2.5 py-1.5 text-xs font-medium text-muted transition-all hover:border-bear/40 hover:bg-bear/10 hover:text-bear"
              aria-label="Exit Admin"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{isLocalDemo ? 'Sign Out' : 'Exit Admin'}</span>
            </button>

            {/* Mobile nav toggle */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="rounded-lg border border-line/80 bg-bg-card/60 p-1.5 text-muted transition-colors hover:bg-bg-hover/80 hover:text-brand lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar — desktop, frosted glass */}
        <aside className="glass-panel-elevated sticky top-14 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 border-y-0 border-l-0 backdrop-blur-2xl safe-left lg:block print:hidden">
          <nav className="flex flex-col gap-1 p-3">
            {SECTIONS.map((s) => {
              const active = section === s.id;
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  onClick={() => setSection(s.id)}
                  className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? 'bg-brand/12 text-brand shadow-[inset_0_0_0_1px_rgba(251,85,119,0.24)]'
                      : 'text-muted hover:bg-bg-hover/70 hover:text-brand'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="admin-sidebar-active"
                      className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand shadow-[0_0_8px_rgba(251,85,119,0.6)]"
                    />
                  )}
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Sidebar — mobile drawer, frosted glass */}
        <AnimatePresence>
          {mobileNavOpen && (
            <div className="fixed inset-0 z-40 lg:hidden print:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                onClick={() => setMobileNavOpen(false)}
              />
              <motion.aside
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                className="glass-panel-elevated border-y-0 border-l-0 absolute inset-y-0 left-0 w-60 pt-14 backdrop-blur-2xl safe-left"
              >
                <nav className="flex flex-col gap-1 p-3">
                  {SECTIONS.map((s) => {
                    const active = section === s.id;
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          setSection(s.id);
                          setMobileNavOpen(false);
                        }}
                        className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                          active
                            ? 'bg-brand/12 text-brand shadow-[inset_0_0_0_1px_rgba(251,85,119,0.24)]'
                            : 'text-muted hover:bg-bg-hover/70 hover:text-brand'
                        }`}
                      >
                        {active && (
                          <div className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand shadow-[0_0_8px_rgba(251,85,119,0.6)]" />
                        )}
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        <span className="truncate">{s.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main content */}
        <main className="min-w-0 flex-1 p-4 pb-nav lg:p-6 safe-right safe-bottom print:p-0">
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {renderSection()}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
