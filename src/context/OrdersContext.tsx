import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Balance, Order, OrderSide, OrderType, TradeRecord } from '@/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';

interface PlaceOrderInput {
  symbol: string;
  base: string;
  quote: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  stopPrice?: number;
  amount: number;
  total: number;
}

interface OrdersContextValue {
  balance: Balance;
  orders: Order[];
  trades: TradeRecord[];
  placeOrder: (input: PlaceOrderInput) => Promise<{ ok: boolean; error?: string; order?: Order }>;
  cancelOrder: (id: string) => Promise<void>;
  matchOrders: (symbol: string, lastPrice: number) => void;
}

const OrdersContext = createContext<OrdersContextValue | null>(null);

const STARTING_BALANCE_USDT = 10_000;

function tsToMs(ts: string): number {
  return new Date(ts).getTime();
}

function mapDbOrder(r: Record<string, unknown>): Order {
  return {
    id: r.id as string,
    symbol: r.symbol as string,
    base: r.base as string,
    quote: r.quote as string,
    side: r.side as OrderSide,
    type: r.type as OrderType,
    price: Number(r.price),
    stopPrice: r.stop_price != null ? Number(r.stop_price) : undefined,
    amount: Number(r.amount),
    filled: Number(r.filled),
    total: Number(r.total),
    status: r.status as Order['status'],
    createdAt: tsToMs(r.created_at as string),
    updatedAt: tsToMs(r.updated_at as string),
  };
}

function mapDbTrade(r: Record<string, unknown>): TradeRecord {
  return {
    id: r.id as string,
    orderId: (r.order_id as string) ?? '',
    symbol: r.symbol as string,
    base: r.base as string,
    side: r.side as OrderSide,
    price: Number(r.price),
    amount: Number(r.amount),
    total: Number(r.total),
    fee: Number(r.fee),
    createdAt: tsToMs(r.created_at as string),
  };
}

export function OrdersProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const { wallets, settings, getBalance, refresh: refreshWallets } = useWallet();
  const [guestBalance, setGuestBalance] = useState<Balance>({ usdt: STARTING_BALANCE_USDT });
  const [orders, setOrders] = useState<Order[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const fillingIdsRef = useRef<Set<string>>(new Set());

  // Derive spot balance from all spot wallet rows (USDT + all base assets) when signed in.
  const balance: Balance = useMemo(() => {
    if (!user) return guestBalance;
    const spotMap: Balance = { usdt: getBalance('USDT', 'spot') };
    for (const w of wallets) {
      if (w.walletType === 'spot' && w.asset !== 'USDT') {
        spotMap[w.asset] = w.balance;
      }
    }
    return spotMap;
  }, [user, guestBalance, getBalance, wallets]);

  // Load orders + trades from Supabase on login; subscribe to realtime.
  useEffect(() => {
    if (!user) {
      setOrders([]);
      setTrades([]);
      return;
    }

    let cancelled = false;

    (async () => {
      const [oRes, tRes] = await Promise.all([
        supabase.from('spot_orders').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('spot_trades').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      ]);

      if (cancelled) return;

      if (oRes.data) {
        setOrders(
          oRes.data.map((r: Record<string, unknown>) => ({
            id: r.id as string,
            symbol: r.symbol as string,
            base: r.base as string,
            quote: r.quote as string,
            side: r.side as OrderSide,
            type: r.type as OrderType,
            price: Number(r.price),
            stopPrice: r.stop_price != null ? Number(r.stop_price) : undefined,
            amount: Number(r.amount),
            filled: Number(r.filled),
            total: Number(r.total),
            status: r.status as Order['status'],
            createdAt: tsToMs(r.created_at as string),
            updatedAt: tsToMs(r.updated_at as string),
          })),
        );
      }
      if (tRes.data) {
        setTrades(
          tRes.data.map((r: Record<string, unknown>) => ({
            id: r.id as string,
            orderId: (r.order_id as string) ?? '',
            symbol: r.symbol as string,
            base: r.base as string,
            side: r.side as OrderSide,
            price: Number(r.price),
            amount: Number(r.amount),
            total: Number(r.total),
            fee: Number(r.fee),
            createdAt: tsToMs(r.created_at as string),
          })),
        );
      }
    })();

    // Realtime subscriptions.
    const orderChannel = supabase
      .channel('spot_orders_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_orders', filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const r = payload.new as Record<string, unknown>;
            const order: Order = {
              id: r.id as string,
              symbol: r.symbol as string,
              base: r.base as string,
              quote: r.quote as string,
              side: r.side as OrderSide,
              type: r.type as OrderType,
              price: Number(r.price),
              stopPrice: r.stop_price != null ? Number(r.stop_price) : undefined,
              amount: Number(r.amount),
              filled: Number(r.filled),
              total: Number(r.total),
              status: r.status as Order['status'],
              createdAt: tsToMs(r.created_at as string),
              updatedAt: tsToMs(r.updated_at as string),
            };
            setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const r = payload.new as Record<string, unknown>;
            const id = r.id as string;
            setOrders((prev) => prev.map((o) => o.id === id ? {
              ...o,
              filled: Number(r.filled),
              status: r.status as Order['status'],
              updatedAt: tsToMs(r.updated_at as string),
            } : o));
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const id = (payload.old as Record<string, unknown>).id as string;
            setOrders((prev) => prev.filter((o) => o.id !== id));
          }
        })
      .subscribe();

    const tradeChannel = supabase
      .channel('spot_trades_rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'spot_trades', filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (!payload.new) return;
          const r = payload.new as Record<string, unknown>;
          const trade: TradeRecord = {
            id: r.id as string,
            orderId: (r.order_id as string) ?? '',
            symbol: r.symbol as string,
            base: r.base as string,
            side: r.side as OrderSide,
            price: Number(r.price),
            amount: Number(r.amount),
            total: Number(r.total),
            fee: Number(r.fee),
            createdAt: tsToMs(r.created_at as string),
          };
          setTrades((prev) => (prev.some((t) => t.id === trade.id) ? prev : [trade, ...prev]));
        })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(orderChannel);
      supabase.removeChannel(tradeChannel);
    };
  }, [user]);

  const placeOrder = useCallback(
    async (input: PlaceOrderInput): Promise<{ ok: boolean; error?: string; order?: Order }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (settings.pausedPairs.includes(input.symbol)) {
        return { ok: false, error: `${input.symbol} trading is currently paused` };
      }
      if (input.amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };
      if (input.type !== 'market' && input.price <= 0) return { ok: false, error: 'Price must be greater than 0' };
      if (input.type === 'market' && input.price <= 0) return { ok: false, error: 'Invalid market price' };
      if (input.type === 'stop-limit' && (!input.stopPrice || input.stopPrice <= 0)) {
        return { ok: false, error: 'Stop price is required' };
      }

      if (input.side === 'buy' && input.total > balance.usdt) {
        return { ok: false, error: 'Insufficient USDT balance' };
      }
      if (input.side === 'sell' && input.amount > (balance[input.base] ?? 0)) {
        return { ok: false, error: `Insufficient ${input.base} balance` };
      }

      if (user) {
        const { data, error } = await supabase.rpc('place_spot_order', {
          p_symbol: input.symbol,
          p_base: input.base,
          p_quote: input.quote,
          p_side: input.side,
          p_type: input.type,
          p_price: input.price,
          p_stop_price: input.stopPrice ?? null,
          p_amount: input.amount,
        });
        if (error) return { ok: false, error: error.message };

        const payload = data as { order?: Record<string, unknown>; trade?: Record<string, unknown> | null } | null;
        const createdOrder = payload?.order ? mapDbOrder(payload.order) : undefined;
        const createdTrade = payload?.trade ? mapDbTrade(payload.trade) : undefined;

        if (createdOrder) {
          setOrders((prev) => (prev.some((o) => o.id === createdOrder.id) ? prev : [createdOrder, ...prev]));
        }
        if (createdTrade) {
          setTrades((prev) => (prev.some((t) => t.id === createdTrade.id) ? prev : [createdTrade, ...prev]));
        }
        refreshWallets();
        return { ok: true, order: createdOrder };
      }

      // Guest demo mode — update local guestBalance accurately
      const now = Date.now();
      const feeRate = input.type === 'market' ? settings.spotTakerFee : settings.spotMakerFee;

      if (input.type === 'market') {
        const order: Order = {
          id: `tmp_${now.toString(36)}`,
          ...input,
          filled: input.amount,
          status: 'filled',
          createdAt: now,
          updatedAt: now,
        };
        const trade: TradeRecord = {
          id: `tmp_t_${now.toString(36)}`,
          orderId: order.id,
          symbol: input.symbol,
          base: input.base,
          side: input.side,
          price: input.price,
          amount: input.amount,
          total: input.total,
          fee: input.total * feeRate,
          createdAt: now,
        };
        setGuestBalance((prev) => {
          if (input.side === 'buy') {
            return {
              ...prev,
              usdt: Math.max(prev.usdt - input.total, 0),
              [input.base]: (prev[input.base] ?? 0) + input.amount * (1 - feeRate),
            };
          }
          return {
            ...prev,
            usdt: prev.usdt + input.total * (1 - feeRate),
            [input.base]: Math.max((prev[input.base] ?? 0) - input.amount, 0),
          };
        });
        setOrders((prev) => [order, ...prev]);
        setTrades((prev) => [trade, ...prev]);
        return { ok: true, order };
      }

      const order: Order = {
        id: `tmp_${now.toString(36)}`,
        ...input,
        filled: 0,
        status: 'open',
        createdAt: now,
        updatedAt: now,
      };
      setGuestBalance((prev) => {
        if (input.side === 'buy') {
          return { ...prev, usdt: Math.max(prev.usdt - input.total, 0) };
        }
        return { ...prev, [input.base]: Math.max((prev[input.base] ?? 0) - input.amount, 0) };
      });
      setOrders((prev) => [order, ...prev]);
      return { ok: true, order };
    },
    [balance, user, profile?.frozen, settings.pausedPairs, settings.spotTakerFee, settings.spotMakerFee, refreshWallets],
  );

  const cancelOrder = useCallback(
    async (id: string) => {
      const order = ordersRef.current.find((o) => o.id === id);
      if (!order || order.status !== 'open') return;
      if (profile?.frozen) return;

      if (user) {
        const { error } = await supabase.rpc('cancel_spot_order', { p_order_id: id });
        if (!error) {
          setOrders((prev) =>
            prev.map((o) => (o.id === id ? { ...o, status: 'canceled' as const, updatedAt: Date.now() } : o)),
          );
          refreshWallets();
        }
        return;
      }

      const remAmount = Math.max(order.amount - order.filled, 0);
      const remTotal = remAmount * order.price;
      setGuestBalance((prev) => {
        if (order.side === 'buy') {
          return { ...prev, usdt: prev.usdt + remTotal };
        }
        return { ...prev, [order.base]: (prev[order.base] ?? 0) + remAmount };
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status: 'canceled' as const, updatedAt: Date.now() } : o)),
      );
    },
    [user, profile?.frozen, refreshWallets],
  );

  const matchOrders = useCallback(
    (symbol: string, lastPrice: number) => {
      if (profile?.frozen || settings.pausedPairs.includes(symbol)) return;
      const open = ordersRef.current.filter((o) => o.symbol === symbol && o.status === 'open');
      if (open.length === 0) return;
      const now = Date.now();
      const matched: { order: Order; execAmount: number; execTotal: number; fee: number }[] = [];

      for (const o of open) {
        if (user && fillingIdsRef.current.has(o.id)) continue;
        let shouldFill = false;
        if (o.type === 'limit') {
          if (o.side === 'buy' && lastPrice <= o.price) shouldFill = true;
          if (o.side === 'sell' && lastPrice >= o.price) shouldFill = true;
        } else if (o.type === 'stop-limit') {
          if (o.side === 'buy' && lastPrice >= (o.stopPrice ?? Infinity)) shouldFill = true;
          if (o.side === 'sell' && lastPrice <= (o.stopPrice ?? 0)) shouldFill = true;
        }
        if (!shouldFill) continue;

        const execAmount = Math.max(o.amount - o.filled, 0);
        if (execAmount <= 0) continue;
        const execTotal = execAmount * o.price;
        const fee = execTotal * settings.spotMakerFee;
        matched.push({
          order: { ...o, filled: o.amount, status: 'filled' as const, updatedAt: now },
          execAmount,
          execTotal,
          fee,
        });
      }

      if (matched.length === 0) return;

      if (user) {
        for (const m of matched) {
          fillingIdsRef.current.add(m.order.id);
        }
        (async () => {
          try {
            for (const m of matched) {
              const { data, error } = await supabase.rpc('fill_spot_order', {
                p_order_id: m.order.id,
                p_fill_price: m.order.price,
              });
              if (!error && data) {
                const payload = data as { order?: Record<string, unknown>; trade?: Record<string, unknown> };
                if (payload.order) {
                  const updated = mapDbOrder(payload.order);
                  setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
                }
                if (payload.trade) {
                  const newTrade = mapDbTrade(payload.trade);
                  setTrades((prev) => (prev.some((t) => t.id === newTrade.id) ? prev : [newTrade, ...prev]));
                }
              }
            }
            refreshWallets();
          } finally {
            for (const m of matched) {
              fillingIdsRef.current.delete(m.order.id);
            }
          }
        })();
        return;
      }

      // Guest mode local fill
      setOrders((prev) =>
        prev.map((o) => matched.find((m) => m.order.id === o.id)?.order ?? o),
      );
      setGuestBalance((prev) => {
        const next = { ...prev };
        for (const m of matched) {
          if (m.order.side === 'buy') {
            next[m.order.base] = (next[m.order.base] ?? 0) + m.execAmount * (1 - settings.spotMakerFee);
          } else {
            next.usdt = next.usdt + m.execTotal * (1 - settings.spotMakerFee);
          }
        }
        return next;
      });
      const newTrades: TradeRecord[] = matched.map((m) => ({
        id: `tmp_t_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        orderId: m.order.id,
        symbol: m.order.symbol,
        base: m.order.base,
        side: m.order.side,
        price: m.order.price,
        amount: m.execAmount,
        total: m.execTotal,
        fee: m.fee,
        createdAt: now,
      }));
      setTrades((prev) => [...newTrades, ...prev]);
    },
    [user, profile?.frozen, settings.pausedPairs, settings.spotMakerFee, refreshWallets],
  );

  const value = useMemo(
    () => ({ balance, orders, trades, placeOrder, cancelOrder, matchOrders }),
    [balance, orders, trades, placeOrder, cancelOrder, matchOrders],
  );

  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders(): OrdersContextValue {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error('useOrders must be used within an OrdersProvider');
  return ctx;
}
