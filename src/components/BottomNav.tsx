import { Home, LayoutDashboard, CandlestickChart, Coins, Wallet, User } from 'lucide-react';
import { motion } from 'framer-motion';
import type { Page } from '@/types';

interface BottomNavProps {
  page: Page;
  onNavigate: (p: Page) => void;
  isLoggedIn: boolean;
  onAuthClick: (mode?: 'login' | 'signup') => void;
  onProfileClick: () => void;
}

const ITEMS: { id: Page; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'markets', label: 'Markets', icon: LayoutDashboard },
  { id: 'trade', label: 'Trade', icon: CandlestickChart },
  { id: 'futures', label: 'Futures', icon: Coins },
  { id: 'assets', label: 'Assets', icon: Wallet },
];

export function BottomNav({ page, onNavigate, isLoggedIn, onAuthClick, onProfileClick }: BottomNavProps) {
  return (
    <nav className="glass-header fixed inset-x-0 bottom-0 z-40 border-b-0 border-t border-line/70 backdrop-blur-2xl md:hidden safe-bottom no-select">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent dark:via-white/15"
      />
      <div className="mx-auto flex h-16 max-w-md items-stretch justify-between px-2">
        {ITEMS.map((item) => {
          const active = page === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className="relative flex flex-1 flex-col items-center justify-center gap-1 py-1.5"
            >
              {active && (
                <motion.div
                  layoutId="bottom-nav-pill"
                  className="absolute top-0 h-1 w-8 rounded-b-full bg-brand shadow-[0_0_10px_rgba(251,85,119,0.65)]"
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                />
              )}
              <Icon
                className={`h-[22px] w-[22px] transition-colors ${
                  active ? 'text-brand drop-shadow-[0_0_8px_rgba(251,85,119,0.35)]' : 'text-muted'
                }`}
                strokeWidth={active ? 2.4 : 2}
              />
              <span
                className={`text-[10px] font-medium transition-colors ${
                  active ? 'font-semibold text-brand' : 'text-muted'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
        {/* Auth button */}
        <button
          onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick('login'))}
          className="relative flex flex-1 flex-col items-center justify-center gap-1 py-1.5"
        >
          {isLoggedIn ? (
            <div className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-400 text-[10px] font-bold text-onBrand shadow-[0_0_10px_rgba(251,85,119,0.35)]">
              <User className="h-3.5 w-3.5" />
            </div>
          ) : (
            <User className="h-[22px] w-[22px] text-muted" strokeWidth={2} />
          )}
          <span className="text-[10px] font-medium text-muted">{isLoggedIn ? 'Profile' : 'Login'}</span>
        </button>
      </div>
    </nav>
  );
}
