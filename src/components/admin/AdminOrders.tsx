import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Ban, Loader2, Pause, Play } from 'lucide-react';
import type { AdminFuturesPositionRow, AdminOrderRow, OrderStatus } from '@/types';
import { useAdmin } from '@/context/AdminContext';
import { formatCompact, formatPrice } from '@/utils/format';

const STATUS_PILLS: Record<OrderStatus, string> = {
  open: 'bg-brand/15 text-brand',
  filled: 'bg-bull/15 text-bull',
  canceled: 'bg-bg-input text-muted',
  partial: 'bg-bear/15 text-bear',
};

type SubTab = 'spot_open' | 'spot_history' | 'futures';

function ForceCancelModal({
  order,
  onClose,
}: {
  order: AdminOrderRow | null;
  onClose: () => void;
}) {
  const { forceCancelOrder } = useAdmin();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  if (!order) return null;

  const handleConfirm = async () => {
    if (reason.trim().length < 3) return;
    setLoading(true);
    await forceCancelOrder(order.id, reason.trim());
    setLoading(false);
    setReason('');
    onClose();
  };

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
            <h3 className="font-display text-sm font-semibold tracking-tight">Force-Cancel Order</h3>
            <button onClick={onClose} className="rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-5">
            <div className="mb-3 space-y-1.5 rounded-xl border border-line/40 bg-bg-input/50 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Pair</span>
                <span className="font-medium">{order.symbol}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Side</span>
                <span className={`font-medium capitalize ${order.side === 'buy' ? 'text-bull' : 'text-bear'}`}>
                  {order.side}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Amount</span>
                <span className="tabular font-medium">{order.amount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">User</span>
                <span>{order.userEmail ?? order.userId.slice(0, 8)}</span>
              </div>
            </div>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for force-cancelling this order (required)"
              rows={2}
              className="mb-3 w-full rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none"
            />
            <button
              onClick={handleConfirm}
              disabled={reason.trim().length < 3 || loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-bear py-2.5 text-sm font-semibold text-white transition-colors hover:bg-bearDim disabled:opacity-40"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
              Force-Cancel Order
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

function PairPauseBar() {
  const { settings, togglePairPause } = useAdmin();
  const [reason, setReason] = useState('');
  const [busyPair, setBusyPair] = useState<string | null>(null);

  const commonPairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'];
  const paused = settings?.pausedPairs ?? [];

  const handleToggle = async (symbol: string) => {
    setBusyPair(symbol);
    const r = reason.trim() || (paused.includes(symbol) ? 'Resumed by admin' : 'Paused by admin');
    await togglePairPause(symbol, r);
    setBusyPair(null);
  };

  return (
    <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-muted uppercase tracking-wide">Trading Pair Controls</h3>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Audit reason (optional)"
          className="h-7 w-44 rounded-lg border border-line/60 bg-bg-input px-2 text-[11px] placeholder:text-muted focus:border-brand/60 focus:outline-none"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {commonPairs.map((sym) => {
          const isPaused = paused.includes(sym);
          return (
            <button
              key={sym}
              onClick={() => handleToggle(sym)}
              disabled={busyPair === sym}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition-all disabled:opacity-50 ${
                isPaused
                  ? 'bg-bear/15 text-bear hover:bg-bear/25 ring-1 ring-bear/20'
                  : 'bg-bull/10 text-bull hover:bg-bull/20'
              }`}
            >
              {busyPair === sym ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : isPaused ? (
                <Play className="h-3 w-3" />
              ) : (
                <Pause className="h-3 w-3" />
              )}
              {sym}
              {isPaused && ' (paused)'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AdminOrders() {
  const { allOrders, allFuturesPositions, loading } = useAdmin();
  const [subTab, setSubTab] = useState<SubTab>('spot_open');
  const [search, setSearch] = useState('');
  const [cancelTarget, setCancelTarget] = useState<AdminOrderRow | null>(null);

  const spotOpen = useMemo(
    () => allOrders.filter((o) => o.status === 'open' && matchesSearch(o, search)),
    [allOrders, search],
  );

  const spotHistory = useMemo(
    () => allOrders.filter((o) => o.status !== 'open' && matchesSearch(o, search)),
    [allOrders, search],
  );

  const futuresOpen = useMemo(
    () => allFuturesPositions.filter((p) => p.status === 'open' && matchesPosSearch(p, search)),
    [allFuturesPositions, search],
  );

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">Loading orders…</div>
    );
  }

  const tabs: { id: SubTab; label: string; count: number }[] = [
    { id: 'spot_open', label: 'Spot Open Orders', count: spotOpen.length },
    { id: 'spot_history', label: 'Order History', count: spotHistory.length },
    { id: 'futures', label: 'Futures Positions', count: futuresOpen.length },
  ];

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-xl font-bold tracking-tight">Order Book & Trade Monitor</h1>

      <PairPauseBar />

      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Segmented tab rail */}
        <div className="flex items-center gap-1 rounded-xl border border-line/60 bg-bg-input/60 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              data-force-white={subTab === t.id ? 'true' : undefined}
              className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                subTab === t.id
                  ? 'bg-brand text-white shadow-[0_0_8px_rgba(251,85,119,0.35)]'
                  : 'text-muted hover:text-brand'
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    subTab === t.id ? 'bg-white/20 text-white' : 'bg-bg-input text-muted'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pair, user…"
            className="h-8 w-44 rounded-xl border border-line/60 bg-bg-input pl-8 pr-3 text-xs placeholder:text-muted focus:border-brand/60 focus:outline-none"
          />
        </div>
      </div>

      {subTab === 'futures' ? (
        <div className="glass-panel-elevated relative overflow-hidden overflow-x-auto rounded-2xl backdrop-blur-2xl">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line/60 text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Pair</th>
                <th className="px-4 py-3 font-medium">Side</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">User</th>
                <th className="hidden px-4 py-3 text-right font-medium md:table-cell">Leverage</th>
                <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">Margin</th>
                <th className="tabular px-4 py-3 text-right font-medium">Size</th>
                <th className="tabular hidden px-4 py-3 text-right font-medium lg:table-cell">Entry</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {futuresOpen.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted">No open futures positions</td>
                </tr>
              ) : (
                futuresOpen.map((p) => (
                  <tr key={p.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/30">
                    <td className="px-4 py-2.5 font-semibold">{p.symbol}</td>
                    <td className={`px-4 py-2.5 font-semibold ${p.side === 'long' ? 'text-bull' : 'text-bear'}`}>
                      {p.side === 'long' ? 'Long' : 'Short'}
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted md:table-cell">
                      {p.userEmail ?? p.userId.slice(0, 8)}
                    </td>
                    <td className="tabular hidden px-4 py-2.5 text-right md:table-cell">{p.leverage}x</td>
                    <td className="tabular hidden px-4 py-2.5 text-right lg:table-cell">
                      ${formatCompact(p.margin)}
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">${formatCompact(p.size)}</td>
                    <td className="tabular hidden px-4 py-2.5 text-right text-muted lg:table-cell">
                      ${formatPrice(p.entryPrice)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-semibold text-brand capitalize">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass-panel-elevated relative overflow-hidden overflow-x-auto rounded-2xl backdrop-blur-2xl">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line/60 text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Pair</th>
                <th className="px-4 py-3 font-medium">Side</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Type</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">User</th>
                <th className="tabular px-4 py-3 text-right font-medium">Price</th>
                <th className="tabular px-4 py-3 text-right font-medium">Amount</th>
                <th className="tabular hidden px-4 py-3 text-right font-medium md:table-cell">Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {(subTab === 'spot_open' ? spotOpen : spotHistory).length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted">
                    No {subTab === 'spot_open' ? 'open orders' : 'order history'}
                  </td>
                </tr>
              ) : (
                (subTab === 'spot_open' ? spotOpen : spotHistory).map((o) => (
                  <tr key={o.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/30">
                    <td className="px-4 py-2.5 font-semibold">{o.symbol}</td>
                    <td className={`px-4 py-2.5 font-semibold ${o.side === 'buy' ? 'text-bull' : 'text-bear'}`}>
                      {o.side === 'buy' ? 'Buy' : 'Sell'}
                    </td>
                    <td className="hidden px-4 py-2.5 capitalize text-muted md:table-cell">{o.type}</td>
                    <td className="hidden px-4 py-2.5 text-muted lg:table-cell">
                      {o.userEmail ?? o.userId.slice(0, 8)}
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">${formatPrice(o.price)}</td>
                    <td className="tabular px-4 py-2.5 text-right">{o.amount.toFixed(4)}</td>
                    <td className="tabular hidden px-4 py-2.5 text-right text-muted md:table-cell">
                      ${formatCompact(o.total)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_PILLS[o.status]}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {o.status === 'open' ? (
                        <button
                          onClick={() => setCancelTarget(o)}
                          className="rounded-lg bg-bear/15 px-2 py-1 text-[10px] font-semibold text-bear transition-colors hover:bg-bear/25"
                        >
                          Force-Cancel
                        </button>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <ForceCancelModal order={cancelTarget} onClose={() => setCancelTarget(null)} />
    </div>
  );
}

function matchesSearch(o: AdminOrderRow, q: string): boolean {
  if (!q) return true;
  const s = q.toLowerCase();
  return o.symbol.toLowerCase().includes(s) || (o.userEmail?.toLowerCase().includes(s) ?? false);
}

function matchesPosSearch(p: AdminFuturesPositionRow, q: string): boolean {
  if (!q) return true;
  const s = q.toLowerCase();
  return p.symbol.toLowerCase().includes(s) || (p.userEmail?.toLowerCase().includes(s) ?? false);
}
