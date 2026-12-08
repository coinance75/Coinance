import { memo } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  CandlestickChart,
  Globe2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type WorkspaceModeId = 'spot' | 'futures' | 'forex' | 'p2p' | 'convert' | 'wallet';

export interface WorkspaceModeItem {
  id: WorkspaceModeId;
  label: string;
  badge?: string;
}

export interface WorkspaceModeBarProps {
  active: WorkspaceModeId;
  onSelect: (mode: WorkspaceModeId) => void;
  layoutId?: string;
  compact?: boolean;
  modes?: WorkspaceModeItem[];
  className?: string;
}

const DEFAULT_MODES: WorkspaceModeItem[] = [
  { id: 'spot', label: 'Spot' },
  { id: 'futures', label: 'Futures', badge: 'Perp' },
  { id: 'forex', label: 'Forex', badge: '24/5' },
  { id: 'p2p', label: 'P2P', badge: '0% Fee' },
  { id: 'convert', label: 'Convert' },
  { id: 'wallet', label: 'Wallet' },
];

const MODE_ICONS: Record<WorkspaceModeId, LucideIcon> = {
  spot: CandlestickChart,
  futures: TrendingUp,
  forex: Globe2,
  p2p: Users,
  convert: ArrowLeftRight,
  wallet: Wallet,
};

export const WorkspaceModeBar = memo(function WorkspaceModeBar({
  active,
  onSelect,
  layoutId = 'workspace-mode-bar',
  compact = false,
  modes = DEFAULT_MODES,
  className = '',
}: WorkspaceModeBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Trading workspace modes"
      className={`relative flex w-full items-center overflow-x-auto no-scrollbar rounded-2xl border border-line bg-bg-elevate/95 p-1 shadow-[0_1px_2px_rgba(10,11,13,0.04)] dark:border-[#22252C] dark:bg-[#121316] dark:shadow-none ${className}`}
    >
      <div className="flex min-w-max items-center gap-1">
        {modes.map((mode) => {
          const isActive = active === mode.id;
          const Icon = MODE_ICONS[mode.id];

          return (
            <motion.button
              key={mode.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              whileTap={{ scale: 0.97 }}
              onClick={() => onSelect(mode.id)}
              className={`relative flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-medium transition-colors no-select focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                compact
                  ? 'min-h-[44px] md:min-h-[34px] px-3 text-xs'
                  : 'min-h-[44px] md:min-h-[34px] px-3.5 text-[13px]'
              } ${
                isActive
                  ? 'text-[#0A0B0D] dark:text-[#FFFFFF]'
                  : 'text-muted hover:text-[#0A0B0D] dark:hover:text-[#FFFFFF]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl bg-white shadow-[0_1px_3px_rgba(10,11,13,0.09),0_0_0_1px_rgba(10,11,13,0.05)] dark:bg-[#1E2128] dark:shadow-[0_2px_10px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.07)]"
                />
              )}

              <span className="relative z-10 flex items-center gap-1.5 whitespace-nowrap">
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                    isActive
                      ? 'text-[#0A0B0D] dark:text-[#B8FF00]'
                      : 'text-muted'
                  }`}
                  strokeWidth={isActive ? 2.25 : 1.85}
                />
                <span className={isActive ? 'font-semibold tracking-[-0.01em]' : 'font-medium'}>
                  {mode.label}
                </span>
                {mode.badge && !compact && (
                  <span
                    className={`rounded-md px-1.5 py-[1px] text-[10px] font-semibold leading-tight tracking-tight transition-colors ${
                      isActive
                        ? 'bg-[#0A0B0D]/[0.07] text-[#0A0B0D] dark:bg-[#B8FF00]/15 dark:text-[#B8FF00]'
                        : 'bg-bg-hover/80 text-muted dark:bg-[#22252C] dark:text-[#8E929E]'
                    }`}
                  >
                    {mode.badge}
                  </span>
                )}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
});

export default WorkspaceModeBar;
