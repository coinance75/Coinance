import { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import {
  Eye,
  EyeOff,
  Search,
  Download,
  ArrowUp,
  ArrowLeftRight,
  RefreshCw,
  Wallet,
  TrendingUp,
  Coins,
  PiggyBank,
  ArrowDownCircle,
  ArrowUpCircle,
  History,
  ShieldAlert,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import type { CurrencyDisplay, TickerPrice, TxStatus, TxType, WalletType } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { CoinIcon } from '@/components/CoinIcon';
import { DepositModal } from '@/components/wallet/DepositModal';
import { WithdrawModal } from '@/components/wallet/WithdrawModal';
import { TransferModal } from '@/components/wallet/TransferModal';
import { PortfolioAnalytics } from '@/components/wallet/PortfolioAnalytics';
import { WorkspaceModeBar, type WorkspaceModeId } from '@/components/WorkspaceModeBar';
import { SkeletonCard, SkeletonRow } from '@/motion/MotionPrimitives';
import { PRESS_TAP } from '@/motion/tokens';
import { useMarketPricesMap } from '@/hooks/useMarketStore';

interface AssetsPageProps {
  prices?: Record<string, TickerPrice>;
}

const WALLET_META: Record<
  WalletType,
  { label: string; shortLabel: string; icon: typeof Wallet; desc: string; barClass: string }
> = {
  funding: {
    label: 'Funding Wallet',
    shortLabel: 'Funding',
    icon: PiggyBank,
    desc: 'Deposits, fiat on-ramp & withdrawals',
    barClass: 'bg-brand',
  },
  spot: {
    label: 'Spot Wallet',
    shortLabel: 'Spot',
    icon: Coins,
    desc: 'Spot orderbook & instant swaps',
    barClass: 'bg-bull',
  },
  futures: {
    label: 'Futures Wallet',
    shortLabel: 'Futures',
    icon: TrendingUp,
    desc: 'Cross & isolated perpetual margin',
    barClass: 'bg-cyan',
  },
};

const CURRENCIES: CurrencyDisplay[] = ['USDT', 'USD', 'INR'];
const CURRENCY_SYMBOLS: Record<CurrencyDisplay, string> = { USDT: 'USDT', USD: '$', INR: '₹' };

const TX_BADGES: Record<TxStatus, { classes: string; dot: string }> = {
  completed: {
    classes: 'border border-bull/30 bg-bull/10 text-bull',
    dot: 'bg-bull',
  },
  pending: {
    classes: 'border border-brand/30 bg-brand/10 text-brand',
    dot: 'bg-brand animate-pulse',
  },
  rejected: {
    classes: 'border border-bear/30 bg-bear/10 text-bear',
    dot: 'bg-bear',
  },
};

const TX_TYPE_META: Record<
  TxType,
  { label: string; icon: typeof ArrowDownCircle; iconWrap: string; badge: string }
> = {
  deposit: {
    label: 'Deposit',
    icon: ArrowDownCircle,
    iconWrap: 'border-bull/25 bg-bull/10 text-bull',
    badge: 'border-bull/25 bg-bull/10 text-bull',
  },
  withdraw: {
    label: 'Withdraw',
    icon: ArrowUpCircle,
    iconWrap: 'border-bear/25 bg-bear/10 text-bear',
    badge: 'border-bear/25 bg-bear/10 text-bear',
  },
  transfer: {
    label: 'Transfer',
    icon: ArrowLeftRight,
    iconWrap: 'border-brand/25 bg-brand/10 text-brand',
    badge: 'border-brand/25 bg-brand/10 text-brand',
  },
};

function assetUnitPriceUsdt(
  asset: string,
  marketPrices: Map<string, TickerPrice>,
  prices?: Record<string, TickerPrice>,
): number {
  if (asset === 'USDT') return 1;
  const sym = `${asset}USDT`;
  return (
    marketPrices.get(sym)?.price ??
    prices?.[sym]?.price ??
    COIN_BY_SYMBOL[sym]?.price ??
    0
  );
}

function assetChangePct24h(
  asset: string,
  marketPrices: Map<string, TickerPrice>,
  prices?: Record<string, TickerPrice>,
): number {
  if (asset === 'USDT') return 0;
  const sym = `${asset}USDT`;
  return (
    marketPrices.get(sym)?.changePct24h ??
    prices?.[sym]?.changePct24h ??
    COIN_BY_SYMBOL[sym]?.changePct24h ??
    0
  );
}

export function AssetsPage({ prices }: AssetsPageProps) {
  const { user, profile, effectiveKycTier, whitelistEnabled, antiPhishingCode } = useAuth();
  const { wallets, transactions, getBalance, getLocked, convert, loading } = useWallet();
  const marketPrices = useMarketPricesMap();
  const [hideBalance, setHideBalance] = useState(false);
  const [currency, setCurrency] = useState<CurrencyDisplay>('USDT');
  const [query, setQuery] = useState('');
  const [hideZero, setHideZero] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositAsset, setDepositAsset] = useState('USDT');
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAsset, setWithdrawAsset] = useState('USDT');
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferAsset, setTransferAsset] = useState('USDT');
  const [transferFrom, setTransferFrom] = useState<WalletType>('funding');
  const [transferTo, setTransferTo] = useState<WalletType>('spot');

  const portfolioStats = useMemo(() => {
    const totals: Record<WalletType, number> = { funding: 0, spot: 0, futures: 0 };
    let totalLockedUsdt = 0;
    let totalDeltaUsdt = 0;

    for (const w of wallets) {
      const unitPrice = assetUnitPriceUsdt(w.asset, marketPrices, prices);
      const val = (w.balance + w.locked) * unitPrice;
      totals[w.walletType] += val;
      totalLockedUsdt += w.locked * unitPrice;

      const pct = assetChangePct24h(w.asset, marketPrices, prices);
      if (pct !== 0 && val > 0) {
        const prevVal = val / (1 + pct / 100);
        totalDeltaUsdt += val - prevVal;
      }
    }

    const totalUsdt = totals.funding + totals.spot + totals.futures;
    const deltaPct = totalUsdt > 0 ? (totalDeltaUsdt / totalUsdt) * 100 : 0;

    return {
      totals,
      totalUsdt,
      totalLockedUsdt,
      totalDeltaUsdt,
      deltaPct,
    };
  }, [wallets, marketPrices, prices]);

  const liveWalletTotals = portfolioStats.totals;
  const liveTotalUsdt = portfolioStats.totalUsdt;

  const assetBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of wallets) {
      map.set(w.asset, (map.get(w.asset) ?? 0) + w.balance + w.locked);
    }
    let list = Array.from(map.entries()).map(([asset, total]) => ({
      asset,
      total,
      usdtValue: total * assetUnitPriceUsdt(asset, marketPrices, prices),
      changePct24h: assetChangePct24h(asset, marketPrices, prices),
    }));
    if (hideZero) list = list.filter((r) => r.total > 0);
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((r) => r.asset.toLowerCase().includes(q));
    return list.sort((a, b) => b.usdtValue - a.usdtValue);
  }, [wallets, marketPrices, prices, hideZero, query]);

  const fmt = (usdt: number): string => {
    const v = convert(usdt, currency);
    if (hideBalance) return '****';
    if (currency === 'INR') return `${CURRENCY_SYMBOLS.INR}${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    if (currency === 'USD') return `${CURRENCY_SYMBOLS.USD}${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    return `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT`;
  };

  const fmtSigned = (usdt: number): string => {
    if (hideBalance) return '****';
    const prefix = usdt >= 0 ? '+' : '-';
    const abs = Math.abs(usdt);
    const v = convert(abs, currency);
    if (currency === 'INR') return `${prefix}${CURRENCY_SYMBOLS.INR}${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    if (currency === 'USD') return `${prefix}${CURRENCY_SYMBOLS.USD}${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    return `${prefix}${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT`;
  };

  const openDeposit = (asset = 'USDT') => {
    setDepositAsset(asset);
    setDepositOpen(true);
  };

  const openWithdraw = (asset = 'USDT') => {
    setWithdrawAsset(asset);
    setWithdrawOpen(true);
  };

  const openTransfer = (from: WalletType, to: WalletType, asset = 'USDT') => {
    setTransferAsset(asset);
    setTransferFrom(from);
    setTransferTo(to);
    setTransferOpen(true);
  };

  const openProfileSecurity = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('coinance:open-profile'));
    }
  };

  const handleWorkspaceSelect = useCallback((mode: WorkspaceModeId) => {
    if (mode === 'wallet') return;
    const routeMap: Record<Exclude<WorkspaceModeId, 'wallet'>, { page: string; mode: WorkspaceModeId }> = {
      spot: { page: 'trade', mode: 'spot' },
      futures: { page: 'futures', mode: 'futures' },
      forex: { page: 'trade', mode: 'forex' },
      p2p: { page: 'p2p', mode: 'p2p' },
      convert: { page: 'trade', mode: 'convert' },
    };
    const detail = routeMap[mode];
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('coinance:navigate', { detail }));
    }
  }, []);

  const handleConvert = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('coinance:navigate', { detail: { page: 'trade', mode: 'convert' } }),
      );
    }
  }, []);

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-md flex-col items-center justify-center px-6 pb-nav text-center">
        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="w-full rounded-3xl" innerClassName="rounded-3xl">
          <div className="okx-panel-elevated relative w-full overflow-hidden rounded-3xl p-8 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-bg-input text-brand dark:border-[#22252C] dark:bg-[#1E2026] dark:text-lime">
              <Wallet className="h-7 w-7" />
            </div>
            <h1 className="font-display mt-5 text-2xl font-bold tracking-tight text-white">Assets &amp; Wallet</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Log in to view your segregated balances, deposit, withdraw, and transfer funds between wallets.
            </p>
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={openProfileSecurity}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400"
            >
              <ShieldCheck className="h-4 w-4" />
              Log In to Manage KYC &amp; Security
            </motion.button>
          </div>
        </Glass3DTilt>
      </div>
    );
  }

  const pnlUp = portfolioStats.totalDeltaUsdt >= 0;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-nav pt-4 md:px-6 md:pt-6">
      <WorkspaceModeBar active="wallet" onSelect={handleWorkspaceSelect} className="mb-4" />

      {/* Page header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-white md:text-2xl">
            Assets &amp; Wallet
          </h1>
          <p className="mt-0.5 hidden text-xs text-muted md:block">
            Unified custody across Funding, Spot &amp; 125x Perpetual Margin
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-bull/30 bg-bull/10 px-2.5 py-1 text-[11px] font-semibold text-bull sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" /> Segregated Custody
          </span>
          {profile && (
            <span className="rounded-full border border-line bg-bg-card px-3 py-1 text-xs font-medium text-muted dark:border-[#22252C] dark:bg-[#121316]">
              {profile.displayName ?? profile.email}
            </span>
          )}
        </div>
      </div>

      {/* Security & KYC Tier Banner */}
      <section
        aria-label="Security and KYC status"
        className="mb-4 flex flex-col gap-3 rounded-2xl border border-line bg-bg-card px-4 py-3 dark:border-[#22252C] dark:bg-[#121316] sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          {effectiveKycTier >= 2 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-bull/30 bg-bull/10 px-2.5 py-1 text-xs font-semibold text-bull">
              <ShieldCheck className="h-3.5 w-3.5" />
              Tier 2 Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-500 dark:text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Tier 1 Basic · Withdrawals Locked until Verified KYC
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              whitelistEnabled
                ? 'border-bull/30 bg-bull/10 text-bull'
                : 'border-line bg-bg-elevate text-muted'
            }`}
          >
            <Lock className="h-3 w-3" />
            Withdrawal Whitelist: {whitelistEnabled ? 'Enabled' : 'Off'}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              antiPhishingCode
                ? 'border-cyan/30 bg-cyan/10 text-cyan'
                : 'border-line bg-bg-elevate text-muted'
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            {antiPhishingCode ? `Anti-Phishing: ${antiPhishingCode}` : 'Anti-Phishing: Not Set'}
          </span>
        </div>

        <motion.button
          type="button"
          whileTap={PRESS_TAP}
          onClick={openProfileSecurity}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 sm:min-h-[36px] sm:py-1.5"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Manage KYC &amp; Security
        </motion.button>
      </section>

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading portfolio assets">
          <SkeletonCard className="min-h-[220px]" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <SkeletonCard className="min-h-[250px] lg:col-span-5" />
            <SkeletonCard className="min-h-[250px] lg:col-span-7" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="okx-panel-elevated rounded-2xl p-4 dark:border-[#22252C] dark:bg-[#121316]">
            <SkeletonRow columns={4} />
            <SkeletonRow columns={4} />
            <SkeletonRow columns={4} />
            <SkeletonRow columns={4} />
            <SkeletonRow columns={4} />
          </div>
        </div>
      ) : (
        <>
          {/* 3D Institutional Portfolio Hero Card */}
          <Glass3DTilt maxTilt={7} scaleOnHover={1.015} glare className="rounded-3xl" innerClassName="rounded-3xl">
            <motion.section
              data-force-white="true"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="glass-card-dark relative overflow-hidden rounded-3xl border border-[#22252C] bg-[#121316] p-5 text-white md:p-7"
            >
              {/* Architectural grid */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.05]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
                  backgroundSize: '26px 26px',
                }}
              />

              <div className="relative z-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
                      Total Estimated Balance
                    </span>
                    <span className="rounded-full border border-lime/35 bg-lime/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-lime">
                      Portfolio
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Currency selector */}
                    <div className="flex items-center rounded-xl border border-[#22252C] bg-[#0A0B0D] p-0.5">
                      {CURRENCIES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCurrency(c)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                            currency === c
                              ? 'bg-white text-black'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHideBalance((h) => !h)}
                      aria-label={hideBalance ? 'Show balances' : 'Hide balances'}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white/75 transition-colors hover:border-brand/50 hover:text-white"
                    >
                      {hideBalance ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline gap-3">
                  <div className="font-display tabular text-3xl font-bold tracking-tight text-white md:text-4xl">
                    {fmt(liveTotalUsdt)}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`tabular inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        pnlUp
                          ? 'border-bull/30 bg-bull/15 text-bull'
                          : 'border-bear/30 bg-bear/15 text-bear'
                      }`}
                    >
                      24h Est. {fmtSigned(portfolioStats.totalDeltaUsdt)} ({pnlUp ? '+' : ''}
                      {portfolioStats.deltaPct.toFixed(2)}%)
                    </span>

                    {portfolioStats.totalLockedUsdt > 0 && (
                      <span className="tabular inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-white/80">
                        <Lock className="h-3 w-3 text-brand" />
                        In Orders: {fmt(portfolioStats.totalLockedUsdt)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Segmented Wallet Allocation Bar */}
                <div className="mt-5">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
                    {(Object.keys(WALLET_META) as WalletType[]).map((type) => {
                      const pct = liveTotalUsdt > 0 ? (liveWalletTotals[type] / liveTotalUsdt) * 100 : 0;
                      if (pct <= 0) return null;
                      return (
                        <div
                          key={type}
                          style={{ width: `${pct}%` }}
                          className={`${WALLET_META[type].barClass} transition-all duration-300`}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-white/70">
                    {(Object.keys(WALLET_META) as WalletType[]).map((type) => {
                      const pct = liveTotalUsdt > 0 ? (liveWalletTotals[type] / liveTotalUsdt) * 100 : 0;
                      return (
                        <span key={type} className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${WALLET_META[type].barClass}`} />
                          <span>{WALLET_META[type].shortLabel}</span>
                          <span className="tabular font-semibold text-white">
                            {hideBalance ? '**%' : `${pct.toFixed(1)}%`}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={() => openDeposit('USDT')}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-bull py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-bullDim"
                  >
                    <Download className="h-4 w-4" /> Deposit
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={() => openWithdraw('USDT')}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-bear py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-bearDim"
                  >
                    <ArrowUp className="h-4 w-4" /> Withdraw
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={() => openTransfer('funding', 'spot')}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#22252C] bg-[#1E2026] py-2.5 text-sm font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#262930]"
                  >
                    <ArrowLeftRight className="h-4 w-4 text-lime" /> Transfer
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={PRESS_TAP}
                    onClick={handleConvert}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#22252C] bg-[#1E2026] py-2.5 text-sm font-semibold text-white transition-colors hover:border-lime/40 hover:bg-[#262930]"
                  >
                    <RefreshCw className="h-4 w-4 text-lime" /> Convert
                  </motion.button>
                </div>
              </div>
            </motion.section>
          </Glass3DTilt>

          {/* Interactive Portfolio Allocation Donut & Scrubbable PnL Curve */}
          <PortfolioAnalytics
            assets={assetBreakdown}
            totalUsdt={liveTotalUsdt}
            totalDeltaUsdt={portfolioStats.totalDeltaUsdt}
            currencySymbol={CURRENCY_SYMBOLS[currency]}
            convertAmount={(u) => convert(u, currency)}
            hideBalance={hideBalance}
            className="mt-4"
          />

          {/* Wallet breakdown cards */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {(Object.keys(WALLET_META) as WalletType[]).map((type) => {
              const meta = WALLET_META[type];
              const Icon = meta.icon;
              const total = liveWalletTotals[type] ?? 0;
              const sharePct = liveTotalUsdt > 0 ? (total / liveTotalUsdt) * 100 : 0;
              return (
                <Glass3DTilt
                  key={type}
                  maxTilt={5}
                  scaleOnHover={1.015}
                  glare
                  className="rounded-2xl"
                  innerClassName="h-full rounded-2xl"
                >
                  <div className="okx-panel group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl p-4 transition-colors hover:border-brand/45 dark:border-[#22252C] dark:bg-[#121316]">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-input text-brand dark:border-[#22252C] dark:bg-[#1E2026] dark:text-lime">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-white">{meta.label}</div>
                            <div className="text-[11px] text-muted">{meta.desc}</div>
                          </div>
                        </div>
                        <span className="tabular rounded-full border border-line/80 bg-bg-elevate/90 px-2 py-0.5 text-[10px] font-semibold text-muted">
                          {hideBalance ? '**%' : `${sharePct.toFixed(1)}%`}
                        </span>
                      </div>

                      <div className="tabular mt-3.5 text-xl font-bold tracking-tight text-white">
                        {fmt(total)}
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={PRESS_TAP}
                      onClick={() => {
                        const others = (Object.keys(WALLET_META) as WalletType[]).filter((t) => t !== type);
                        openTransfer(type, others[0]);
                      }}
                      className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-line/80 bg-bg-elevate/85 py-2 text-xs font-semibold text-muted transition-colors hover:border-brand/50 hover:bg-bg-hover hover:text-white sm:min-h-[36px]"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-brand" /> Transfer
                    </motion.button>
                  </div>
                </Glass3DTilt>
              );
            })}
          </div>

          {/* Asset breakdown */}
          <div className="okx-panel-elevated relative mt-4 overflow-hidden rounded-2xl dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5 dark:border-[#22252C]">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold tracking-tight text-white">Holdings Breakdown</h3>
                <span className="tabular rounded-full border border-line bg-bg-elevate px-2 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#1E2026]">
                  {assetBreakdown.length}
                </span>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
                <span>Hide 0 balances</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideZero}
                  onClick={() => setHideZero((h) => !h)}
                  className={`relative h-5 w-9 rounded-full border transition-colors ${
                    hideZero ? 'border-bull bg-bull' : 'border-line bg-bg-input dark:border-[#22252C] dark:bg-[#1E2026]'
                  }`}
                >
                  <motion.div
                    className="absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow-sm"
                    animate={{ left: hideZero ? '18px' : '2px' }}
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                </button>
              </label>
            </div>

            {/* Search */}
            <div className="border-b border-line px-4 py-2.5 dark:border-[#22252C]">
              <div className="flex h-9 items-center gap-2 rounded-xl border border-line bg-bg-input px-3 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 dark:border-[#22252C] dark:bg-[#1E2026]">
                <Search className="h-4 w-4 shrink-0 text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search asset symbol (e.g. USDT, BTC)"
                  className="w-full bg-transparent text-sm text-white placeholder:text-muted focus:outline-none"
                />
              </div>
            </div>

            {/* List */}
            <div data-lenis-prevent className="thin-scroll max-h-[50vh] overflow-y-auto">
              {assetBreakdown.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-muted">
                  <Wallet className="h-6 w-6" />
                  <div className="text-sm font-medium text-white">No assets found</div>
                  <div className="text-xs">Deposit funds to see them here.</div>
                </div>
              ) : (
                assetBreakdown.map((row) => {
                  const fundingBal = getBalance(row.asset, 'funding');
                  const spotBal = getBalance(row.asset, 'spot') + getLocked(row.asset, 'spot');
                  const futuresBal = getBalance(row.asset, 'futures') + getLocked(row.asset, 'futures');
                  return (
                    <div
                      key={row.asset}
                      className="grid grid-cols-[1.5fr_1fr_auto] items-center gap-2 border-b border-line/50 px-4 py-3 transition-colors hover:bg-bg-hover/60 sm:grid-cols-[1.5fr_1fr_1fr_auto]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CoinIcon base={row.asset} size={32} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-white">{row.asset}</span>
                            {row.changePct24h !== 0 && (
                              <span
                                className={`tabular rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  row.changePct24h >= 0
                                    ? 'bg-bull/10 text-bull'
                                    : 'bg-bear/10 text-bear'
                                }`}
                              >
                                {row.changePct24h >= 0 ? '+' : ''}
                                {row.changePct24h.toFixed(2)}%
                              </span>
                            )}
                          </div>
                          <div className="tabular truncate text-[11px] text-muted">
                            {hideBalance
                              ? '****'
                              : `Fund ${fundingBal.toFixed(2)} · Spot ${spotBal.toFixed(2)} · Fut ${futuresBal.toFixed(2)}`}
                          </div>
                        </div>
                      </div>
                      <div className="tabular text-right text-sm font-semibold text-white">
                        {hideBalance ? '****' : row.total.toFixed(4)}
                      </div>
                      <div className="tabular hidden text-right text-xs font-medium text-muted sm:block">
                        {hideBalance ? '****' : fmt(row.usdtValue)}
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => openDeposit(row.asset)}
                          className="min-h-[44px] rounded-lg border border-bull/30 bg-bull/10 px-2.5 py-1 text-[11px] font-semibold text-bull transition-colors hover:bg-bull/20 sm:min-h-[32px]"
                        >
                          Deposit
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => openWithdraw(row.asset)}
                          className="min-h-[44px] rounded-lg border border-bear/30 bg-bear/10 px-2.5 py-1 text-[11px] font-semibold text-bear transition-colors hover:bg-bear/20 sm:min-h-[32px]"
                        >
                          Withdraw
                        </motion.button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Transaction History */}
          <div className="okx-panel-elevated relative mt-4 overflow-hidden rounded-2xl dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3.5 dark:border-[#22252C]">
              <h3 className="font-display flex items-center gap-2 text-sm font-bold tracking-tight text-white">
                <History className="h-4 w-4 text-brand" /> Transaction History
              </h3>
              <span className="tabular rounded-full border border-line/80 bg-bg-elevate/90 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                {transactions.length} records
              </span>
            </div>
            <div data-lenis-prevent className="thin-scroll max-h-[40vh] overflow-y-auto">
              {transactions.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1 py-10 text-muted">
                  <span className="text-sm font-medium text-white">No transactions yet</span>
                  <span className="text-xs">Deposits, withdrawals, and transfers will appear here.</span>
                </div>
              ) : (
                transactions.slice(0, 30).map((tx) => {
                  const typeMeta = TX_TYPE_META[tx.type];
                  const Icon = typeMeta.icon;
                  const statusMeta = TX_BADGES[tx.status];
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 border-b border-line/50 px-4 py-3 text-xs transition-colors hover:bg-bg-hover/50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${typeMeta.iconWrap}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${typeMeta.badge}`}
                            >
                              {typeMeta.label}
                            </span>
                            <span className="font-semibold text-white">{tx.asset}</span>
                          </div>
                          <div className="tabular mt-0.5 truncate text-[11px] text-muted">
                            {tx.network} · {new Date(tx.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular text-sm font-semibold text-white">
                          {hideBalance
                            ? '****'
                            : `${tx.type === 'withdraw' ? '-' : tx.type === 'deposit' ? '+' : ''}${tx.amount.toFixed(4)} ${tx.asset}`}
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${statusMeta.classes}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                          {tx.status}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {/* Modals */}
      <DepositModal open={depositOpen} onClose={() => setDepositOpen(false)} defaultAsset={depositAsset} />
      <WithdrawModal open={withdrawOpen} onClose={() => setWithdrawOpen(false)} defaultAsset={withdrawAsset} />
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        defaultAsset={transferAsset}
        defaultFrom={transferFrom}
        defaultTo={transferTo}
      />
    </div>
  );
}
