import { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { Order, TradeRecord } from '@/types';
import { useOrders } from '@/context/OrdersContext';
import { formatCompact, formatPrice } from '@/utils/format';

type Tab = 'open' | 'history' | 'trades';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Open Orders' },
  { id: 'history', label: 'Order History' },
  { id: 'trades', label: 'Trade History' },
];

export function OrdersHistory({ symbol }: { symbol: string }) {
  const uid = useId();
  const { orders, trades, cancelOrder } = useOrders();
  const [tab, setTab] = useState<Tab>('open');
  const [filterSymbol, setFilterSymbol] = useState(true);

  const openOrders = useMemo(
    () => orders.filter((o) => o.status === 'open' && (!filterSymbol || o.symbol === symbol)),
    [orders, symbol, filterSymbol],
  );
  const orderHistory = useMemo(
    () => orders.filter((o) => o.status !== 'open' && (!filterSymbol || o.symbol === symbol)),
    [orders, symbol, filterSymbol],
  );
  const tradeHistory = useMemo(
    () => trades.filter((t) => !filterSymbol || t.symbol === symbol),
    [trades, symbol, filterSymbol],
  );

  const count = tab === 'open' ? openOrders.length : tab === 'history' ? orderHistory.length : tradeHistory.length;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line/80 bg-bg-card/85 shadow-card backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-3 py-2.5">
        <div className="flex items-center gap-1 rounded-xl border border-line/80 bg-bg-elevate/75 p-1">
          {TABS.map((t) => {
            const active = tab === t.id;
            const n =
              t.id === 'open' ? openOrders.length : t.id === 'history' ? orderHistory.length : tradeHistory.length;
            return (
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active ? 'text-white' : 'text-muted hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`orders-tab-${uid}`}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg border border-line/80 bg-bg-card shadow-sm"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
                {n > 0 && (
                  <span
                    className={`tabular relative z-10 rounded-full px-1.5 text-[10px] font-bold ${
                      active ? 'bg-brand/20 text-brand' : 'bg-bg-input text-muted'
                    }`}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setFilterSymbol((v) => !v)}
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all ${
            filterSymbol
              ? 'border-brand/40 bg-brand/10 text-brand'
              : 'border-line/70 bg-bg-elevate/75 text-muted hover:text-white'
          }`}
        >
          {filterSymbol ? `Current pair only` : 'All pairs'}
        </button>
      </div>

      <div className="thin-scroll max-h-[260px] overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {count === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1 py-10 text-muted">
                <div className="font-display text-sm font-semibold text-white">
                  No {tab === 'open' ? 'open orders' : tab === 'history' ? 'order history' : 'trades'} yet
                </div>
                <div className="text-xs">Place an order from the panel to see it here.</div>
              </div>
            ) : tab === 'trades' ? (
              <TradeTable rows={tradeHistory} />
            ) : (
              <OrderTable
                rows={tab === 'open' ? openOrders : orderHistory}
                showCancel={tab === 'open'}
                onCancel={cancelOrder}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function OrderTable({
  rows,
  showCancel,
  onCancel,
}: {
  rows: Order[];
  showCancel: boolean;
  onCancel: (id: string) => void;
}) {
  return (
    <div>
      {/* Header */}
      <div className="hidden grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr_0.6fr] gap-2 border-b border-line/50 px-3.5 py-2 text-[11px] font-medium text-muted md:grid">
        <span>Pair</span>
        <span>Type</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Total</span>
        <span className="text-right">Status</span>
        <span className="text-right">{showCancel ? 'Action' : 'Time'}</span>
      </div>
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] gap-2 border-b border-line/50 px-3.5 py-2 text-[11px] font-medium text-muted md:hidden">
        <span>Pair / Type</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">{showCancel ? 'Action' : 'Total'}</span>
      </div>
      {rows.map((o) => {
        const buy = o.side === 'buy';
        return (
          <div
            key={o.id}
            className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] items-center gap-2 border-t border-line/40 px-3.5 py-2.5 text-xs transition-colors hover:bg-bg-hover/55 md:grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr_0.6fr]"
          >
            <div className="min-w-0">
              <div className="truncate font-display font-semibold text-white">
                {o.base}<span className="font-sans font-normal text-muted">/USDT</span>
              </div>
              <div className={`md:hidden ${buy ? 'text-bull' : 'text-bear'}`}>
                {buy ? 'Buy' : 'Sell'} · {o.type}
              </div>
              <div className="hidden text-[11px] capitalize text-muted md:block">{o.type}</div>
            </div>
            <div className={`hidden font-semibold md:block ${buy ? 'text-bull' : 'text-bear'}`}>
              {buy ? 'Buy' : 'Sell'}
            </div>
            <div className="tabular text-right font-medium text-white">${formatPrice(o.price)}</div>
            <div className="tabular text-right text-white">{o.amount.toFixed(4)}</div>
            <div className="tabular hidden text-right text-muted md:block">{formatCompact(o.total)}</div>
            <div className="hidden text-right md:block">
              <StatusBadge status={o.status} />
            </div>
            <div className="text-right">
              {showCancel ? (
                <button
                  type="button"
                  onClick={() => onCancel(o.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line/80 bg-bg-elevate/80 px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:border-bear/60 hover:bg-bear/10 hover:text-bear"
                >
                  <X className="h-3 w-3" /> Cancel
                </button>
              ) : (
                <span className="tabular text-muted">{new Date(o.createdAt).toLocaleDateString()}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TradeTable({ rows }: { rows: TradeRecord[] }) {
  return (
    <div>
      <div className="hidden grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr] gap-2 border-b border-line/50 px-3.5 py-2 text-[11px] font-medium text-muted md:grid">
        <span>Pair</span>
        <span>Side</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Total</span>
        <span className="text-right">Time</span>
      </div>
      {rows.map((t) => {
        const buy = t.side === 'buy';
        return (
          <div
            key={t.id}
            className="grid grid-cols-[1.2fr_0.8fr_1fr_1fr] items-center gap-2 border-t border-line/40 px-3.5 py-2.5 text-xs transition-colors hover:bg-bg-hover/55 md:grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr]"
          >
            <div className="truncate font-display font-semibold text-white">
              {t.base}<span className="font-sans font-normal text-muted">/USDT</span>
            </div>
            <div className={`font-semibold ${buy ? 'text-bull' : 'text-bear'}`}>{buy ? 'Buy' : 'Sell'}</div>
            <div className="tabular text-right font-medium text-white">${formatPrice(t.price)}</div>
            <div className="tabular text-right text-white">{t.amount.toFixed(4)}</div>
            <div className="tabular hidden text-right text-muted md:block">{formatCompact(t.total)}</div>
            <div className="tabular hidden text-right text-muted md:block">
              {new Date(t.createdAt).toLocaleTimeString()}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatusBadge({ status }: { status: Order['status'] }) {
  const map: Record<Order['status'], string> = {
    open: 'border-brand/30 bg-brand/15 text-brand',
    filled: 'border-bull/30 bg-bull/15 text-bull',
    canceled: 'border-line/70 bg-bg-input text-muted',
    partial: 'border-bear/30 bg-bear/15 text-bear',
  };
  return (
    <span className={`tabular inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${map[status]}`}>
      {status}
    </span>
  );
}
