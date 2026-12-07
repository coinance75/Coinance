import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ArrowUp,
  AlertCircle,
  Loader2,
  Check,
  Clock,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  Lock,
  ExternalLink,
} from 'lucide-react';
import type { TxStatus } from '@/types';
import { useWallet, type Network } from '@/context/WalletContext';
import { useAuth } from '@/context/AuthContext';
import { isAddressAllowed } from '@/utils/security';

interface WithdrawModalProps {
  open: boolean;
  onClose: () => void;
  defaultAsset?: string;
  onOpenProfileSecurity?: (section?: 'kyc' | 'whitelist') => void;
}

const SUPPORTED: { base: string; networks: Network[] }[] = [
  { base: 'USDT', networks: ['TRC20', 'ERC20', 'BEP20', 'SOL'] },
  { base: 'BTC', networks: ['TRC20', 'BEP20'] },
  { base: 'ETH', networks: ['ERC20'] },
  { base: 'SOL', networks: ['SOL'] },
];

export function WithdrawModal({
  open,
  onClose,
  defaultAsset = 'USDT',
  onOpenProfileSecurity,
}: WithdrawModalProps) {
  const [selectedBase, setSelectedBase] = useState(defaultAsset);
  const [network, setNetwork] = useState<Network>('TRC20');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [kycUpgrading, setKycUpgrading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const { recordWithdraw, getBalance, getWithdrawFee, transactions } = useWallet();
  const {
    user,
    effectiveKycTier,
    antiPhishingCode,
    whitelistEnabled,
    whitelistAddresses,
    completeVerifiedKyc,
  } = useAuth();

  useEffect(() => {
    if (open) {
      const match = SUPPORTED.find((s) => s.base === defaultAsset) ?? SUPPORTED[0];
      setSelectedBase(match.base);
      setNetwork(match.networks[0]);
      setAmount('');
      setAddress('');
      setToast(null);
    }
  }, [open, defaultAsset]);

  const config = SUPPORTED.find((s) => s.base === selectedBase) ?? SUPPORTED[0];
  const networks = config.networks;
  const fee = getWithdrawFee(selectedBase, network);
  const availBalance = getBalance(selectedBase, 'funding');
  const amt = parseFloat(amount) || 0;

  const isKycGated = Boolean(user) && effectiveKycTier < 2;

  const matchingWhitelist = useMemo(
    () =>
      whitelistAddresses.filter(
        (w) =>
          w.coin.toUpperCase() === selectedBase.toUpperCase() &&
          w.network.toUpperCase() === network.toUpperCase(),
      ),
    [whitelistAddresses, selectedBase, network],
  );

  const addressAllowed = useMemo(() => {
    if (!whitelistEnabled) return true;
    return isAddressAllowed(selectedBase, network, address, user?.id);
  }, [whitelistEnabled, selectedBase, network, address, user?.id]);

  const isWhitelistBlocked = Boolean(whitelistEnabled && address.trim().length > 0 && !addressAllowed);

  const userTx = useMemo(
    () => transactions.filter((t) => t.asset === selectedBase && t.type === 'withdraw').slice(0, 5),
    [transactions, selectedBase],
  );

  const navigateToProfileSecurity = (section: 'kyc' | 'whitelist') => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('coinance:open-profile', { detail: { section } }));
    }
    if (onOpenProfileSecurity) {
      onClose();
      onOpenProfileSecurity(section);
      return;
    }
    setToast({
      kind: 'ok',
      msg: 'Open Account Profile (top-right avatar) → Security Center to manage this setting.',
    });
    setTimeout(() => setToast(null), 3500);
  };

  const handleCompleteKyc = async () => {
    setKycUpgrading(true);
    const res = await completeVerifiedKyc();
    setKycUpgrading(false);
    if (res.ok) {
      setToast({ kind: 'ok', msg: 'Tier 2 Verified KYC activated — withdrawals unlocked' });
      setTimeout(() => setToast(null), 3000);
    } else {
      setToast({ kind: 'err', msg: res.error ?? 'Failed to complete KYC upgrade' });
    }
  };

  const handleConfirm = async () => {
    if (isKycGated) {
      setToast({ kind: 'err', msg: 'Tier 2 Verified KYC is required for external crypto withdrawals' });
      return;
    }
    if (!address.trim()) {
      setToast({ kind: 'err', msg: 'Enter a withdrawal address' });
      return;
    }
    if (whitelistEnabled && !isAddressAllowed(selectedBase, network, address, user?.id)) {
      setToast({
        kind: 'err',
        msg: `Address blocked: not in your ${selectedBase} (${network}) Withdrawal Whitelist`,
      });
      return;
    }
    if (amt <= 0) {
      setToast({ kind: 'err', msg: 'Enter a valid amount' });
      return;
    }
    if (amt + fee > availBalance) {
      setToast({ kind: 'err', msg: 'Insufficient balance' });
      return;
    }
    setLoading(true);
    const res = await recordWithdraw(selectedBase, network, amt, address.trim(), fee);
    setLoading(false);
    if (res.ok) {
      setToast({ kind: 'ok', msg: `Withdrawal of ${amt} ${selectedBase} submitted` });
      setAmount('');
      setAddress('');
      setTimeout(() => setToast(null), 2500);
    } else {
      setToast({ kind: 'err', msg: res.error ?? 'Withdrawal failed' });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Withdraw crypto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
          >
            {/* Subtle top coral hairline glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
            />
            {/* Mobile sheet handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-bear/30 bg-bear/10 text-bear">
                  <ArrowUp className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Withdraw Crypto
                  </h3>
                  <p className="text-[11px] text-muted">Debits from your Funding Wallet</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close withdraw modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-5 safe-bottom">
              {/* Active Anti-Phishing Code banner */}
              {antiPhishingCode && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-bull/30 bg-bull/10 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-bull" />
                    <span className="truncate font-medium text-bull">Anti-Phishing Code</span>
                  </div>
                  <span className="shrink-0 rounded-md border border-bull/30 bg-bg-card px-2 py-0.5 font-mono text-xs font-bold tracking-wide text-white">
                    {antiPhishingCode}
                  </span>
                </div>
              )}

              {/* Basic -> Verified KYC Gate */}
              {isKycGated && (
                <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-amber-200">
                        Tier 2 Verified KYC Required
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/80">
                        Your account is currently <span className="font-semibold text-white">Tier 1 (Basic)</span>.
                        External crypto withdrawals are locked until you upgrade to Tier 2 (Verified).
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      disabled={kycUpgrading}
                      onClick={handleCompleteKyc}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-onBrand shadow-glow transition-colors hover:bg-brand-400 disabled:opacity-60"
                    >
                      {kycUpgrading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3 w-3" />
                      )}
                      Complete Verified KYC
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToProfileSecurity('kyc')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-bg-card/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-bg-card"
                    >
                      Profile Security
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* Coin selector */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Coin
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {SUPPORTED.map((s) => (
                    <button
                      key={s.base}
                      type="button"
                      onClick={() => {
                        setSelectedBase(s.base);
                        setNetwork(s.networks[0]);
                      }}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        selectedBase === s.base
                          ? 'bg-brand text-onBrand shadow-glow'
                          : 'border border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {s.base}
                    </button>
                  ))}
                </div>
              </div>

              {/* Network */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Network
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {networks.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setNetwork(n)}
                      className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        network === n
                          ? 'border-brand/50 bg-brand/15 text-brand'
                          : 'border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Whitelist mode helper / quick picker */}
              {whitelistEnabled && (
                <div className="flex flex-col gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand">
                      <Lock className="h-3.5 w-3.5" />
                      Whitelist Mode Active ({selectedBase} · {network})
                    </span>
                    <button
                      type="button"
                      onClick={() => navigateToProfileSecurity('whitelist')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/85 hover:text-brand hover:underline"
                    >
                      Manage
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>

                  {matchingWhitelist.length > 0 ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] text-muted">Pick a whitelisted address:</span>
                      <div className="flex flex-col gap-1">
                        {matchingWhitelist.map((entry) => {
                          const selected = address.trim() === entry.address.trim();
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => setAddress(entry.address)}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                selected
                                  ? 'border-bull/45 bg-bull/10 text-white'
                                  : 'border-line bg-bg-input text-white/90 hover:border-brand/40'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[11px] font-semibold">{entry.label}</div>
                                <div className="tabular truncate font-mono text-[10px] text-muted">
                                  {entry.address}
                                </div>
                              </div>
                              {selected && <Check className="h-3.5 w-3.5 shrink-0 text-bull" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-muted">
                      No whitelisted addresses saved for {selectedBase} ({network}). Add an approved
                      address in Profile Security to withdraw.
                    </p>
                  )}
                </div>
              )}

              {/* Address */}
              <div
                className={`rounded-xl border bg-bg-input px-3.5 py-2.5 transition-all focus-within:ring-2 ${
                  isWhitelistBlocked
                    ? 'border-bear/60 focus-within:border-bear focus-within:ring-bear/20'
                    : 'border-line focus-within:border-brand focus-within:ring-brand/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted">Withdrawal Address</span>
                  {whitelistEnabled && address.trim() && (
                    <span
                      className={`text-[10px] font-semibold ${
                        addressAllowed ? 'text-bull' : 'text-bear'
                      }`}
                    >
                      {addressAllowed ? 'Whitelisted' : 'Not whitelisted'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={`Enter ${selectedBase} address (${network})`}
                  className="mt-1 w-full bg-transparent text-sm text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              {isWhitelistBlocked && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2.5 text-[11px] text-bear">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      This address is not on your {selectedBase} ({network}) Withdrawal Whitelist.
                      Select a saved address above or add it in Profile Security.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToProfileSecurity('whitelist')}
                    className="shrink-0 font-semibold underline hover:text-white"
                  >
                    Profile Security
                  </button>
                </div>
              )}

              {/* Amount */}
              <div className="rounded-xl border border-line bg-bg-input px-3.5 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Amount ({selectedBase})</span>
                  <button
                    type="button"
                    onClick={() => setAmount(String(Math.max(availBalance - fee, 0)))}
                    className="tabular text-[11px] font-semibold text-brand hover:underline"
                  >
                    Max {availBalance.toFixed(4)}
                  </button>
                </div>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="tabular mt-1 w-full bg-transparent text-base font-semibold text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              {/* Fee + total */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-line/70 bg-bg-input/70 px-3.5 py-2.5">
                  <div className="text-[11px] text-muted">Network Fee</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    {fee} {selectedBase}
                  </div>
                </div>
                <div className="rounded-xl border border-line/70 bg-bg-input/70 px-3.5 py-2.5">
                  <div className="text-[11px] text-muted">You&apos;ll Receive</div>
                  <div className="tabular mt-0.5 text-sm font-semibold text-white">
                    {Math.max(amt - fee, 0).toFixed(4)} {selectedBase}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading || isKycGated || isWhitelistBlocked || (whitelistEnabled && !addressAllowed)}
                className="flex items-center justify-center gap-2 rounded-xl bg-bear py-3 text-sm font-semibold text-onBrand transition-all hover:bg-bearDim active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isKycGated ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
                {isKycGated ? 'Verified KYC Required' : 'Submit Withdrawal'}
              </button>

              {/* Recent withdrawals */}
              {userTx.length > 0 && (
                <div className="border-t border-line/70 pt-3.5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Recent Withdrawals
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {userTx.map((tx) => (
                      <TxRow
                        key={tx.id}
                        asset={tx.asset}
                        amount={tx.amount}
                        status={tx.status}
                        network={tx.network}
                        createdAt={tx.createdAt}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {toast && (
              <div
                className={`absolute inset-x-5 bottom-5 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md ${
                  toast.kind === 'ok'
                    ? 'border-bull/30 bg-bull/15 text-bull'
                    : 'border-bear/30 bg-bear/15 text-bear'
                }`}
              >
                {toast.kind === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {toast.msg}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function TxRow({
  asset,
  amount,
  status,
  network,
  createdAt,
}: {
  asset: string;
  amount: number;
  status: TxStatus;
  network: string;
  createdAt: string;
}) {
  const statusConfig = {
    pending: { icon: Clock, badge: 'border-brand/30 bg-brand/10 text-brand' },
    completed: { icon: Check, badge: 'border-bull/30 bg-bull/10 text-bull' },
    rejected: { icon: AlertCircle, badge: 'border-bear/30 bg-bear/10 text-bear' },
  }[status];
  const Icon = statusConfig.icon;
  const time = new Date(createdAt).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="flex items-center gap-2 rounded-xl border border-line/60 bg-bg-input/50 px-3 py-2">
      <div className="flex-1 min-w-0">
        <div className="tabular text-xs font-semibold text-white">
          -{amount} {asset}
          <span className="ml-1.5 font-sans text-[10px] font-medium text-muted">{network}</span>
        </div>
        <div className="tabular text-[10px] text-muted">{time}</div>
      </div>
      <div
        className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusConfig.badge}`}
      >
        <Icon className="h-3 w-3" />
        {status}
      </div>
      <ChevronRight className="h-3.5 w-3.5 text-muted" />
    </div>
  );
}
