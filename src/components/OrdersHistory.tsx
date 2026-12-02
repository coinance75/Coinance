import { memo, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Order, TradeRecord } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useOrders } from '@/context/OrdersContext';
import { formatCompact, formatPrice, quotePrefix } from '@/utils/format';

type Tab = 'open' | 'history' | 'trades';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Open Orders' },
  { id: 'history', label: 'Order History' },
  { id: 'trades', label: 'Trade History' },
];

export const OrdersHistory = memo(function OrdersHistory({ symbol }: { symbol: string }) {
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

  const count =
    tab === 'open' ? openOrders.length : tab === 'history' ? orderHistory.length : tradeHistory.length;

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-center gap-1">
          {TABS.map((t) => {
            const active = tab === t.id;
            const n =
              t.id === 'open'
                ? openOrders.length
                : t.id === 'history'
                  ? orderHistory.length
                  : tradeHistory.length;
            return (
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-bg-elevate text-white'
                    : 'text-muted hover:text-white'
                }`}
              >
                <span>{t.label}</span>
                {n > 0 && (
                  <span
                    className={`tabular rounded-full px-1.5 text-[10px] font-bold ${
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
          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            filterSymbol
              ? 'border-brand/40 bg-brand/10 text-brand'
              : 'border-line bg-bg-elevate text-muted hover:text-white'
          }`}
        >
          {filterSymbol ? 'Current pair only' : 'All pairs'}
        </button>
      </div>

      <div className="thin-scroll max-h-[260px] overflow-y-auto">
        {count === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-9 text-muted">
            <div className="font-display text-xs font-semibold text-white">
              No {tab === 'open' ? 'open orders' : tab === 'history' ? 'order history' : 'trades'} yet
            </div>
            <div className="text-[11px]">Place an order from the ticket to see it here.</div>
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
      </div>
    </div>
  );
});

const OrderRow = memo(function OrderRow({
  order: o,
  showCancel,
  onCancel,
}: {
  order: Order;
  showCancel: boolean;
  onCancel: (id: string) => void;
}) {
  const buy = o.side === 'buy';
  const prefix = quotePrefix(o.quote);
  return (
    <div className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] items-center gap-2 border-t border-line/50 px-3 py-2 text-[11px] transition-colors hover:bg-bg-hover md:grid-cols-[1fr_0.8fr_1fr_0.9fr_0.9fr_0.8fr_0.7fr]">
      <div className="min-w-0">
        <div className="truncate font-display font-bold text-white">
          {o.base}
          <span className="font-sans font-normal text-muted">/{o.quote}</span>
        </div>
        <div className={`md:hidden ${buy ? 'text-bull' : 'text-bear'}`}>
          {buy ? 'Buy' : 'Sell'} · {o.type}
        </div>
        <div className="hidden text-[10px] capitalize text-muted md:block">{o.type}</div>
      </div>
      <div className={`hidden font-semibold md:block ${buy ? 'text-bull' : 'text-bear'}`}>
        {buy ? 'Buy' : 'Sell'}
      </div>
      <div className="tabular text-right font-medium text-white">
        {prefix}
        {formatPrice(o.price, o.symbol)}
      </div>
      <div className="tabular text-right text-white">{o.amount.toFixed(4)}</div>
      <div className="tabular hidden text-right text-muted md:block">
        {prefix}
        {formatCompact(o.total)}
      </div>
      <div className="hidden text-right md:block">
        <StatusBadge status={o.status} />
      </div>
      <div className="text-right">
        {showCancel ? (
          <button
            type="button"
            onClick={() => onCancel(o.id)}
            className="inline-flex items-center gap-1 rounded border border-line bg-bg-elevate px-2 py-0.5 text-[10px] font-semibold text-muted transition-colors hover:border-bear/60 hover:bg-bear/10 hover:text-bear"
          >
            <X className="h-3 w-3" /> Cancel
          </button>
        ) : (
          <span className="tabular text-muted">{new Date(o.createdAt).toLocaleDateString()}</span>
        )}
      </div>
    </div>
  );
});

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
      <div className="hidden grid-cols-[1fr_0.8fr_1fr_0.9fr_0.9fr_0.8fr_0.7fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:grid">
        <span>Pair</span>
        <span>Side</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Total</span>
        <span className="text-right">Status</span>
        <span className="text-right">{showCancel ? 'Action' : 'Date'}</span>
      </div>
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.8fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:hidden">
        <span>Pair / Type</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">{showCancel ? 'Action' : 'Date'}</span>
      </div>
      {rows.map((o) => (
        <OrderRow key={o.id} order={o} showCancel={showCancel} onCancel={onCancel} />
      ))}
    </div>
  );
}

const TradeRow = memo(function TradeRow({ trade: t }: { trade: TradeRecord }) {
  const buy = t.side === 'buy';
  const quote = COIN_BY_SYMBOL[t.symbol]?.quote ?? 'USDT';
  const prefix = quotePrefix(quote);
  return (
    <div className="grid grid-cols-[1.2fr_0.8fr_1fr_1fr] items-center gap-2 border-t border-line/50 px-3 py-2 text-[11px] transition-colors hover:bg-bg-hover md:grid-cols-[1fr_0.7fr_1fr_0.9fr_0.9fr_0.8fr_0.9fr]">
      <div className="truncate font-display font-bold text-white">
        {t.base}
        <span className="font-sans font-normal text-muted">/{quote}</span>
      </div>
      <div className={`font-semibold ${buy ? 'text-bull' : 'text-bear'}`}>
        {buy ? 'Buy' : 'Sell'}
      </div>
      <div className="tabular text-right font-medium text-white">
        {prefix}
        {formatPrice(t.price, t.symbol)}
      </div>
      <div className="tabular text-right text-white">{t.amount.toFixed(4)}</div>
      <div className="tabular hidden text-right text-muted md:block">
        {prefix}
        {formatCompact(t.total)}
      </div>
      <div className="tabular hidden text-right text-muted md:block">
        {prefix}
        {t.fee > 0 && t.fee < 0.01 ? t.fee.toFixed(4) : formatPrice(t.fee, t.symbol)}
      </div>
      <div className="tabular hidden text-right text-muted md:block">
        {new Date(t.createdAt).toLocaleTimeString()}
      </div>
    </div>
  );
});

function TradeTable({ rows }: { rows: TradeRecord[] }) {
  return (
    <div>
      <div className="hidden grid-cols-[1fr_0.7fr_1fr_0.9fr_0.9fr_0.8fr_0.9fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:grid">
        <span>Pair</span>
        <span>Side</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Total</span>
        <span className="text-right">Fee</span>
        <span className="text-right">Time</span>
      </div>
      <div className="grid grid-cols-[1.2fr_0.8fr_1fr_1fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:hidden">
        <span>Pair</span>
        <span>Side</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
      </div>
      {rows.map((t) => (
        <TradeRow key={t.id} trade={t} />
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: Order['status'] }) {
  const map: Record<Order['status'], string> = {
    open: 'border-brand/30 bg-brand/15 text-brand',
    filled: 'border-bull/30 bg-bull/15 text-bull',
    canceled: 'border-line bg-bg-input text-muted',
    partial: 'border-bear/30 bg-bear/15 text-bear',
  };
  return (
    <span
      className={`tabular inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${map[status]}`}
    >
      {status}
    </span>
  );
}
