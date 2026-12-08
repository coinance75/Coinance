import { useMemo, useState } from 'react';
import { X, Loader2, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight } from 'lucide-react';
import type { TransactionRow, TxStatus, TxType } from '@/types';
import { useAdmin } from '@/context/AdminContext';
import { formatCompact } from '@/utils/format';

const STATUS_PILLS: Record<TxStatus, string> = {
  pending: 'bg-brand/15 text-brand',
  completed: 'bg-bull/15 text-bull',
  rejected: 'bg-bear/15 text-bear',
};

const TYPE_ICONS: Record<TxType, typeof ArrowDownCircle> = {
  deposit: ArrowDownCircle,
  withdraw: ArrowUpCircle,
  transfer: ArrowLeftRight,
};

interface ApproveModalProps {
  tx: TransactionRow | null;
  onClose: () => void;
}

function ApproveRejectModal({ tx, onClose }: ApproveModalProps) {
  const { approveWithdrawal, rejectWithdrawal, approveDeposit, rejectDeposit } = useAdmin();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'approve' | 'reject'>('approve');

  if (!tx) return null;

  const isDeposit = tx.type === 'deposit';

  const handleAction = async () => {
    if (reason.trim().length < 3) return;
    setLoading(true);
    const fn = isDeposit
      ? mode === 'approve'
        ? approveDeposit
        : rejectDeposit
      : mode === 'approve'
        ? approveWithdrawal
        : rejectWithdrawal;
    await fn(tx.id, reason.trim());
    setLoading(false);
    setReason('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="okx-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex items-center justify-between border-b border-line px-5 py-4 dark:border-[#22252C]">
          <h3 className="font-display text-sm font-semibold tracking-tight">
            {isDeposit ? 'Fiat Deposit Review' : 'Withdrawal Review'}
          </h3>
          <button onClick={onClose} className="rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">
          {/* Transaction details */}
          <div className="mb-4 space-y-1.5 rounded-xl border border-line bg-bg-input p-3 text-xs dark:border-[#22252C] dark:bg-[#0A0B0D]">
            <div className="flex justify-between">
              <span className="text-muted">Type</span>
              <span className="font-medium capitalize">{tx.type}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Asset</span>
              <span className="font-medium">{tx.asset}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Amount</span>
              <span className="tabular font-medium">
                {tx.amount} (+{tx.fee} fee)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Network</span>
              <span className="font-medium">{tx.network}</span>
            </div>
            {tx.address && (
              <div className="flex justify-between gap-2">
                <span className="shrink-0 text-muted">{isDeposit ? 'Reference' : 'Address'}</span>
                <span className="truncate font-mono text-[10px]">{tx.address}</span>
              </div>
            )}
          </div>

          {/* Mode toggle */}
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-input p-1 dark:border-[#22252C] dark:bg-[#0A0B0D]">
            <button
              onClick={() => setMode('approve')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                mode === 'approve' ? 'bg-bull/20 text-bull ring-1 ring-bull/30' : 'text-muted hover:text-brand'
              }`}
            >
              {isDeposit ? 'Approve & Credit' : 'Approve'}
            </button>
            <button
              onClick={() => setMode('reject')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                mode === 'reject' ? 'bg-bear/20 text-bear ring-1 ring-bear/30' : 'text-muted hover:text-brand'
              }`}
            >
              {isDeposit ? 'Reject' : 'Reject (refund)'}
            </button>
          </div>

          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Audit reason (required)"
            rows={2}
            className="mb-3 w-full rounded-xl border border-line bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none dark:border-[#22252C] dark:bg-[#0A0B0D]"
          />

          <button
            onClick={handleAction}
            disabled={reason.trim().length < 3 || loading}
            className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-all disabled:opacity-40 ${
              mode === 'approve' ? 'bg-bull hover:bg-bullDim' : 'bg-bear hover:bg-bearDim'
            }`}
          >
            {loading ? (
              <Loader2 className="mx-auto h-4 w-4 animate-spin" />
            ) : mode === 'approve' ? (
              isDeposit ? 'Approve Deposit' : 'Approve Withdrawal'
            ) : (
              isDeposit ? 'Reject Deposit' : 'Reject & Refund'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminTransactions() {
  const { transactions, loading } = useAdmin();
  const [statusFilter, setStatusFilter] = useState<'all' | TxStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TxType>('all');
  const [reviewTx, setReviewTx] = useState<TransactionRow | null>(null);

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      return true;
    });
  }, [transactions, statusFilter, typeFilter]);

  const pendingCount = transactions.filter((t) => t.status === 'pending').length;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        Loading transactions…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">Deposit & Withdrawal Queue</h1>
          {pendingCount > 0 && (
            <p className="mt-0.5 text-xs text-brand">
              {pendingCount} pending {pendingCount === 1 ? 'request' : 'requests'} awaiting review
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TxType)}
            className="h-9 rounded-xl border border-line bg-bg-input px-3 text-sm focus:border-brand/60 focus:outline-none dark:border-[#22252C] dark:bg-[#121316]"
          >
            <option value="all">All Types</option>
            <option value="deposit">Deposits</option>
            <option value="withdraw">Withdrawals</option>
            <option value="transfer">Transfers</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TxStatus)}
            className="h-9 rounded-xl border border-line bg-bg-input px-3 text-sm focus:border-brand/60 focus:outline-none dark:border-[#22252C] dark:bg-[#121316]"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      <div className="okx-panel-elevated relative overflow-hidden overflow-x-auto rounded-2xl dark:border-[#22252C] dark:bg-[#121316]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line text-muted dark:border-[#22252C]">
            <tr>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Asset</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="hidden px-4 py-3 text-right font-medium md:table-cell">Fee</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">Network</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Date</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-muted">
                  No transactions found
                </td>
              </tr>
            ) : (
              filtered.map((t) => {
                const TypeIcon = TYPE_ICONS[t.type] ?? ArrowLeftRight;
                return (
                  <tr key={t.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/40 dark:border-[#22252C]/60 dark:hover:bg-[#17191E]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <TypeIcon
                          className={`h-4 w-4 ${
                            t.type === 'deposit' ? 'text-bull' : t.type === 'withdraw' ? 'text-bear' : 'text-muted'
                          }`}
                        />
                        <span className="capitalize">{t.type}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium">{t.asset}</td>
                    <td className="tabular tabular-nums px-4 py-3 text-right">{formatCompact(t.amount)}</td>
                    <td className="tabular tabular-nums hidden px-4 py-3 text-right text-muted md:table-cell">{t.fee}</td>
                    <td className="hidden px-4 py-3 text-muted md:table-cell">{t.network}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_PILLS[t.status]}`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-muted lg:table-cell">
                      {new Date(t.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {t.status === 'pending' && (t.type === 'withdraw' || t.type === 'deposit') ? (
                        <button
                          onClick={() => setReviewTx(t)}
                          className="rounded-lg bg-brand/15 px-2.5 py-1 text-[10px] font-semibold text-brand transition-colors hover:bg-brand/25"
                        >
                          Review
                        </button>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ApproveRejectModal tx={reviewTx} onClose={() => setReviewTx(null)} />
    </div>
  );
}
