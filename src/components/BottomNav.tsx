import { Home, LayoutDashboard, CandlestickChart, Coins, Wallet, User } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { Page } from '@/types';
import { SPRING_APPLE } from '@/motion/tokens';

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

export function BottomNav({
  page,
  onNavigate,
  isLoggedIn,
  onAuthClick,
  onProfileClick,
}: BottomNavProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <nav
      aria-label="Mobile navigation"
      className="apple-glass-nav fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/85 dark:border-[#22252C] dark:bg-[#0A0B0D]/85 md:hidden safe-bottom no-select"
    >
      <div className="mx-auto flex h-[68px] max-w-md items-stretch justify-between px-2 py-1">
        {ITEMS.map((item) => {
          const active = page === item.id;
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.94 }}
              transition={SPRING_APPLE}
              className="relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {active && (
                <motion.div
                  layoutId="bottom-nav-pill"
                  aria-hidden="true"
                  transition={shouldReduceMotion ? { duration: 0.01 } : SPRING_APPLE}
                  className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-bg-hover/90 dark:bg-[#17191E]"
                >
                  <span className="mx-auto block h-[2.5px] w-7 rounded-b-full bg-brand dark:bg-[#B8FF00]" />
                </motion.div>
              )}
              <Icon
                className={`relative z-10 h-[21px] w-[21px] transition-colors ${
                  active ? 'text-brand dark:text-[#FFFFFF]' : 'text-muted'
                }`}
                strokeWidth={active ? 2.4 : 2}
              />
              <span
                className={`relative z-10 text-[10px] font-medium transition-colors ${
                  active ? 'font-semibold text-brand dark:text-[#FFFFFF]' : 'text-muted'
                }`}
              >
                {item.label}
              </span>
            </motion.button>
          );
        })}

        {/* Auth / Profile button */}
        <motion.button
          type="button"
          onClick={() => (isLoggedIn ? onProfileClick() : onAuthClick('login'))}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.94 }}
          transition={SPRING_APPLE}
          className="relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {isLoggedIn ? (
            <div className="relative z-10 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-brand text-[10px] font-bold text-onBrand">
              <User className="h-3.5 w-3.5" />
            </div>
          ) : (
            <User className="relative z-10 h-[21px] w-[21px] text-muted" strokeWidth={2} />
          )}
          <span className="relative z-10 text-[10px] font-medium text-muted">
            {isLoggedIn ? 'Profile' : 'Login'}
          </span>
        </motion.button>
      </div>
    </nav>
  );
}
