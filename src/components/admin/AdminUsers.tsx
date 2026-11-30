import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  Shield,
  Snowflake,
  Sun,
  PlusCircle,
  MinusCircle,
  X,
  Check,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import type { AdminUserRow, KycStatus } from '@/types';
import { useAdmin } from '@/context/AdminContext';
import { useAuth } from '@/context/AuthContext';
import { formatCompact } from '@/utils/format';

const KycBadge = ({ status }: { status: KycStatus }) => {
  const config = {
    unverified: { icon: ShieldAlert, label: 'Unverified', cls: 'bg-bear/15 text-bear' },
    pending: { icon: Shield, label: 'Pending', cls: 'bg-brand/15 text-brand' },
    verified: { icon: ShieldCheck, label: 'Verified', cls: 'bg-bull/15 text-bull' },
  }[status];
  const Icon = config.icon;
  return (
    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${config.cls}`}>
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
};

interface ReasonModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  confirmLabel: string;
  confirmClass?: string;
}

function ReasonModal({ open, title, onClose, onConfirm, confirmLabel, confirmClass }: ReasonModalProps) {
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  const handleConfirm = async () => {
    if (reason.trim().length < 3) return;
    setLoading(true);
    await onConfirm(reason.trim());
    setLoading(false);
    setReason('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            className="glass-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl shadow-2xl backdrop-blur-2xl"
          >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent" />
            <div className="flex items-center justify-between border-b border-line/60 px-5 py-4">
              <h3 className="font-display text-sm font-semibold tracking-tight">{title}</h3>
              <button onClick={onClose} className="rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              <label className="mb-1.5 block text-xs text-muted">Audit reason (required)</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter reason for this action…"
                rows={3}
                className="w-full rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none focus:ring-1 focus:ring-brand/20"
              />
              <button
                onClick={handleConfirm}
                disabled={reason.trim().length < 3 || loading}
                className={`mt-3 w-full rounded-xl py-2.5 text-sm font-semibold transition-all disabled:opacity-40 ${
                  confirmClass ?? 'bg-brand text-white hover:bg-brand/90 shadow-[0_0_12px_rgba(251,85,119,0.3)]'
                }`}
              >
                {loading ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface BalanceModalProps {
  user: AdminUserRow | null;
  onClose: () => void;
}

function BalanceAdjustModal({ user, onClose }: BalanceModalProps) {
  const { adjustBalance } = useAdmin();
  const [walletType, setWalletType] = useState<'funding' | 'spot' | 'futures'>('funding');
  const [asset, setAsset] = useState('USDT');
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const handleConfirm = async () => {
    if (!user) return;
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      setToast({ kind: 'err', msg: 'Enter a valid amount' });
      return;
    }
    if (reason.trim().length < 3) {
      setToast({ kind: 'err', msg: 'Audit reason is required' });
      return;
    }
    setLoading(true);
    const delta = direction === 'credit' ? amt : -amt;
    const res = await adjustBalance(user.id, walletType, asset, delta, reason.trim());
    setLoading(false);
    if (res.ok) {
      setToast({ kind: 'ok', msg: `${direction === 'credit' ? 'Credited' : 'Debited'} ${amt} ${asset}` });
      setTimeout(() => {
        onClose();
        setToast(null);
        setAmount('');
        setReason('');
      }, 1200);
    } else {
      setToast({ kind: 'err', msg: res.error ?? 'Failed' });
    }
  };

  if (!user) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 8 }}
          className="glass-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl shadow-2xl backdrop-blur-2xl"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent" />
          <div className="flex items-center justify-between border-b border-line/60 px-5 py-4">
            <h3 className="font-display text-sm font-semibold tracking-tight">
              Adjust Balance — {user.displayName ?? user.email}
            </h3>
            <button onClick={onClose} className="rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-3 p-5">
            {/* Wallet type */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-line/60 bg-bg-input/60 p-1">
              {(['funding', 'spot', 'futures'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setWalletType(w)}
                  className={`rounded-lg py-2 text-xs font-semibold capitalize transition-all ${
                    walletType === w ? 'bg-brand text-white shadow-[0_0_8px_rgba(251,85,119,0.3)]' : 'text-muted hover:text-brand'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
            {/* Direction */}
            <div className="grid grid-cols-2 gap-1">
              {(['credit', 'debit'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDirection(d)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold capitalize transition-all ${
                    direction === d
                      ? d === 'credit'
                        ? 'bg-bull/20 text-bull ring-1 ring-bull/30'
                        : 'bg-bear/20 text-bear ring-1 ring-bear/30'
                      : 'bg-bg-input text-muted hover:text-brand'
                  }`}
                >
                  {d === 'credit' ? <PlusCircle className="h-3.5 w-3.5" /> : <MinusCircle className="h-3.5 w-3.5" />}
                  {d}
                </button>
              ))}
            </div>
            {/* Asset + Amount */}
            <div className="flex gap-2">
              <input
                type="text"
                value={asset}
                onChange={(e) => setAsset(e.target.value.toUpperCase())}
                placeholder="ASSET"
                className="w-24 rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm focus:border-brand/60 focus:outline-none"
              />
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="tabular flex-1 rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none"
              />
            </div>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Audit reason (required)"
              rows={2}
              className="w-full rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none"
            />
            {toast && (
              <div
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                  toast.kind === 'ok' ? 'bg-bull/20 text-bull' : 'bg-bear/20 text-bear'
                }`}
              >
                {toast.kind === 'ok' ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                {toast.msg}
              </div>
            )}
            <button
              onClick={handleConfirm}
              disabled={loading}
              className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-all disabled:opacity-40 ${
                direction === 'credit' ? 'bg-bull hover:bg-bullDim' : 'bg-bear hover:bg-bearDim'
              }`}
            >
              {loading ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : `Confirm ${direction}`}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export function AdminUsers() {
  const { users, loading, approveKyc, rejectKyc, freezeUser, unfreezeUser } = useAdmin();
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [kycFilter, setKycFilter] = useState<'all' | KycStatus>('all');
  const [reasonModal, setReasonModal] = useState<{
    title: string;
    confirmLabel: string;
    confirmClass?: string;
    action: (reason: string) => Promise<{ ok: boolean; error?: string }>;
  } | null>(null);
  const [balanceModal, setBalanceModal] = useState<AdminUserRow | null>(null);

  const filtered = useMemo(() => {
    return users.filter((u) => {
      if (kycFilter !== 'all' && u.kycStatus !== kycFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          u.email?.toLowerCase().includes(q) ||
          u.displayName?.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, search, kycFilter]);

  if (loading) {
    return <div className="flex h-64 items-center justify-center text-sm text-muted">Loading users…</div>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-xl font-bold tracking-tight">Users & KYC Management</h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search users…"
              className="h-9 w-48 rounded-xl border border-line/60 bg-bg-input pl-9 pr-3 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none focus:ring-1 focus:ring-brand/20"
            />
          </div>
          <select
            value={kycFilter}
            onChange={(e) => setKycFilter(e.target.value as 'all' | KycStatus)}
            className="h-9 rounded-xl border border-line/60 bg-bg-input px-3 text-sm focus:border-brand/60 focus:outline-none"
          >
            <option value="all">All KYC</option>
            <option value="unverified">Unverified</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
          </select>
        </div>
      </div>

      <div className="glass-panel-elevated relative overflow-hidden overflow-x-auto rounded-2xl backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line/60 text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">KYC</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">2FA</th>
              <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">Spot</th>
              <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">Futures</th>
              <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">Funding</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-muted">
                  No users found
                </td>
              </tr>
            ) : (
              filtered.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <tr key={u.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/40">
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.displayName ?? 'Unknown'}</div>
                      <div className="text-muted">{u.email}</div>
                      {isSelf && <span className="text-[9px] text-brand">(you)</span>}
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      <KycBadge status={u.kycStatus} />
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          u.twoFactorEnabled ? 'bg-bull/15 text-bull' : 'bg-bg-input text-muted'
                        }`}
                      >
                        {u.twoFactorEnabled ? 'On' : 'Off'}
                      </span>
                    </td>
                    <td className="tabular tabular-nums hidden px-4 py-3 text-right lg:table-cell">
                      ${formatCompact(u.spotBalance)}
                    </td>
                    <td className="tabular tabular-nums hidden px-4 py-3 text-right lg:table-cell">
                      ${formatCompact(u.futuresBalance)}
                    </td>
                    <td className="tabular tabular-nums hidden px-4 py-3 text-right lg:table-cell">
                      ${formatCompact(u.fundingBalance)}
                    </td>
                    <td className="px-4 py-3">
                      {u.frozen ? (
                        <span className="flex items-center gap-1 rounded-full bg-bear/15 px-2 py-0.5 text-[10px] font-semibold text-bear">
                          <Snowflake className="h-3 w-3" /> Frozen
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 rounded-full bg-bull/15 px-2 py-0.5 text-[10px] font-semibold text-bull">
                          <Sun className="h-3 w-3" /> Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        {u.kycStatus === 'pending' && (
                          <>
                            <button
                              onClick={() =>
                                setReasonModal({
                                  title: `Approve KYC — ${u.displayName ?? u.email}`,
                                  confirmLabel: 'Approve KYC',
                                  action: (r) => approveKyc(u.id, r),
                                })
                              }
                              className="rounded-lg bg-bull/15 px-2 py-1 text-[10px] font-semibold text-bull transition-colors hover:bg-bull/25"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() =>
                                setReasonModal({
                                  title: `Reject KYC — ${u.displayName ?? u.email}`,
                                  confirmLabel: 'Reject KYC',
                                  confirmClass: 'bg-bear hover:bg-bearDim text-white',
                                  action: (r) => rejectKyc(u.id, r),
                                })
                              }
                              className="rounded-lg bg-bear/15 px-2 py-1 text-[10px] font-semibold text-bear transition-colors hover:bg-bear/25"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {!isSelf && (
                          <button
                            onClick={() =>
                              setReasonModal({
                                title: u.frozen
                                  ? `Unfreeze — ${u.displayName ?? u.email}`
                                  : `Freeze — ${u.displayName ?? u.email}`,
                                confirmLabel: u.frozen ? 'Unfreeze' : 'Freeze',
                                confirmClass: u.frozen
                                  ? 'bg-bull hover:bg-bullDim text-white'
                                  : 'bg-bear hover:bg-bearDim text-white',
                                action: (r) => (u.frozen ? unfreezeUser(u.id, r) : freezeUser(u.id, r)),
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                              u.frozen
                                ? 'bg-bull/15 text-bull hover:bg-bull/25'
                                : 'bg-bear/15 text-bear hover:bg-bear/25'
                            }`}
                          >
                            {u.frozen ? 'Unfreeze' : 'Freeze'}
                          </button>
                        )}
                        <button
                          onClick={() => setBalanceModal(u)}
                          className="rounded-lg border border-brand/30 bg-brand/10 px-2 py-1 text-[10px] font-semibold text-brand transition-colors hover:bg-brand/20"
                        >
                          Adjust
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ReasonModal
        open={!!reasonModal}
        title={reasonModal?.title ?? ''}
        onClose={() => setReasonModal(null)}
        onConfirm={async (reason) => {
          if (reasonModal) await reasonModal.action(reason);
        }}
        confirmLabel={reasonModal?.confirmLabel ?? 'Confirm'}
        confirmClass={reasonModal?.confirmClass}
      />

      <BalanceAdjustModal user={balanceModal} onClose={() => setBalanceModal(null)} />
    </div>
  );
}
