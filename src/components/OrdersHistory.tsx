import { memo, useCallback, useMemo, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import type { Order, TradeRecord } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useOrders } from '@/context/OrdersContext';
import type { AmendOrderPatch } from '@/context/OrdersContext';
import { formatCompact, formatPrice, quotePrefix } from '@/utils/format';

type Tab = 'open' | 'history' | 'trades' | 'fills';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Open Orders' },
  { id: 'history', label: 'Order History' },
  { id: 'trades', label: 'Trade History' },
  { id: 'fills', label: 'Fills' },
];

export const OrdersHistory = memo(function OrdersHistory({ symbol }: { symbol: string }) {
  const { orders, trades, cancelOrder, amendOrder, cancelAllOrders } = useOrders();
  const [tab, setTab] = useState<Tab>('open');
  const [filterSymbol, setFilterSymbol] = useState(true);
  const [cancelingAll, setCancelingAll] = useState(false);

  const openOrders = useMemo(
    () =>
      orders.filter(
        (o) => (o.status === 'open' || o.status === 'partial') && (!filterSymbol || o.symbol === symbol),
      ),
    [orders, symbol, filterSymbol],
  );
  const orderHistory = useMemo(
    () =>
      orders.filter(
        (o) => o.status !== 'open' && o.status !== 'partial' && (!filterSymbol || o.symbol === symbol),
      ),
    [orders, symbol, filterSymbol],
  );
  const tradeHistory = useMemo(
    () => trades.filter((t) => !filterSymbol || t.symbol === symbol),
    [trades, symbol, filterSymbol],
  );

  const orderById = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const count =
    tab === 'open'
      ? openOrders.length
      : tab === 'history'
        ? orderHistory.length
        : tradeHistory.length;

  const handleCancelAll = useCallback(async () => {
    if (cancelingAll || openOrders.length === 0) return;
    setCancelingAll(true);
    try {
      await cancelAllOrders(filterSymbol ? symbol : undefined);
    } finally {
      setCancelingAll(false);
    }
  }, [cancelingAll, openOrders.length, cancelAllOrders, filterSymbol, symbol]);

  return (
    <div className="relative overflow-hidden bg-bg-card dark:bg-[#0A0B0D]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg-elevate px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#121316]">
        <div className="flex flex-wrap items-center gap-1">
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
                className={`flex items-center gap-1.5 rounded-sm px-2 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-bg-card text-white dark:bg-[#1E2026]'
                    : 'text-muted hover:text-white'
                }`}
              >
                <span>{t.label}</span>
                {n > 0 && (
                  <span
                    className={`tabular rounded-sm px-1.5 text-[10px] font-bold ${
                      active ? 'bg-brand/20 text-brand' : 'bg-bg-input text-muted dark:bg-[#0A0B0D]'
                    }`}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'open' && openOrders.length > 0 && (
            <button
              type="button"
              disabled={cancelingAll}
              onClick={handleCancelAll}
              className="inline-flex items-center gap-1 rounded-sm border border-bear/40 bg-bear/10 px-2 py-0.5 text-[11px] font-semibold text-bear transition-colors hover:bg-bear hover:text-white disabled:opacity-50"
            >
              <X className="h-3 w-3" />
              {cancelingAll ? 'Canceling…' : 'Cancel All'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterSymbol((v) => !v)}
            className={`rounded-sm border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              filterSymbol
                ? 'border-brand/40 bg-brand/10 text-brand'
                : 'border-line bg-bg-card text-muted hover:text-white dark:border-[#22252C] dark:bg-[#0A0B0D]'
            }`}
          >
            {filterSymbol ? 'Current pair only' : 'All pairs'}
          </button>
        </div>
      </div>

      <div className="thin-scroll max-h-[280px] overflow-y-auto">
        {count === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-9 text-muted">
            <div className="font-display text-xs font-semibold text-white">
              No{' '}
              {tab === 'open'
                ? 'open orders'
                : tab === 'history'
                  ? 'order history'
                  : tab === 'fills'
                    ? 'execution fills'
                    : 'trades'}{' '}
              yet
            </div>
            <div className="text-[11px]">Place an order from the ticket to see it here.</div>
          </div>
        ) : tab === 'trades' ? (
          <TradeTable rows={tradeHistory} />
        ) : tab === 'fills' ? (
          <FillsTable rows={tradeHistory} orderById={orderById} />
        ) : (
          <OrderTable
            rows={tab === 'open' ? openOrders : orderHistory}
            showCancel={tab === 'open'}
            onCancel={cancelOrder}
            onAmend={amendOrder}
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
  onAmend,
}: {
  order: Order;
  showCancel: boolean;
  onCancel: (id: string) => void;
  onAmend: (id: string, patch: AmendOrderPatch) => Promise<{ ok: boolean; error?: string }>;
}) {
  const buy = o.side === 'buy';
  const prefix = quotePrefix(o.quote);
  const [editing, setEditing] = useState(false);
  const [editPrice, setEditPrice] = useState(String(o.price));
  const [editAmount, setEditAmount] = useState(String(o.amount));
  const [editStop, setEditStop] = useState(o.stopPrice ? String(o.stopPrice) : '');
  const [editOcoStop, setEditOcoStop] = useState(o.ocoStopPrice ? String(o.ocoStopPrice) : '');
  const [saving, setSaving] = useState(false);
  const [amendErr, setAmendErr] = useState<string | null>(null);

  const openAmend = () => {
    setEditPrice(String(o.price));
    setEditAmount(String(o.amount));
    setEditStop(o.stopPrice ? String(o.stopPrice) : '');
    setEditOcoStop(o.ocoStopPrice ? String(o.ocoStopPrice) : '');
    setAmendErr(null);
    setEditing(true);
  };

  const handleSaveAmend = async () => {
    const nextPrice = parseFloat(editPrice);
    const nextAmount = parseFloat(editAmount);
    const nextStop = editStop ? parseFloat(editStop) : undefined;
    const nextOcoStop = editOcoStop ? parseFloat(editOcoStop) : undefined;

    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      setAmendErr('Enter a valid price');
      return;
    }
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      setAmendErr('Enter a valid amount');
      return;
    }

    setSaving(true);
    setAmendErr(null);
    try {
      const res = await onAmend(o.id, {
        price: nextPrice,
        amount: nextAmount,
        stopPrice: o.type === 'stop-limit' || o.type === 'oco' ? nextStop : undefined,
        ocoStopPrice: o.type === 'oco' ? nextOcoStop : undefined,
      });
      if (res.ok) {
        setEditing(false);
      } else {
        setAmendErr(res.error ?? 'Amend failed');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-t border-line dark:border-[#22252C]">
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.9fr] items-center gap-2 px-3 py-2 text-[11px] transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]/55 md:grid-cols-[1.15fr_0.65fr_1fr_0.85fr_0.85fr_0.75fr_1.05fr]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate font-display font-bold text-white">
            <span>
              {o.base}
              <span className="font-sans font-normal text-muted">/{o.quote}</span>
            </span>
            {o.timeInForce && o.type !== 'market' && (
              <span className="rounded bg-bg-elevate px-1 py-0.5 text-[9px] font-semibold text-muted">
                {o.timeInForce}
              </span>
            )}
            {o.postOnly && (
              <span className="rounded border border-bull/30 bg-bull/10 px-1 py-0.5 text-[9px] font-semibold text-bull">
                PO
              </span>
            )}
          </div>
          <div className={`md:hidden ${buy ? 'text-bull' : 'text-bear'}`}>
            {buy ? 'Buy' : 'Sell'} · {o.type.toUpperCase()}
          </div>
          <div className="hidden text-[10px] text-muted md:block">
            <span className="uppercase">{o.type}</span>
            {o.type === 'stop-limit' && o.stopPrice ? (
              <span className="ml-1 tabular">· Trig {prefix}{formatPrice(o.stopPrice, o.symbol)}</span>
            ) : null}
            {o.type === 'oco' && o.ocoStopPrice ? (
              <span className="ml-1 tabular">· SL {prefix}{formatPrice(o.ocoStopPrice, o.symbol)}</span>
            ) : null}
          </div>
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
        <div className="flex items-center justify-end gap-1 text-right">
          {showCancel ? (
            <>
              {o.type !== 'market' && (
                <button
                  type="button"
                  onClick={() => (editing ? setEditing(false) : openAmend())}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    editing
                      ? 'border-brand/50 bg-brand/15 text-brand'
                      : 'border-line bg-bg-elevate text-muted hover:border-brand/50 hover:text-white'
                  }`}
                >
                  <Pencil className="h-2.5 w-2.5" /> Amend
                </button>
              )}
              <button
                type="button"
                onClick={() => onCancel(o.id)}
                className="inline-flex items-center gap-1 rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted transition-colors hover:border-bear/60 hover:bg-bear/10 hover:text-bear"
              >
                <X className="h-3 w-3" /> Cancel
              </button>
            </>
          ) : (
            <span className="tabular text-muted">{new Date(o.createdAt).toLocaleDateString()}</span>
          )}
        </div>
      </div>

      {/* Inline Amend Row */}
      {showCancel && editing && (
        <div className="border-t border-line bg-bg-elevate px-3 py-2 dark:border-[#22252C] dark:bg-[#121316]">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-0.5 text-[10px] text-muted">
              <span>{o.type === 'oco' ? 'Profit Limit' : 'Price'} ({o.quote})</span>
              <input
                type="number"
                step="any"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                className="tabular w-28 rounded border border-line bg-bg-input px-2 py-1 text-[11px] font-semibold text-white focus:border-brand focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[10px] text-muted">
              <span>Amount ({o.base})</span>
              <input
                type="number"
                step="any"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="tabular w-24 rounded border border-line bg-bg-input px-2 py-1 text-[11px] font-semibold text-white focus:border-brand focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
              />
            </label>
            {o.type === 'oco' && (
              <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                <span>Stop Trigger ({o.quote})</span>
                <input
                  type="number"
                  step="any"
                  value={editOcoStop}
                  onChange={(e) => setEditOcoStop(e.target.value)}
                  className="tabular w-28 rounded border border-line bg-bg-input px-2 py-1 text-[11px] font-semibold text-white focus:border-brand focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
                />
              </label>
            )}
            {(o.type === 'stop-limit' || o.type === 'oco') && (
              <label className="flex flex-col gap-0.5 text-[10px] text-muted">
                <span>{o.type === 'oco' ? 'Stop-Limit' : 'Stop Price'} ({o.quote})</span>
                <input
                  type="number"
                  step="any"
                  value={editStop}
                  onChange={(e) => setEditStop(e.target.value)}
                  className="tabular w-28 rounded border border-line bg-bg-input px-2 py-1 text-[11px] font-semibold text-white focus:border-brand focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
                />
              </label>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveAmend}
                className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-bold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-50"
              >
                <Check className="h-3 w-3" /> {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setAmendErr(null);
                }}
                className="rounded border border-line bg-bg-card px-2 py-1 text-[11px] font-semibold text-muted hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]"
              >
                Discard
              </button>
            </div>
          </div>
          {amendErr && <div className="mt-1 text-[10px] font-medium text-bear">{amendErr}</div>}
        </div>
      )}
    </div>
  );
});

function OrderTable({
  rows,
  showCancel,
  onCancel,
  onAmend,
}: {
  rows: Order[];
  showCancel: boolean;
  onCancel: (id: string) => void;
  onAmend: (id: string, patch: AmendOrderPatch) => Promise<{ ok: boolean; error?: string }>;
}) {
  return (
    <div>
      <div className="hidden grid-cols-[1.15fr_0.65fr_1fr_0.85fr_0.85fr_0.75fr_1.05fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316] md:grid">
        <span>Pair / Mode</span>
        <span>Side</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Total</span>
        <span className="text-right">Status</span>
        <span className="text-right">{showCancel ? 'Action' : 'Date'}</span>
      </div>
      <div className="grid grid-cols-[1.2fr_1fr_1fr_0.9fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted dark:border-[#22252C] dark:bg-[#121316] md:hidden">
        <span>Pair / Type</span>
        <span className="text-right">Price</span>
        <span className="text-right">Amount</span>
        <span className="text-right">{showCancel ? 'Action' : 'Date'}</span>
      </div>
      {rows.map((o) => (
        <OrderRow
          key={o.id}
          order={o}
          showCancel={showCancel}
          onCancel={onCancel}
          onAmend={onAmend}
        />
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

const FillRow = memo(function FillRow({
  trade: t,
  order,
}: {
  trade: TradeRecord;
  order?: Order;
}) {
  const buy = t.side === 'buy';
  const quote = COIN_BY_SYMBOL[t.symbol]?.quote ?? 'USDT';
  const prefix = quotePrefix(quote);
  const tif = order?.timeInForce ?? (order?.type === 'market' ? 'IOC' : 'GTC');
  const isPostOnly = Boolean(order?.postOnly);
  const isTaker =
    !order ||
    order.type === 'market' ||
    tif === 'IOC' ||
    tif === 'FOK' ||
    Boolean(order.note?.includes('Stop leg'));
  const liquidityRole = isPostOnly ? 'Maker' : isTaker ? 'Taker' : 'Maker';

  return (
    <div className="grid grid-cols-[1.35fr_0.95fr_0.95fr_0.9fr] items-center gap-2 border-t border-line/50 px-3 py-2 text-[11px] transition-colors hover:bg-bg-hover md:grid-cols-[1.3fr_0.65fr_0.95fr_0.8fr_0.8fr_0.85fr_0.8fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1 font-display font-bold text-white">
          <span>
            {t.base}
            <span className="font-sans font-normal text-muted">/{quote}</span>
          </span>
          <span
            className={`rounded border px-1 py-0.5 text-[9px] font-semibold ${
              liquidityRole === 'Maker'
                ? 'border-bull/35 bg-bull/10 text-bull'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-400'
            }`}
          >
            {liquidityRole}
          </span>
          <span className="rounded bg-bg-elevate px-1 py-0.5 text-[9px] font-semibold text-muted">
            {tif}
          </span>
          {isPostOnly && (
            <span className="rounded border border-brand/30 bg-brand/10 px-1 py-0.5 text-[9px] font-semibold text-brand">
              Post-Only
            </span>
          )}
        </div>
        <div className={`text-[10px] md:hidden ${buy ? 'text-bull' : 'text-bear'}`}>
          {buy ? 'Buy' : 'Sell'} · Fee {prefix}
          {t.fee > 0 && t.fee < 0.01 ? t.fee.toFixed(4) : formatPrice(t.fee, t.symbol)}
        </div>
      </div>
      <div className={`hidden font-semibold md:block ${buy ? 'text-bull' : 'text-bear'}`}>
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
      <div className="tabular text-right text-muted">
        {new Date(t.createdAt).toLocaleTimeString()}
      </div>
    </div>
  );
});

function FillsTable({
  rows,
  orderById,
}: {
  rows: TradeRecord[];
  orderById: Map<string, Order>;
}) {
  return (
    <div>
      <div className="hidden grid-cols-[1.3fr_0.65fr_0.95fr_0.8fr_0.8fr_0.85fr_0.8fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:grid">
        <span>Pair / Badges</span>
        <span>Side</span>
        <span className="text-right">Fill Price</span>
        <span className="text-right">Filled</span>
        <span className="text-right">Total</span>
        <span className="text-right">Fee</span>
        <span className="text-right">Time</span>
      </div>
      <div className="grid grid-cols-[1.35fr_0.95fr_0.95fr_0.9fr] gap-2 border-b border-line bg-bg-elevate/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted md:hidden">
        <span>Pair / Badges</span>
        <span className="text-right">Price</span>
        <span className="text-right">Filled</span>
        <span className="text-right">Time</span>
      </div>
      {rows.map((t) => (
        <FillRow key={t.id} trade={t} order={orderById.get(t.orderId)} />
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
