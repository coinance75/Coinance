import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Balance, Order, OrderSide, OrderType, TimeInForce, TradeRecord } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { roundToTick } from '@/utils/format';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';

export interface PlaceOrderInput {
  symbol: string;
  base: string;
  quote: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  stopPrice?: number;
  ocoStopPrice?: number;
  timeInForce?: TimeInForce;
  postOnly?: boolean;
  bestBid?: number;
  bestAsk?: number;
  amount: number;
  total: number;
}

export interface AmendOrderPatch {
  price?: number;
  amount?: number;
  stopPrice?: number;
  ocoStopPrice?: number;
}

interface OrdersContextValue {
  balance: Balance;
  orders: Order[];
  trades: TradeRecord[];
  placeOrder: (input: PlaceOrderInput) => Promise<{ ok: boolean; error?: string; order?: Order }>;
  cancelOrder: (id: string) => Promise<void>;
  amendOrder: (id: string, patch: AmendOrderPatch) => Promise<{ ok: boolean; error?: string }>;
  cancelAllOrders: (symbol?: string) => Promise<void>;
  matchOrders: (symbol: string, lastPrice: number) => void;
}

const OrdersContext = createContext<OrdersContextValue | null>(null);

const STARTING_BALANCE_USDT = 10_000;

type LocalOrderMeta = Partial<
  Pick<Order, 'type' | 'ocoStopPrice' | 'timeInForce' | 'postOnly' | 'note'>
>;

function tsToMs(ts: string): number {
  return new Date(ts).getTime();
}

function isStepAligned(value: number, step: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  if (!Number.isFinite(step) || step <= 0) return true;
  const snapped = roundToTick(value, step);
  return Math.abs(value - snapped) <= Math.max(step * 1e-4, 1e-10);
}

function orderLockedQuote(
  type: OrderType,
  side: OrderSide,
  price: number,
  stopPrice: number | undefined,
  amount: number,
): number {
  if (side !== 'buy') return 0;
  if (type === 'oco') {
    return Math.max(price, stopPrice ?? 0) * amount;
  }
  return price * amount;
}

function validateOrderFields(params: {
  symbol: string;
  quote: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  stopPrice?: number;
  ocoStopPrice?: number;
  timeInForce?: TimeInForce;
  postOnly?: boolean;
  bestBid?: number;
  bestAsk?: number;
  amount: number;
}): string | null {
  const {
    symbol,
    quote,
    side,
    type,
    price,
    stopPrice,
    ocoStopPrice,
    timeInForce,
    postOnly,
    bestBid,
    bestAsk,
    amount,
  } = params;

  if (!Number.isFinite(amount) || amount <= 0) return 'Amount must be greater than 0';
  if (type !== 'market' && (!Number.isFinite(price) || price <= 0)) {
    return 'Price must be greater than 0';
  }
  if (type === 'market' && (!Number.isFinite(price) || price <= 0)) {
    return 'Invalid market price';
  }
  if (type === 'stop-limit' && (!stopPrice || !Number.isFinite(stopPrice) || stopPrice <= 0)) {
    return 'Stop price is required';
  }
  if (type === 'oco') {
    if (!ocoStopPrice || !Number.isFinite(ocoStopPrice) || ocoStopPrice <= 0) {
      return 'Stop trigger price is required for OCO';
    }
    if (!stopPrice || !Number.isFinite(stopPrice) || stopPrice <= 0) {
      return 'Stop-limit price is required for OCO';
    }
    if (price === ocoStopPrice) {
      return 'OCO limit price and stop trigger cannot match';
    }
  }
  if (type !== 'market' && postOnly && (timeInForce === 'IOC' || timeInForce === 'FOK')) {
    return 'Post-Only orders require GTC time-in-force';
  }

  const coin = COIN_BY_SYMBOL[symbol];
  if (coin) {
    if (type !== 'market' && !isStepAligned(price, coin.tickSize)) {
      return `Price must align with tick size (${coin.tickSize})`;
    }
    if ((type === 'stop-limit' || type === 'oco') && stopPrice && !isStepAligned(stopPrice, coin.tickSize)) {
      return `Stop price must align with tick size (${coin.tickSize})`;
    }
    if (type === 'oco' && ocoStopPrice && !isStepAligned(ocoStopPrice, coin.tickSize)) {
      return `Stop trigger must align with tick size (${coin.tickSize})`;
    }
    if (amount < coin.lotSize - 1e-12 || !isStepAligned(amount, coin.lotSize)) {
      return `Amount must be at least ${coin.lotSize} (lot step ${coin.lotSize})`;
    }
    const minRefPrice = type === 'oco' && stopPrice ? Math.min(price, stopPrice) : price;
    if (minRefPrice * amount < coin.minNotional - 1e-8) {
      return `Order notional must be at least ${coin.minNotional} ${quote}`;
    }
  }

  if (type !== 'market' && postOnly) {
    if (side === 'buy' && bestAsk && bestAsk > 0 && price >= bestAsk) {
      return 'Post-Only buy price cannot cross or match best ask';
    }
    if (side === 'sell' && bestBid && bestBid > 0 && price <= bestBid) {
      return 'Post-Only sell price cannot cross or match best bid';
    }
  }

  return null;
}

function mapDbOrder(r: Record<string, unknown>, meta?: LocalOrderMeta): Order {
  return {
    id: r.id as string,
    symbol: r.symbol as string,
    base: r.base as string,
    quote: r.quote as string,
    side: r.side as OrderSide,
    type: meta?.type ?? (r.type as OrderType),
    price: Number(r.price),
    stopPrice: r.stop_price != null ? Number(r.stop_price) : undefined,
    ocoStopPrice: meta?.ocoStopPrice,
    timeInForce: meta?.timeInForce,
    postOnly: meta?.postOnly,
    note: meta?.note,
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
  const orderMetaRef = useRef<Record<string, LocalOrderMeta>>({});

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
      orderMetaRef.current = {};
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
          oRes.data.map((r: Record<string, unknown>) =>
            mapDbOrder(r, orderMetaRef.current[r.id as string]),
          ),
        );
      }
      if (tRes.data) {
        setTrades(
          tRes.data.map((r: Record<string, unknown>) => mapDbTrade(r)),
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
            const order = mapDbOrder(r, orderMetaRef.current[r.id as string]);
            setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const r = payload.new as Record<string, unknown>;
            const id = r.id as string;
            const meta = orderMetaRef.current[id];
            setOrders((prev) => prev.map((o) => o.id === id ? {
              ...o,
              ...(meta ?? {}),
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
          const trade = mapDbTrade(r);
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

      const tif: TimeInForce = input.timeInForce ?? (input.type === 'market' ? 'IOC' : 'GTC');
      const postOnly = input.type === 'market' ? false : Boolean(input.postOnly);

      const validationError = validateOrderFields({
        symbol: input.symbol,
        quote: input.quote,
        side: input.side,
        type: input.type,
        price: input.price,
        stopPrice: input.stopPrice,
        ocoStopPrice: input.ocoStopPrice,
        timeInForce: tif,
        postOnly,
        bestBid: input.bestBid,
        bestAsk: input.bestAsk,
        amount: input.amount,
      });
      if (validationError) return { ok: false, error: validationError };

      const coin = COIN_BY_SYMBOL[input.symbol];
      const lockedTotal = orderLockedQuote(
        input.type,
        input.side,
        input.price,
        input.stopPrice,
        input.amount,
      );
      const effectiveTotal = input.side === 'buy' ? lockedTotal : input.amount * input.price;

      if (input.side === 'buy' && lockedTotal > balance.usdt + 1e-9) {
        return { ok: false, error: 'Insufficient USDT balance' };
      }
      if (input.side === 'sell' && input.amount > (balance[input.base] ?? 0) + 1e-12) {
        return { ok: false, error: `Insufficient ${input.base} balance` };
      }

      // Check immediate marketability for Limit IOC / FOK orders.
      const isImmediateLimit = input.type === 'limit' && (tif === 'IOC' || tif === 'FOK');
      let immediateExecPrice = input.price;
      let canMatchImmediately = false;
      if (isImmediateLimit) {
        if (input.side === 'buy') {
          const refAsk = input.bestAsk && input.bestAsk > 0 ? input.bestAsk : (coin?.price ?? 0);
          if (refAsk > 0 && input.price >= refAsk) {
            canMatchImmediately = true;
            immediateExecPrice = Math.min(input.price, refAsk);
          }
        } else {
          const refBid = input.bestBid && input.bestBid > 0 ? input.bestBid : (coin?.price ?? 0);
          if (refBid > 0 && input.price <= refBid) {
            canMatchImmediately = true;
            immediateExecPrice = Math.max(input.price, refBid);
          }
        }

        if (!canMatchImmediately) {
          if (!user) {
            const now = Date.now();
            const canceledOrder: Order = {
              id: `tmp_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              symbol: input.symbol,
              base: input.base,
              quote: input.quote,
              side: input.side,
              type: input.type,
              price: input.price,
              timeInForce: tif,
              postOnly: false,
              note: `${tif} unfilled — canceled`,
              amount: input.amount,
              filled: 0,
              total: effectiveTotal,
              status: 'canceled',
              createdAt: now,
              updatedAt: now,
            };
            setOrders((prev) => [canceledOrder, ...prev]);
          }
          return {
            ok: false,
            error: `${tif} order could not match immediately and was canceled`,
          };
        }
      }

      if (user) {
        // Keep DB spot_orders.type enum safe by sending 'stop-limit' for OCO while retaining local metadata.
        const dbType = input.type === 'oco' ? 'stop-limit' : input.type;
        const dbStopPrice =
          input.type === 'oco' ? (input.ocoStopPrice ?? input.stopPrice ?? null) : (input.stopPrice ?? null);

        const { data, error } = await supabase.rpc('place_spot_order', {
          p_symbol: input.symbol,
          p_base: input.base,
          p_quote: input.quote,
          p_side: input.side,
          p_type: dbType,
          p_price: input.price,
          p_stop_price: dbStopPrice,
          p_amount: input.amount,
        });
        if (error) return { ok: false, error: error.message };

        const payload = data as { order?: Record<string, unknown>; trade?: Record<string, unknown> | null } | null;
        const meta: LocalOrderMeta = {
          type: input.type,
          ocoStopPrice: input.ocoStopPrice,
          timeInForce: tif,
          postOnly,
          note:
            input.type === 'oco'
              ? `OCO · TP ${input.price} / SL ${input.ocoStopPrice}`
              : postOnly
                ? 'Post-Only'
                : undefined,
        };
        let createdOrder = payload?.order ? mapDbOrder(payload.order, meta) : undefined;
        let createdTrade = payload?.trade ? mapDbTrade(payload.trade) : undefined;

        if (createdOrder) {
          orderMetaRef.current[createdOrder.id] = meta;
          if (isImmediateLimit && canMatchImmediately && createdOrder.status === 'open') {
            const fillRes = await supabase.rpc('fill_spot_order', {
              p_order_id: createdOrder.id,
              p_fill_price: immediateExecPrice,
            });
            if (!fillRes.error && fillRes.data) {
              const fillPayload = fillRes.data as {
                order?: Record<string, unknown>;
                trade?: Record<string, unknown>;
              };
              const fillMeta: LocalOrderMeta = { ...meta, note: `${tif} filled immediately` };
              orderMetaRef.current[createdOrder.id] = fillMeta;
              if (fillPayload.order) createdOrder = mapDbOrder(fillPayload.order, fillMeta);
              if (fillPayload.trade) createdTrade = mapDbTrade(fillPayload.trade);
            }
          }
          const finalOrder = createdOrder;
          setOrders((prev) =>
            prev.some((o) => o.id === finalOrder.id)
              ? prev.map((o) => (o.id === finalOrder.id ? finalOrder : o))
              : [finalOrder, ...prev],
          );
        }
        if (createdTrade) {
          const finalTrade = createdTrade;
          setTrades((prev) => (prev.some((t) => t.id === finalTrade.id) ? prev : [finalTrade, ...prev]));
        }
        refreshWallets();
        return { ok: true, order: createdOrder };
      }

      // Guest demo mode — update local guestBalance accurately
      const now = Date.now();
      const makerRate = coin?.makerFee ?? settings.spotMakerFee;
      const takerRate = coin?.takerFee ?? settings.spotTakerFee;
      const id = `tmp_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

      if (input.type === 'market' || (isImmediateLimit && canMatchImmediately)) {
        const execPrice = input.type === 'market' ? input.price : immediateExecPrice;
        const execTotal = execPrice * input.amount;
        const feeRate = takerRate;
        const order: Order = {
          id,
          symbol: input.symbol,
          base: input.base,
          quote: input.quote,
          side: input.side,
          type: input.type,
          price: execPrice,
          timeInForce: tif,
          postOnly: false,
          note: isImmediateLimit ? `${tif} filled immediately` : undefined,
          amount: input.amount,
          filled: input.amount,
          total: execTotal,
          status: 'filled',
          createdAt: now,
          updatedAt: now,
        };
        const trade: TradeRecord = {
          id: `tmp_t_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          orderId: order.id,
          symbol: input.symbol,
          base: input.base,
          side: input.side,
          price: execPrice,
          amount: input.amount,
          total: execTotal,
          fee: execTotal * feeRate,
          createdAt: now,
        };
        setGuestBalance((prev) => {
          if (input.side === 'buy') {
            return {
              ...prev,
              usdt: Math.max(prev.usdt - execTotal, 0),
              [input.base]: (prev[input.base] ?? 0) + input.amount * (1 - feeRate),
            };
          }
          return {
            ...prev,
            usdt: prev.usdt + execTotal * (1 - feeRate),
            [input.base]: Math.max((prev[input.base] ?? 0) - input.amount, 0),
          };
        });
        setOrders((prev) => [order, ...prev]);
        setTrades((prev) => [trade, ...prev]);
        return { ok: true, order };
      }

      const order: Order = {
        id,
        symbol: input.symbol,
        base: input.base,
        quote: input.quote,
        side: input.side,
        type: input.type,
        price: input.price,
        stopPrice: input.stopPrice,
        ocoStopPrice: input.ocoStopPrice,
        timeInForce: tif,
        postOnly,
        note:
          input.type === 'oco'
            ? `OCO · TP ${input.price} / SL ${input.ocoStopPrice}`
            : postOnly
              ? `Post-Only · Maker ${(makerRate * 100).toFixed(2)}%`
              : undefined,
        amount: input.amount,
        filled: 0,
        total: effectiveTotal,
        status: 'open',
        createdAt: now,
        updatedAt: now,
      };
      setGuestBalance((prev) => {
        if (input.side === 'buy') {
          return { ...prev, usdt: Math.max(prev.usdt - lockedTotal, 0) };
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
      const remTotal =
        order.amount > 0
          ? (order.total * remAmount) / order.amount
          : orderLockedQuote(order.type, order.side, order.price, order.stopPrice, remAmount);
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

  const amendOrder = useCallback(
    async (id: string, patch: AmendOrderPatch): Promise<{ ok: boolean; error?: string }> => {
      const order = ordersRef.current.find((o) => o.id === id);
      if (!order || order.status !== 'open') {
        return { ok: false, error: 'Only open orders can be amended' };
      }
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (order.type === 'market') return { ok: false, error: 'Market orders cannot be amended' };

      const nextPrice = patch.price ?? order.price;
      const nextAmount = patch.amount ?? order.amount;
      const nextStopPrice = patch.stopPrice ?? order.stopPrice;
      const nextOcoStopPrice = patch.ocoStopPrice ?? order.ocoStopPrice;

      if (nextAmount <= order.filled) {
        return { ok: false, error: 'Amended amount must exceed already filled quantity' };
      }

      const validationError = validateOrderFields({
        symbol: order.symbol,
        quote: order.quote,
        side: order.side,
        type: order.type,
        price: nextPrice,
        stopPrice: nextStopPrice,
        ocoStopPrice: nextOcoStopPrice,
        timeInForce: order.timeInForce,
        postOnly: order.postOnly,
        amount: nextAmount,
      });
      if (validationError) return { ok: false, error: validationError };

      const remOld = Math.max(order.amount - order.filled, 0);
      const remNew = Math.max(nextAmount - order.filled, 0);
      const oldLockedQuote =
        order.side === 'buy'
          ? order.amount > 0
            ? (order.total * remOld) / order.amount
            : orderLockedQuote(order.type, 'buy', order.price, order.stopPrice, remOld)
          : 0;
      const newLockedQuote = orderLockedQuote(order.type, order.side, nextPrice, nextStopPrice, remNew);

      if (order.side === 'buy') {
        const deltaQuote = newLockedQuote - oldLockedQuote;
        if (deltaQuote > balance.usdt + 1e-9) {
          return { ok: false, error: 'Insufficient USDT balance to increase order' };
        }
      } else {
        const deltaBase = remNew - remOld;
        if (deltaBase > (balance[order.base] ?? 0) + 1e-12) {
          return { ok: false, error: `Insufficient ${order.base} balance to increase order` };
        }
      }

      if (user) {
        const cancelRes = await supabase.rpc('cancel_spot_order', { p_order_id: id });
        if (cancelRes.error) return { ok: false, error: cancelRes.error.message };

        const dbType = order.type === 'oco' ? 'stop-limit' : order.type;
        const dbStopPrice =
          order.type === 'oco' ? (nextOcoStopPrice ?? nextStopPrice ?? null) : (nextStopPrice ?? null);
        const placeRes = await supabase.rpc('place_spot_order', {
          p_symbol: order.symbol,
          p_base: order.base,
          p_quote: order.quote,
          p_side: order.side,
          p_type: dbType,
          p_price: nextPrice,
          p_stop_price: dbStopPrice,
          p_amount: remNew,
        });
        if (placeRes.error) {
          setOrders((prev) =>
            prev.map((o) => (o.id === id ? { ...o, status: 'canceled' as const, updatedAt: Date.now() } : o)),
          );
          refreshWallets();
          return { ok: false, error: placeRes.error.message };
        }

        const payload = placeRes.data as { order?: Record<string, unknown> } | null;
        const meta: LocalOrderMeta = {
          type: order.type,
          ocoStopPrice: nextOcoStopPrice,
          timeInForce: order.timeInForce,
          postOnly: order.postOnly,
          note:
            order.type === 'oco'
              ? `OCO · TP ${nextPrice} / SL ${nextOcoStopPrice}`
              : 'Amended',
        };
        const createdOrder = payload?.order ? mapDbOrder(payload.order, meta) : undefined;
        if (createdOrder) {
          orderMetaRef.current[createdOrder.id] = meta;
        }
        setOrders((prev) => {
          const withoutOld = prev.map((o) =>
            o.id === id ? { ...o, status: 'canceled' as const, note: 'Replaced by amend', updatedAt: Date.now() } : o,
          );
          if (!createdOrder) return withoutOld;
          return withoutOld.some((o) => o.id === createdOrder.id) ? withoutOld : [createdOrder, ...withoutOld];
        });
        refreshWallets();
        return { ok: true };
      }

      const now = Date.now();
      const nextTotal =
        order.side === 'buy'
          ? orderLockedQuote(order.type, 'buy', nextPrice, nextStopPrice, nextAmount)
          : nextAmount * nextPrice;

      setGuestBalance((prev) => {
        if (order.side === 'buy') {
          const deltaQuote = newLockedQuote - oldLockedQuote;
          return { ...prev, usdt: Math.max(prev.usdt - deltaQuote, 0) };
        }
        const deltaBase = remNew - remOld;
        return { ...prev, [order.base]: Math.max((prev[order.base] ?? 0) - deltaBase, 0) };
      });

      setOrders((prev) =>
        prev.map((o) =>
          o.id === id
            ? {
                ...o,
                price: nextPrice,
                amount: nextAmount,
                stopPrice: nextStopPrice,
                ocoStopPrice: nextOcoStopPrice,
                total: nextTotal,
                note:
                  o.type === 'oco'
                    ? `OCO · TP ${nextPrice} / SL ${nextOcoStopPrice}`
                    : o.note,
                updatedAt: now,
              }
            : o,
        ),
      );
      return { ok: true };
    },
    [balance, user, profile?.frozen, refreshWallets],
  );

  const cancelAllOrders = useCallback(
    async (symbol?: string) => {
      if (profile?.frozen) return;
      const targets = ordersRef.current.filter(
        (o) => o.status === 'open' && (!symbol || o.symbol === symbol),
      );
      if (targets.length === 0) return;

      if (user) {
        const canceledIds = new Set<string>();
        await Promise.all(
          targets.map(async (o) => {
            const { error } = await supabase.rpc('cancel_spot_order', { p_order_id: o.id });
            if (!error) canceledIds.add(o.id);
          }),
        );
        if (canceledIds.size > 0) {
          const now = Date.now();
          setOrders((prev) =>
            prev.map((o) =>
              canceledIds.has(o.id) ? { ...o, status: 'canceled' as const, updatedAt: now } : o,
            ),
          );
          refreshWallets();
        }
        return;
      }

      const targetIds = new Set(targets.map((o) => o.id));
      const now = Date.now();
      setGuestBalance((prev) => {
        const next = { ...prev };
        for (const o of targets) {
          const remAmount = Math.max(o.amount - o.filled, 0);
          if (o.side === 'buy') {
            const remTotal =
              o.amount > 0
                ? (o.total * remAmount) / o.amount
                : orderLockedQuote(o.type, 'buy', o.price, o.stopPrice, remAmount);
            next.usdt = next.usdt + remTotal;
          } else {
            next[o.base] = (next[o.base] ?? 0) + remAmount;
          }
        }
        return next;
      });
      setOrders((prev) =>
        prev.map((o) =>
          targetIds.has(o.id) ? { ...o, status: 'canceled' as const, updatedAt: now } : o,
        ),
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
      const coin = COIN_BY_SYMBOL[symbol];
      const makerRate = coin?.makerFee ?? settings.spotMakerFee;
      const takerRate = coin?.takerFee ?? settings.spotTakerFee;

      const matched: {
        order: Order;
        execPrice: number;
        execAmount: number;
        execTotal: number;
        fee: number;
        feeRate: number;
      }[] = [];

      for (const o of open) {
        if (user && fillingIdsRef.current.has(o.id)) continue;
        let shouldFill = false;
        let execPrice = o.price;
        let feeRate = makerRate;
        let fillNote = o.note;

        if (o.type === 'limit') {
          if (o.side === 'buy' && lastPrice <= o.price) shouldFill = true;
          if (o.side === 'sell' && lastPrice >= o.price) shouldFill = true;
        } else if (o.type === 'stop-limit') {
          if (o.side === 'buy' && lastPrice >= (o.stopPrice ?? Infinity)) {
            shouldFill = true;
            feeRate = o.postOnly ? makerRate : takerRate;
          }
          if (o.side === 'sell' && lastPrice <= (o.stopPrice ?? 0)) {
            shouldFill = true;
            feeRate = o.postOnly ? makerRate : takerRate;
          }
        } else if (o.type === 'oco') {
          const hitProfitLeg =
            (o.side === 'buy' && lastPrice <= o.price) ||
            (o.side === 'sell' && lastPrice >= o.price);
          const hitStopLeg =
            o.ocoStopPrice !== undefined &&
            ((o.side === 'buy' && lastPrice >= o.ocoStopPrice) ||
              (o.side === 'sell' && lastPrice <= o.ocoStopPrice));

          if (hitProfitLeg) {
            shouldFill = true;
            execPrice = o.price;
            feeRate = makerRate;
            fillNote = 'OCO Limit leg filled';
          } else if (hitStopLeg) {
            shouldFill = true;
            execPrice = o.stopPrice ?? o.ocoStopPrice ?? o.price;
            feeRate = o.postOnly ? makerRate : takerRate;
            fillNote = 'OCO Stop leg filled';
          }
        }

        if (!shouldFill) continue;

        const execAmount = Math.max(o.amount - o.filled, 0);
        if (execAmount <= 0) continue;
        const execTotal = execAmount * execPrice;
        const fee = execTotal * feeRate;
        matched.push({
          order: {
            ...o,
            price: execPrice,
            total: execTotal,
            filled: o.amount,
            status: 'filled' as const,
            note: fillNote,
            updatedAt: now,
          },
          execPrice,
          execAmount,
          execTotal,
          fee,
          feeRate,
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
                p_fill_price: m.execPrice,
              });
              if (!error && data) {
                const payload = data as { order?: Record<string, unknown>; trade?: Record<string, unknown> };
                if (m.order.note) {
                  orderMetaRef.current[m.order.id] = {
                    ...(orderMetaRef.current[m.order.id] ?? {}),
                    note: m.order.note,
                  };
                }
                if (payload.order) {
                  const updated = mapDbOrder(payload.order, orderMetaRef.current[m.order.id]);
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
      const prevById = new Map(open.map((o) => [o.id, o]));
      setOrders((prev) =>
        prev.map((o) => matched.find((m) => m.order.id === o.id)?.order ?? o),
      );
      setGuestBalance((prev) => {
        const next = { ...prev };
        for (const m of matched) {
          const orig = prevById.get(m.order.id);
          if (m.order.side === 'buy') {
            const locked = orig?.total ?? m.execTotal;
            const refund = Math.max(locked - m.execTotal, 0);
            next.usdt = next.usdt + refund;
            next[m.order.base] = (next[m.order.base] ?? 0) + m.execAmount * (1 - m.feeRate);
          } else {
            next.usdt = next.usdt + m.execTotal * (1 - m.feeRate);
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
        price: m.execPrice,
        amount: m.execAmount,
        total: m.execTotal,
        fee: m.fee,
        createdAt: now,
      }));
      setTrades((prev) => [...newTrades, ...prev]);
    },
    [user, profile?.frozen, settings.pausedPairs, settings.spotMakerFee, settings.spotTakerFee, refreshWallets],
  );

  const value = useMemo(
    () => ({
      balance,
      orders,
      trades,
      placeOrder,
      cancelOrder,
      amendOrder,
      cancelAllOrders,
      matchOrders,
    }),
    [balance, orders, trades, placeOrder, cancelOrder, amendOrder, cancelAllOrders, matchOrders],
  );

  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders(): OrdersContextValue {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error('useOrders must be used within an OrdersProvider');
  return ctx;
}
