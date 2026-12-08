import { memo } from 'react';
import {
  Clock,
  FileCheck2,
  Gavel,
  Lock,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { TickerPrice } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { P2pWorkspace } from '@/components/onramp/P2pWorkspace';

interface P2pPageProps {
  prices?: Record<string, TickerPrice>;
}

const ESCROW_RULES = [
  {
    icon: Lock,
    title: 'Escrow Hold Protection',
    desc: 'Crypto is locked in Coinance Escrow before INR transfer begins.',
    accent: 'text-bull',
  },
  {
    icon: Clock,
    title: '15:00 Payment Window',
    desc: 'Complete UPI, IMPS, or Bank Transfer and submit your UTR before expiry.',
    accent: 'text-brand',
  },
  {
    icon: FileCheck2,
    title: 'KYC Name Match & Proof',
    desc: 'Pay only from an account matching your verified name; attach receipt + UTR.',
    accent: 'text-cyan',
  },
  {
    icon: Gavel,
    title: 'Formal Arbitration',
    desc: 'Freeze escrow anytime via Raise Dispute to generate an Arbitration Ticket.',
    accent: 'text-amber-400',
  },
] as const;

export const P2pPage = memo(function P2pPage({ prices }: P2pPageProps) {
  const { profile } = useAuth();
  const { getBalance } = useWallet();

  const fundingUsdt = getBalance('USDT', 'funding');
  const fundingBtc = getBalance('BTC', 'funding');
  const fundingEth = getBalance('ETH', 'funding');

  return (
    <div className="page-fade-in mx-auto max-w-[1440px] space-y-2.5 px-2 py-3 sm:px-4 lg:px-6">
      {/* Header & P2P Stats */}
      <section className="overflow-hidden rounded border border-line bg-bg-card dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex flex-col justify-between gap-3 p-3.5 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded border border-line bg-bg-elevate text-brand dark:border-[#22252C] dark:bg-[#1E2026]">
                <Users className="h-4 w-4" />
              </div>
              <h1 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                P2P INR Marketplace &amp; Escrow
              </h1>
              <span className="rounded-sm border border-bull/35 bg-bull/15 px-1.5 py-0.5 text-[10px] font-bold text-bull">
                0% Trading Fee
              </span>
              <span className="rounded-sm border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#1E2026]">
                KYC Tier {profile?.kycTier ?? 0}
              </span>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-muted">
              Buy and sell USDT, BTC, and ETH directly in INR via UPI, IMPS, and Bank Transfer with
              verified merchants, real-time 15-minute escrow protection, and formal dispute arbitration.
            </p>
          </div>

          {/* Header Stats Grid */}
          <div className="grid grid-cols-2 gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] sm:grid-cols-4">
            <div className="bg-bg-elevate px-3 py-2 dark:bg-[#0A0B0D]">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <TrendingUp className="h-3 w-3 text-bull" />
                24h INR Vol
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">₹14.8 Cr</div>
            </div>
            <div className="bg-bg-elevate px-3 py-2 dark:bg-[#0A0B0D]">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <ShieldCheck className="h-3 w-3 text-bull" />
                Verified Desks
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">99.2% Avg</div>
            </div>
            <div className="bg-bg-elevate px-3 py-2 dark:bg-[#0A0B0D]">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <Clock className="h-3 w-3 text-brand" />
                Avg Release
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">~3.2 min</div>
            </div>
            <div className="bg-bg-elevate px-3 py-2 dark:bg-[#0A0B0D]">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <Wallet className="h-3 w-3 text-cyan" />
                Funding Bal
              </div>
              <div className="tabular mt-0.5 truncate text-sm font-bold text-white">
                {fundingUsdt.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT
              </div>
              {(fundingBtc > 0 || fundingEth > 0) && (
                <div className="tabular text-[10px] text-muted">
                  {fundingBtc.toFixed(4)} BTC · {fundingEth.toFixed(4)} ETH
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* P2P Escrow Rules Strip */}
      <section
        aria-label="P2P Escrow Rules"
        className="grid gap-[1px] border border-line bg-line dark:border-[#22252C] dark:bg-[#22252C] sm:grid-cols-2 lg:grid-cols-4"
      >
        {ESCROW_RULES.map((rule) => {
          const Icon = rule.icon;
          return (
            <div
              key={rule.title}
              className="flex items-start gap-2.5 bg-bg-card p-3 dark:bg-[#121316]"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-line bg-bg-elevate dark:border-[#22252C] dark:bg-[#0A0B0D]">
                <Icon className={`h-3.5 w-3.5 ${rule.accent}`} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">{rule.title}</div>
                <p className="mt-0.5 text-[11px] leading-snug text-muted">{rule.desc}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Full P2P Trading & Escrow Workspace */}
      <section className="rounded border border-line bg-bg-card p-2.5 dark:border-[#22252C] dark:bg-[#0A0B0D] sm:p-3.5">
        <P2pWorkspace embedded prices={prices} />
      </section>
    </div>
  );
});
