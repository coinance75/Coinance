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
    <div className="page-fade-in mx-auto max-w-7xl space-y-4 px-3 py-4 sm:px-6 lg:px-8">
      {/* Header & P2P Stats */}
      <section className="okx-panel relative overflow-hidden rounded-2xl p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
        />

        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand/35 bg-brand/10 text-brand">
                <Users className="h-5 w-5" />
              </div>
              <h1 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                P2P INR Marketplace &amp; Escrow
              </h1>
              <span className="rounded-md border border-bull/30 bg-bull/10 px-2 py-0.5 text-[11px] font-bold text-bull">
                0% Trading Fee
              </span>
              <span className="rounded-md border border-line bg-bg-elevate px-2 py-0.5 text-[11px] font-semibold text-muted">
                KYC Tier {profile?.kycTier ?? 0}
              </span>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-muted">
              Buy and sell USDT, BTC, and ETH directly in INR via UPI, IMPS, and Bank Transfer with
              verified merchants, real-time 15-minute escrow protection, and formal dispute arbitration.
            </p>
          </div>

          {/* Header Stats Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-bg-elevate px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <TrendingUp className="h-3 w-3 text-bull" />
                24h INR Vol
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">₹14.8 Cr</div>
            </div>
            <div className="rounded-xl border border-line bg-bg-elevate px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <ShieldCheck className="h-3 w-3 text-bull" />
                Verified Desks
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">99.2% Avg</div>
            </div>
            <div className="rounded-xl border border-line bg-bg-elevate px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                <Clock className="h-3 w-3 text-brand" />
                Avg Release
              </div>
              <div className="tabular mt-0.5 text-sm font-bold text-white">~3.2 min</div>
            </div>
            <div className="rounded-xl border border-line bg-bg-elevate px-3 py-2">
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
      <section aria-label="P2P Escrow Rules" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {ESCROW_RULES.map((rule) => {
          const Icon = rule.icon;
          return (
            <div
              key={rule.title}
              className="okx-panel flex items-start gap-2.5 rounded-xl p-3"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-elevate">
                <Icon className={`h-4 w-4 ${rule.accent}`} />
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
      <section className="okx-panel rounded-2xl p-3.5 sm:p-5">
        <P2pWorkspace embedded prices={prices} />
      </section>
    </div>
  );
});
