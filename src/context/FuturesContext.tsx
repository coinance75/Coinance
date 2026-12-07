import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  ActiveCopy,
  FuturesFillRecord,
  FuturesOrder,
  FuturesOrderType,
  FuturesPosition,
  MarginMode,
  PositionSide,
} from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';

const STARTING_FUTURES_BALANCE = 10_000;
const MAINTENANCE_MARGIN_RATE = 0.005; // 0.5%
const MAX_FILLS_HISTORY = 250;
const MAX_ORDERS_HISTORY = 250;

export interface PositionMetrics {
  pnl: number;
  pnlPct: number;
  roe: number;
  markPrice: number;
  liquidationPrice: number;
  marginRatio: number;
  liquidated: boolean;
}

export interface OpenPositionInput {
  symbol: string;
  base: string;
  side: PositionSide;
  marginMode: MarginMode;
  leverage: number;
  margin: number;
  entryPrice: number;
  tp?: number;
  sl?: number;
  maxLeverage?: number;
  orderId?: string;
  orderType?: FuturesOrderType;
  skipFillRecord?: boolean;
  ignoreOrderReservationId?: string;
}

export interface PlaceFuturesOrderInput {
  symbol: string;
  base?: string;
  quote?: string;
  side: PositionSide;
  type: FuturesOrderType;
  marginMode: MarginMode;
  leverage: number;
  margin: number;
  price: number;
  triggerPrice?: number;
  tp?: number;
  sl?: number;
  reduceOnly?: boolean;
  maxLeverage?: number;
}

export interface AmendFuturesOrderPatch {
  price?: number;
  triggerPrice?: number;
  margin?: number;
  tp?: number;
  sl?: number;
}

export interface ClosePositionResult {
  ok: boolean;
  error?: string;
  realizedPnl?: number;
}

export interface AddCopyInput {
  traderId: string;
  traderName: string;
  amount: number;
  stopLossPct: number;
}

export interface FuturesContextValue {
  futuresBalance: number;
  availableMargin: number;
  reservedOrderMargin: number;
  marginMode: MarginMode;
  leverage: number;
  positions: FuturesPosition[];
  futuresOrders: FuturesOrder[];
  futuresFills: FuturesFillRecord[];
  copies: ActiveCopy[];
  setMarginMode: (m: MarginMode) => void;
  setLeverage: (l: number) => void;
  openPosition: (input: OpenPositionInput) => Promise<{ ok: boolean; error?: string; position?: FuturesPosition }>;
  closePosition: (
    id: string,
    markPrice?: number,
    isLiquidation?: boolean,
    options?: { skipFillRecord?: boolean },
  ) => Promise<ClosePositionResult>;
  partialClosePosition: (id: string, ratio: number, markPrice?: number) => Promise<ClosePositionResult>;
  reversePosition: (id: string, markPrice?: number) => Promise<{ ok: boolean; error?: string }>;
  placeFuturesOrder: (
    input: PlaceFuturesOrderInput,
  ) => Promise<{ ok: boolean; error?: string; order?: FuturesOrder }>;
  cancelFuturesOrder: (id: string) => void;
  amendFuturesOrder: (id: string, patch: AmendFuturesOrderPatch) => { ok: boolean; error?: string };
  cancelAllFuturesOrders: (symbol?: string) => void;
  matchFuturesOrders: (symbol: string, markPrice: number) => void;
  updateTPSL: (id: string, tp: number, sl: number) => void;
  adjustPositionLeverage: (
    id: string,
    newLeverage: number,
    maxLeverage?: number,
  ) => Promise<{ ok: boolean; error?: string }>;
  adjustPositionMargin: (id: string, deltaMargin: number) => Promise<{ ok: boolean; error?: string }>;
  addCopy: (input: AddCopyInput) => Promise<{ ok: boolean; error?: string }>;
  removeCopy: (id: string) => Promise<void>;
  computeMetrics: (pos: FuturesPosition, markPrice: number) => PositionMetrics;
}

const FuturesContext = createContext<FuturesContextValue | null>(null);

function tsToMs(ts: string): number {
  return new Date(ts).getTime();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function resolveMaxLeverage(symbol: string, explicitMax?: number): number {
  const coinMax = COIN_BY_SYMBOL[symbol]?.maxLeverage ?? 125;
  if (explicitMax !== undefined && Number.isFinite(explicitMax) && explicitMax >= 1) {
    return Math.min(125, Math.max(1, Math.floor(explicitMax)));
  }
  return Math.min(125, Math.max(1, Math.floor(coinMax)));
}

function resolveQuote(symbol: string, fallback?: string): string {
  if (fallback) return fallback;
  return (
    COIN_BY_SYMBOL[symbol]?.quote ??
    (symbol.endsWith('USD') && !symbol.endsWith('USDT') ? 'USD' : 'USDT')
  );
}

function mapDbPosition(r: Record<string, unknown>): FuturesPosition {
  return {
    id: r.id as string,
    symbol: r.symbol as string,
    base: r.base as string,
    side: r.side as PositionSide,
    marginMode: r.margin_mode as MarginMode,
    leverage: Number(r.leverage),
    margin: Number(r.margin),
    size: Number(r.size),
    qty: Number(r.qty),
    entryPrice: Number(r.entry_price),
    tp: Number(r.tp),
    sl: Number(r.sl),
    openedAt: tsToMs(r.opened_at as string),
  };
}

function mapDbCopy(r: Record<string, unknown>): ActiveCopy {
  return {
    id: r.id as string,
    traderId: r.trader_id as string,
    traderName: r.trader_name as string,
    amount: Number(r.amount),
    stopLossPct: Number(r.stop_loss_pct),
    pnl: Number(r.pnl),
    startedAt: tsToMs(r.started_at as string),
  };
}

export function FuturesProvider({
  children,
  initialBalance,
}: {
  children: ReactNode;
  initialBalance?: number;
}) {
  const { user, profile } = useAuth();
  const { getBalance, settings, refresh: refreshWallets } = useWallet();

  const [guestAvailableMargin, setGuestAvailableMargin] = useState<number>(
    initialBalance ?? STARTING_FUTURES_BALANCE,
  );
  const [marginMode, setMarginMode] = useState<MarginMode>('cross');
  const [leverage, setLeverage] = useState<number>(20);
  const [positions, setPositions] = useState<FuturesPosition[]>([]);
  const [futuresOrders, setFuturesOrders] = useState<FuturesOrder[]>([]);
  const [futuresFills, setFuturesFills] = useState<FuturesFillRecord[]>([]);
  const [copies, setCopies] = useState<ActiveCopy[]>([]);

  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const futuresOrdersRef = useRef(futuresOrders);
  futuresOrdersRef.current = futuresOrders;
  const executingOrderIdsRef = useRef<Set<string>>(new Set());
  const triggerDirectionRef = useRef<Map<string, 'above' | 'below'>>(new Map());

  // Raw free USDT in futures wallet before subtracting pending open order reservations.
  const rawAvailableMargin = user ? getBalance('USDT', 'futures') : guestAvailableMargin;
  const rawAvailableMarginRef = useRef(rawAvailableMargin);
  rawAvailableMarginRef.current = rawAvailableMargin;

  const reservedOrderMargin = useMemo(
    () =>
      futuresOrders.reduce(
        (sum, o) => (o.status === 'open' && !o.reduceOnly ? sum + o.margin + o.fee : sum),
        0,
      ),
    [futuresOrders],
  );

  const availableMargin = Math.max(rawAvailableMargin - reservedOrderMargin, 0);

  const appendFill = useCallback(
    (fill: Omit<FuturesFillRecord, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => {
      const record: FuturesFillRecord = {
        id: fill.id ?? makeId('ffill'),
        orderId: fill.orderId,
        symbol: fill.symbol,
        base: fill.base,
        quote: fill.quote,
        side: fill.side,
        type: fill.type,
        action: fill.action,
        price: fill.price,
        qty: fill.qty,
        notional: fill.notional,
        fee: fill.fee,
        realizedPnl: fill.realizedPnl,
        createdAt: fill.createdAt ?? Date.now(),
      };
      setFuturesFills((prev) => [record, ...prev].slice(0, MAX_FILLS_HISTORY));
    },
    [],
  );

  const prependOrder = useCallback((order: FuturesOrder) => {
    setFuturesOrders((prev) => [order, ...prev].slice(0, MAX_ORDERS_HISTORY));
  }, []);

  // Load positions + copies from Supabase and subscribe to realtime.
  useEffect(() => {
    if (!user) {
      setPositions([]);
      setCopies([]);
      setFuturesOrders([]);
      setFuturesFills([]);
      triggerDirectionRef.current.clear();
      return;
    }

    let cancelled = false;

    (async () => {
      const [pRes, cRes] = await Promise.all([
        supabase
          .from('futures_positions')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'open')
          .order('opened_at', { ascending: false }),
        supabase
          .from('copy_trades')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .order('started_at', { ascending: false }),
      ]);

      if (cancelled) return;

      if (pRes.data) {
        setPositions(pRes.data.map((r: Record<string, unknown>) => mapDbPosition(r)));
      }
      if (cRes.data) {
        setCopies(cRes.data.map((r: Record<string, unknown>) => mapDbCopy(r)));
      }
    })();

    const posChannel = supabase
      .channel('fut_pos_rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'futures_positions', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const r = payload.new as Record<string, unknown> | null;
          if (payload.eventType === 'INSERT' && r && r.status === 'open') {
            const pos = mapDbPosition(r);
            setPositions((prev) => (prev.some((p) => p.id === pos.id) ? prev : [pos, ...prev]));
          } else if (payload.eventType === 'UPDATE' && r) {
            const id = r.id as string;
            if (r.status === 'closed') {
              setPositions((prev) => prev.filter((p) => p.id !== id));
            } else {
              setPositions((prev) =>
                prev.map((p) =>
                  p.id === id
                    ? {
                        ...p,
                        tp: Number(r.tp),
                        sl: Number(r.sl),
                        margin: Number(r.margin),
                        size: Number(r.size),
                        qty: Number(r.qty),
                        leverage: Number(r.leverage),
                      }
                    : p,
                ),
              );
            }
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as Record<string, unknown>).id as string;
            setPositions((prev) => prev.filter((p) => p.id !== id));
          }
        },
      )
      .subscribe();

    const copyChannel = supabase
      .channel('copy_trades_rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'copy_trades', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const r = payload.new as Record<string, unknown> | null;
          if (payload.eventType === 'INSERT' && r && r.status === 'active') {
            const copy = mapDbCopy(r);
            setCopies((prev) => (prev.some((c) => c.id === copy.id) ? prev : [copy, ...prev]));
          } else if (payload.eventType === 'UPDATE' && r) {
            const id = r.id as string;
            if (r.status === 'stopped') {
              setCopies((prev) => prev.filter((c) => c.id !== id));
            } else {
              setCopies((prev) =>
                prev.map((c) => (c.id === id ? { ...c, pnl: Number(r.pnl), amount: Number(r.amount) } : c)),
              );
            }
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as Record<string, unknown>).id as string;
            setCopies((prev) => prev.filter((c) => c.id !== id));
          }
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(posChannel);
      supabase.removeChannel(copyChannel);
    };
  }, [user]);

  const computeMetrics = useCallback((pos: FuturesPosition, markPrice: number): PositionMetrics => {
    const dir = pos.side === 'long' ? 1 : -1;
    const pnl = (markPrice - pos.entryPrice) * pos.qty * dir;
    const pnlPct = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;
    const roe = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;

    const mmr = MAINTENANCE_MARGIN_RATE;
    const priceMoveToLiq = pos.qty > 0 ? (pos.margin * (1 - mmr)) / pos.qty : 0;
    const liquidationPrice =
      pos.side === 'long'
        ? Math.max(pos.entryPrice - priceMoveToLiq, 0)
        : pos.entryPrice + priceMoveToLiq;

    const marginRatio =
      pos.margin > 0 ? (Math.abs(pnl) > 0 && pnl < 0 ? (mmr * pos.margin) / (pos.margin + pnl) : 0) : 0;

    const liquidated =
      pos.side === 'long' ? markPrice <= liquidationPrice : markPrice >= liquidationPrice;

    return { pnl, pnlPct, roe, markPrice, liquidationPrice, marginRatio, liquidated };
  }, []);

  const lockedMargin = useMemo(
    () => positions.reduce((s, p) => s + p.margin, 0),
    [positions],
  );
  const lockedCopy = useMemo(() => copies.reduce((s, c) => s + c.amount, 0), [copies]);
  // Total futures balance = free rawAvailableMargin + margin locked in open positions & active copies.
  const futuresBalance = rawAvailableMargin + lockedMargin + lockedCopy;

  const updateTPSL = useCallback(
    (id: string, tp: number, sl: number) => {
      setPositions((prev) => prev.map((p) => (p.id === id ? { ...p, tp, sl } : p)));
      if (user) {
        (async () => {
          if (!id.startsWith('tmp_')) {
            await supabase.from('futures_positions').update({ tp, sl }).eq('id', id);
          }
        })();
      }
    },
    [user],
  );

  const openPosition = useCallback(
    async (
      input: OpenPositionInput,
    ): Promise<{ ok: boolean; error?: string; position?: FuturesPosition }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (settings.pausedPairs.includes(input.symbol)) {
        return { ok: false, error: `${input.symbol} trading is currently paused` };
      }
      const maxLev = resolveMaxLeverage(input.symbol, input.maxLeverage);
      if (!Number.isFinite(input.margin) || input.margin <= 0) {
        return { ok: false, error: 'Margin must be greater than 0' };
      }
      if (!Number.isFinite(input.leverage) || input.leverage < 1 || input.leverage > maxLev) {
        return { ok: false, error: `Leverage must be between 1x and ${maxLev}x for ${input.symbol}` };
      }
      if (!Number.isFinite(input.entryPrice) || input.entryPrice <= 0) {
        return { ok: false, error: 'Invalid entry price' };
      }

      const orderType = input.orderType ?? 'market';
      const feeRate = orderType === 'limit' ? settings.futuresMakerFee : settings.futuresTakerFee;
      const size = input.margin * input.leverage;
      const openFee = size * feeRate;
      const otherReserved = futuresOrdersRef.current.reduce((sum, o) => {
        if (o.status !== 'open' || o.reduceOnly || o.id === input.ignoreOrderReservationId) {
          return sum;
        }
        return sum + o.margin + o.fee;
      }, 0);
      const effectiveFreeMargin = Math.max(rawAvailableMarginRef.current - otherReserved, 0);

      if (input.margin + openFee > effectiveFreeMargin + 1e-6) {
        return { ok: false, error: 'Insufficient available margin (including opening fee)' };
      }

      const tp = Math.max(input.tp ?? 0, 0);
      const sl = Math.max(input.sl ?? 0, 0);
      const quote = resolveQuote(input.symbol);
      const qty = size / input.entryPrice;

      if (user) {
        const { data, error } = await supabase.rpc('open_futures_position', {
          p_symbol: input.symbol,
          p_base: input.base,
          p_side: input.side,
          p_margin_mode: input.marginMode,
          p_leverage: input.leverage,
          p_margin: input.margin,
          p_entry_price: input.entryPrice,
        });
        if (error) return { ok: false, error: error.message };
        let createdPos: FuturesPosition | undefined;
        if (data) {
          createdPos = mapDbPosition(data as Record<string, unknown>);
          if (tp > 0 || sl > 0) {
            createdPos = { ...createdPos, tp, sl };
          }
          const finalPos = createdPos;
          setPositions((prev) => (prev.some((p) => p.id === finalPos.id) ? prev : [finalPos, ...prev]));
          if (tp > 0 || sl > 0) {
            updateTPSL(finalPos.id, tp, sl);
          }
        }
        if (!input.skipFillRecord) {
          appendFill({
            orderId: input.orderId ?? createdPos?.id ?? makeId('ford'),
            symbol: input.symbol,
            base: input.base,
            quote,
            side: input.side,
            type: orderType,
            action: 'open',
            price: input.entryPrice,
            qty,
            notional: size,
            fee: openFee,
            realizedPnl: 0,
          });
        }
        refreshWallets();
        return { ok: true, position: createdPos };
      }

      // Guest demo mode
      const now = Date.now();
      const pos: FuturesPosition = {
        id: makeId('tmp'),
        symbol: input.symbol,
        base: input.base,
        side: input.side,
        marginMode: input.marginMode,
        leverage: input.leverage,
        margin: input.margin,
        size,
        qty,
        entryPrice: input.entryPrice,
        tp,
        sl,
        openedAt: now,
      };
      setGuestAvailableMargin((prev) => Math.max(prev - (input.margin + openFee), 0));
      setPositions((prev) => [pos, ...prev]);

      if (!input.skipFillRecord) {
        appendFill({
          orderId: input.orderId ?? pos.id,
          symbol: input.symbol,
          base: input.base,
          quote,
          side: input.side,
          type: orderType,
          action: 'open',
          price: input.entryPrice,
          qty,
          notional: size,
          fee: openFee,
          realizedPnl: 0,
          createdAt: now,
        });
      }
      return { ok: true, position: pos };
    },
    [
      user,
      profile?.frozen,
      settings.pausedPairs,
      settings.futuresMakerFee,
      settings.futuresTakerFee,
      refreshWallets,
      updateTPSL,
      appendFill,
    ],
  );

  const closePosition = useCallback(
    async (
      id: string,
      markPrice?: number,
      isLiquidation = false,
      options?: { skipFillRecord?: boolean },
    ): Promise<ClosePositionResult> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };
      const mp = markPrice ?? pos.entryPrice;
      const dir = pos.side === 'long' ? 1 : -1;
      const realizedPnl = (mp - pos.entryPrice) * pos.qty * dir;
      const fee = isLiquidation ? 0 : pos.size * settings.futuresTakerFee;
      const returnAmount = isLiquidation ? 0 : Math.max(pos.margin + realizedPnl - fee, 0);
      const quote = resolveQuote(pos.symbol);

      if (user) {
        const { data, error } = await supabase.rpc('close_futures_position', {
          p_position_id: id,
          p_mark_price: mp,
          p_is_liquidation: isLiquidation,
        });
        if (error) return { ok: false, error: error.message };
        const finalPnl = data != null ? Number(data) : realizedPnl;
        setPositions((prev) => prev.filter((p) => p.id !== id));
        if (!options?.skipFillRecord) {
          appendFill({
            orderId: id,
            symbol: pos.symbol,
            base: pos.base,
            quote,
            side: pos.side,
            type: 'market',
            action: isLiquidation ? 'liquidation' : 'close',
            price: mp,
            qty: pos.qty,
            notional: pos.size,
            fee,
            realizedPnl: finalPnl,
          });
        }
        refreshWallets();
        return { ok: true, realizedPnl: finalPnl };
      }

      // Guest demo mode — settle margin + PnL - fee back to guestAvailableMargin
      setGuestAvailableMargin((prev) => prev + returnAmount);
      setPositions((prev) => prev.filter((p) => p.id !== id));
      if (!options?.skipFillRecord) {
        appendFill({
          orderId: id,
          symbol: pos.symbol,
          base: pos.base,
          quote,
          side: pos.side,
          type: 'market',
          action: isLiquidation ? 'liquidation' : 'close',
          price: mp,
          qty: pos.qty,
          notional: pos.size,
          fee,
          realizedPnl,
        });
      }
      return { ok: true, realizedPnl };
    },
    [user, profile?.frozen, settings.futuresTakerFee, refreshWallets, appendFill],
  );

  const partialClosePosition = useCallback(
    async (id: string, ratio: number, markPrice?: number): Promise<ClosePositionResult> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
        return { ok: false, error: 'Partial close ratio must be between 0 and 1' };
      }
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };

      if (ratio >= 0.9999) {
        return closePosition(id, markPrice, false);
      }

      const mp = markPrice ?? pos.entryPrice;
      const dir = pos.side === 'long' ? 1 : -1;
      const closedQty = pos.qty * ratio;
      const closedSize = pos.size * ratio;
      const closedMargin = pos.margin * ratio;
      const realizedPnl = (mp - pos.entryPrice) * closedQty * dir;
      const fee = closedSize * settings.futuresTakerFee;
      const returnAmount = Math.max(closedMargin + realizedPnl - fee, 0);

      const remainingMargin = Math.max(pos.margin - closedMargin, 0);
      const remainingSize = Math.max(pos.size - closedSize, 0);
      const remainingQty = Math.max(pos.qty - closedQty, 0);
      const quote = resolveQuote(pos.symbol);

      if (user && !id.startsWith('tmp_')) {
        const { data: wallet, error: wErr } = await supabase
          .from('wallets')
          .select('id, balance, locked')
          .eq('user_id', user.id)
          .eq('asset', 'USDT')
          .eq('wallet_type', 'futures')
          .single();
        if (wErr || !wallet) {
          return { ok: false, error: wErr?.message ?? 'Futures wallet not found' };
        }
        const curBal = Number(wallet.balance);
        const curLocked = Number(wallet.locked);
        const nextBal = curBal + returnAmount;
        const nextLocked = Math.max(curLocked - closedMargin, 0);

        const { error: posErr } = await supabase
          .from('futures_positions')
          .update({ margin: remainingMargin, size: remainingSize, qty: remainingQty })
          .eq('id', id)
          .eq('user_id', user.id);
        if (posErr) return { ok: false, error: posErr.message };

        const { error: balErr } = await supabase
          .from('wallets')
          .update({ balance: nextBal, locked: nextLocked })
          .eq('id', wallet.id);
        if (balErr) return { ok: false, error: balErr.message };

        setPositions((prev) =>
          prev.map((p) =>
            p.id === id
              ? { ...p, margin: remainingMargin, size: remainingSize, qty: remainingQty }
              : p,
          ),
        );
        refreshWallets();
      } else {
        setGuestAvailableMargin((prev) => prev + returnAmount);
        setPositions((prev) =>
          prev.map((p) =>
            p.id === id
              ? { ...p, margin: remainingMargin, size: remainingSize, qty: remainingQty }
              : p,
          ),
        );
      }

      appendFill({
        orderId: id,
        symbol: pos.symbol,
        base: pos.base,
        quote,
        side: pos.side,
        type: 'market',
        action: 'partial-close',
        price: mp,
        qty: closedQty,
        notional: closedSize,
        fee,
        realizedPnl,
      });

      return { ok: true, realizedPnl };
    },
    [profile?.frozen, closePosition, settings.futuresTakerFee, user, refreshWallets, appendFill],
  );

  const reversePosition = useCallback(
    async (id: string, markPrice?: number): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };
      const mp = markPrice && markPrice > 0 ? markPrice : pos.entryPrice;
      const oppositeSide: PositionSide = pos.side === 'long' ? 'short' : 'long';
      const dir = pos.side === 'long' ? 1 : -1;
      const realizedPnl = (mp - pos.entryPrice) * pos.qty * dir;
      const closeFee = pos.size * settings.futuresTakerFee;
      const returnAmount = Math.max(pos.margin + realizedPnl - closeFee, 0);

      const newMargin = pos.size / Math.max(pos.leverage, 1);
      const openFee = pos.size * settings.futuresTakerFee;
      const otherReserved = futuresOrdersRef.current.reduce(
        (sum, o) => (o.status === 'open' && !o.reduceOnly ? sum + o.margin + o.fee : sum),
        0,
      );
      const projectedFreeAfterClose =
        Math.max(rawAvailableMarginRef.current - otherReserved, 0) + returnAmount;

      if (newMargin + openFee > projectedFreeAfterClose + 1e-6) {
        return {
          ok: false,
          error: 'Insufficient equity after closing to reverse at the same notional',
        };
      }

      const closeRes = await closePosition(id, mp, false, { skipFillRecord: true });
      if (!closeRes.ok) {
        return { ok: false, error: closeRes.error ?? 'Failed to close existing position' };
      }

      const maxLev = resolveMaxLeverage(pos.symbol);
      const nextLev = Math.min(pos.leverage, maxLev);
      const adjustedMargin = pos.size / nextLev;

      const openRes = await openPosition({
        symbol: pos.symbol,
        base: pos.base,
        side: oppositeSide,
        marginMode: pos.marginMode,
        leverage: nextLev,
        margin: adjustedMargin,
        entryPrice: mp,
        maxLeverage: maxLev,
        skipFillRecord: true,
      });

      const quote = resolveQuote(pos.symbol);
      appendFill({
        orderId: id,
        symbol: pos.symbol,
        base: pos.base,
        quote,
        side: pos.side,
        type: 'market',
        action: 'reverse',
        price: mp,
        qty: pos.qty,
        notional: pos.size,
        fee: closeFee,
        realizedPnl: closeRes.realizedPnl ?? realizedPnl,
      });

      if (!openRes.ok) {
        return { ok: false, error: openRes.error ?? 'Closed position, but failed to open reverse leg' };
      }

      const newQty = pos.size / mp;
      appendFill({
        orderId: openRes.position?.id ?? makeId('rev'),
        symbol: pos.symbol,
        base: pos.base,
        quote,
        side: oppositeSide,
        type: 'market',
        action: 'reverse',
        price: mp,
        qty: newQty,
        notional: pos.size,
        fee: openFee,
        realizedPnl: 0,
      });

      return { ok: true };
    },
    [profile?.frozen, settings.futuresTakerFee, closePosition, openPosition, appendFill],
  );

  const executeOrderFill = useCallback(
    async (order: FuturesOrder, execPrice: number): Promise<{ ok: boolean; error?: string }> => {
      const maxLev = resolveMaxLeverage(order.symbol);

      if (order.reduceOnly) {
        const oppositePos = positionsRef.current.find(
          (p) => p.symbol === order.symbol && p.side !== order.side,
        );
        if (!oppositePos) {
          return {
            ok: false,
            error: `Reduce-only ${order.side} requires an open ${
              order.side === 'long' ? 'short' : 'long'
            } position on ${order.symbol}`,
          };
        }
        const orderNotional = order.margin * order.leverage;
        const ratio = Math.min(1, Math.max(0.0001, orderNotional / Math.max(oppositePos.size, 1e-9)));
        const res = await partialClosePosition(oppositePos.id, ratio, execPrice);
        return { ok: res.ok, error: res.error };
      }

      const res = await openPosition({
        symbol: order.symbol,
        base: order.base,
        side: order.side,
        marginMode: order.marginMode,
        leverage: order.leverage,
        margin: order.margin,
        entryPrice: execPrice,
        tp: order.tp,
        sl: order.sl,
        maxLeverage: maxLev,
        orderId: order.id,
        orderType: order.type,
        ignoreOrderReservationId: order.id,
      });
      return { ok: res.ok, error: res.error };
    },
    [openPosition, partialClosePosition],
  );

  const placeFuturesOrder = useCallback(
    async (
      input: PlaceFuturesOrderInput,
    ): Promise<{ ok: boolean; error?: string; order?: FuturesOrder }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (settings.pausedPairs.includes(input.symbol)) {
        return { ok: false, error: `${input.symbol} trading is currently paused` };
      }

      const coin = COIN_BY_SYMBOL[input.symbol];
      const base = input.base ?? coin?.base ?? input.symbol.replace(/USDT$|USD$|-USDT-SWAP$/, '');
      const quote = resolveQuote(input.symbol, input.quote);
      const minNotional = coin?.minNotional ?? 10;
      const maxLev = resolveMaxLeverage(input.symbol, input.maxLeverage);

      if (!Number.isFinite(input.leverage) || input.leverage < 1 || input.leverage > maxLev) {
        return {
          ok: false,
          error: `Leverage must be between 1x and ${maxLev}x for ${input.symbol}`,
        };
      }

      if (!Number.isFinite(input.margin) || input.margin <= 0) {
        return { ok: false, error: 'Margin must be greater than 0' };
      }

      if ((input.type === 'stop' || input.type === 'trigger') && (!input.triggerPrice || input.triggerPrice <= 0)) {
        return { ok: false, error: 'Enter a valid trigger price' };
      }

      const execPrice =
        input.price > 0
          ? input.price
          : input.triggerPrice && input.triggerPrice > 0
            ? input.triggerPrice
            : 0;
      if (!Number.isFinite(execPrice) || execPrice <= 0) {
        return { ok: false, error: 'Enter a valid execution price' };
      }

      const notional = input.margin * input.leverage;
      if (notional < minNotional - 1e-6) {
        return { ok: false, error: `Minimum order notional is ${minNotional} USDT` };
      }

      if (input.reduceOnly) {
        const oppositePos = positionsRef.current.find(
          (p) => p.symbol === input.symbol && p.side !== input.side,
        );
        if (!oppositePos) {
          return {
            ok: false,
            error: `Reduce-only order requires an active ${
              input.side === 'long' ? 'Short' : 'Long'
            } position on ${input.symbol}`,
          };
        }
      }

      const feeRate = input.type === 'limit' ? settings.futuresMakerFee : settings.futuresTakerFee;
      const estFee = notional * feeRate;
      const currentReserved = futuresOrdersRef.current.reduce(
        (sum, o) => (o.status === 'open' && !o.reduceOnly ? sum + o.margin + o.fee : sum),
        0,
      );
      const freeMargin = Math.max(rawAvailableMarginRef.current - currentReserved, 0);

      if (!input.reduceOnly && input.margin + estFee > freeMargin + 1e-6) {
        return { ok: false, error: 'Insufficient available margin (including fee)' };
      }

      const now = Date.now();
      const qty = notional / execPrice;
      const orderId = makeId('ford');

      if (input.type === 'market') {
        const marketOrder: FuturesOrder = {
          id: orderId,
          symbol: input.symbol,
          base,
          quote,
          side: input.side,
          type: 'market',
          marginMode: input.marginMode,
          leverage: input.leverage,
          margin: input.margin,
          price: execPrice,
          tp: Math.max(input.tp ?? 0, 0),
          sl: Math.max(input.sl ?? 0, 0),
          reduceOnly: Boolean(input.reduceOnly),
          qty,
          filledQty: qty,
          fee: estFee,
          status: 'filled',
          createdAt: now,
          updatedAt: now,
        };

        const execRes = await executeOrderFill(marketOrder, execPrice);
        if (!execRes.ok) {
          return { ok: false, error: execRes.error ?? 'Order execution failed' };
        }
        prependOrder(marketOrder);
        return { ok: true, order: marketOrder };
      }

      // Queued limit, stop, or trigger order
      const queuedOrder: FuturesOrder = {
        id: orderId,
        symbol: input.symbol,
        base,
        quote,
        side: input.side,
        type: input.type,
        marginMode: input.marginMode,
        leverage: input.leverage,
        margin: input.margin,
        price: execPrice,
        ...(input.triggerPrice !== undefined && input.triggerPrice > 0
          ? { triggerPrice: input.triggerPrice }
          : {}),
        tp: Math.max(input.tp ?? 0, 0),
        sl: Math.max(input.sl ?? 0, 0),
        reduceOnly: Boolean(input.reduceOnly),
        qty,
        filledQty: 0,
        fee: estFee,
        status: 'open',
        createdAt: now,
        updatedAt: now,
      };

      if ((input.type === 'stop' || input.type === 'trigger') && input.triggerPrice) {
        triggerDirectionRef.current.set(
          orderId,
          input.triggerPrice >= execPrice ? 'above' : 'below',
        );
      }

      prependOrder(queuedOrder);
      return { ok: true, order: queuedOrder };
    },
    [
      profile?.frozen,
      settings.pausedPairs,
      settings.futuresMakerFee,
      settings.futuresTakerFee,
      executeOrderFill,
      prependOrder,
    ],
  );

  const cancelFuturesOrder = useCallback((id: string) => {
    triggerDirectionRef.current.delete(id);
    setFuturesOrders((prev) =>
      prev.map((o) =>
        o.id === id && o.status === 'open'
          ? { ...o, status: 'canceled', updatedAt: Date.now() }
          : o,
      ),
    );
  }, []);

  const cancelAllFuturesOrders = useCallback((symbol?: string) => {
    const now = Date.now();
    setFuturesOrders((prev) =>
      prev.map((o) => {
        if (o.status !== 'open') return o;
        if (symbol && o.symbol !== symbol) return o;
        triggerDirectionRef.current.delete(o.id);
        return { ...o, status: 'canceled', updatedAt: now };
      }),
    );
  }, []);

  const amendFuturesOrder = useCallback(
    (id: string, patch: AmendFuturesOrderPatch): { ok: boolean; error?: string } => {
      const target = futuresOrdersRef.current.find((o) => o.id === id && o.status === 'open');
      if (!target) return { ok: false, error: 'Open order not found' };

      const nextPrice = patch.price !== undefined ? patch.price : target.price;
      const nextTrigger =
        patch.triggerPrice !== undefined ? patch.triggerPrice : target.triggerPrice;
      const nextMargin = patch.margin !== undefined ? patch.margin : target.margin;
      const nextTp = patch.tp !== undefined ? Math.max(patch.tp, 0) : target.tp;
      const nextSl = patch.sl !== undefined ? Math.max(patch.sl, 0) : target.sl;

      if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
        return { ok: false, error: 'Price must be greater than 0' };
      }
      if (
        (target.type === 'stop' || target.type === 'trigger') &&
        (!nextTrigger || !Number.isFinite(nextTrigger) || nextTrigger <= 0)
      ) {
        return { ok: false, error: 'Trigger price must be greater than 0' };
      }
      if (!Number.isFinite(nextMargin) || nextMargin <= 0) {
        return { ok: false, error: 'Margin must be greater than 0' };
      }

      const minNotional = COIN_BY_SYMBOL[target.symbol]?.minNotional ?? 10;
      const nextNotional = nextMargin * target.leverage;
      if (nextNotional < minNotional - 1e-6) {
        return { ok: false, error: `Minimum order notional is ${minNotional} USDT` };
      }

      const feeRate = target.type === 'limit' ? settings.futuresMakerFee : settings.futuresTakerFee;
      const nextFee = nextNotional * feeRate;

      if (!target.reduceOnly) {
        const otherReserved = futuresOrdersRef.current.reduce(
          (sum, o) =>
            o.status === 'open' && !o.reduceOnly && o.id !== id ? sum + o.margin + o.fee : sum,
          0,
        );
        const free = Math.max(rawAvailableMarginRef.current - otherReserved, 0);
        if (nextMargin + nextFee > free + 1e-6) {
          return { ok: false, error: 'Insufficient available margin for amended order' };
        }
      }

      const nextQty = nextNotional / nextPrice;
      if ((target.type === 'stop' || target.type === 'trigger') && nextTrigger) {
        triggerDirectionRef.current.set(id, nextTrigger >= nextPrice ? 'above' : 'below');
      }

      setFuturesOrders((prev) =>
        prev.map((o) =>
          o.id === id
            ? {
                ...o,
                price: nextPrice,
                ...(nextTrigger !== undefined ? { triggerPrice: nextTrigger } : {}),
                margin: nextMargin,
                qty: nextQty,
                fee: nextFee,
                tp: nextTp,
                sl: nextSl,
                updatedAt: Date.now(),
              }
            : o,
        ),
      );
      return { ok: true };
    },
    [settings.futuresMakerFee, settings.futuresTakerFee],
  );

  const matchFuturesOrders = useCallback(
    (symbol: string, markPrice: number) => {
      if (!Number.isFinite(markPrice) || markPrice <= 0) return;
      const openForSymbol = futuresOrdersRef.current.filter(
        (o) => o.symbol === symbol && o.status === 'open',
      );
      if (openForSymbol.length === 0) return;

      for (const order of openForSymbol) {
        if (executingOrderIdsRef.current.has(order.id)) continue;

        let shouldTrigger = false;
        let execPrice = order.price;

        if (order.type === 'limit') {
          shouldTrigger =
            order.side === 'long' ? markPrice <= order.price : markPrice >= order.price;
          execPrice = order.price;
        } else if (order.type === 'stop' || order.type === 'trigger') {
          const trig = order.triggerPrice ?? order.price;
          const dir =
            triggerDirectionRef.current.get(order.id) ??
            (order.type === 'stop'
              ? order.side === 'long'
                ? 'above'
                : 'below'
              : order.side === 'long'
                ? 'below'
                : 'above');
          shouldTrigger = dir === 'above' ? markPrice >= trig : markPrice <= trig;
          execPrice = markPrice;
        }

        if (!shouldTrigger) continue;

        executingOrderIdsRef.current.add(order.id);
        triggerDirectionRef.current.delete(order.id);

        const now = Date.now();
        setFuturesOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  status: order.type === 'limit' ? 'filled' : 'triggered',
                  filledQty: o.qty,
                  price: execPrice,
                  updatedAt: now,
                }
              : o,
          ),
        );

        void executeOrderFill(order, execPrice)
          .then((res) => {
            if (!res.ok) {
              setFuturesOrders((prev) =>
                prev.map((o) =>
                  o.id === order.id
                    ? { ...o, status: 'canceled', filledQty: 0, updatedAt: Date.now() }
                    : o,
                ),
              );
            } else if (order.type !== 'limit') {
              setFuturesOrders((prev) =>
                prev.map((o) =>
                  o.id === order.id ? { ...o, status: 'filled', updatedAt: Date.now() } : o,
                ),
              );
            }
          })
          .finally(() => {
            executingOrderIdsRef.current.delete(order.id);
          });
      }
    },
    [executeOrderFill],
  );

  const persistPositionChange = useCallback(
    async (
      id: string,
      patch: { leverage?: number; margin: number },
      deltaMargin: number,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (user && !id.startsWith('tmp_')) {
        const { data: wallet, error: wErr } = await supabase
          .from('wallets')
          .select('id, balance, locked')
          .eq('user_id', user.id)
          .eq('asset', 'USDT')
          .eq('wallet_type', 'futures')
          .single();
        if (wErr || !wallet) {
          return { ok: false, error: wErr?.message ?? 'Futures wallet not found' };
        }
        const curBal = Number(wallet.balance);
        const curLocked = Number(wallet.locked);
        if (deltaMargin > curBal + 1e-6) {
          return { ok: false, error: 'Insufficient available margin' };
        }
        const nextBal = Math.max(curBal - deltaMargin, 0);
        const nextLocked = Math.max(curLocked + deltaMargin, 0);

        const { error: posErr } = await supabase
          .from('futures_positions')
          .update(patch)
          .eq('id', id)
          .eq('user_id', user.id);
        if (posErr) return { ok: false, error: posErr.message };

        const { error: balErr } = await supabase
          .from('wallets')
          .update({ balance: nextBal, locked: nextLocked })
          .eq('id', wallet.id);
        if (balErr) return { ok: false, error: balErr.message };

        setPositions((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
        refreshWallets();
        return { ok: true };
      }

      setGuestAvailableMargin((prev) => Math.max(prev - deltaMargin, 0));
      setPositions((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      return { ok: true };
    },
    [user, refreshWallets],
  );

  const adjustPositionLeverage = useCallback(
    async (
      id: string,
      newLeverage: number,
      maxLeverage?: number,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };

      const maxLev = resolveMaxLeverage(pos.symbol, maxLeverage);
      if (!Number.isFinite(newLeverage) || newLeverage < 1 || newLeverage > maxLev) {
        return { ok: false, error: `Leverage must be between 1x and ${maxLev}x for ${pos.symbol}` };
      }

      const targetLev = Math.round(newLeverage);
      if (pos.leverage === targetLev) return { ok: true };

      const newMargin = pos.size / targetLev;
      const deltaMargin = newMargin - pos.margin;
      if (deltaMargin > availableMargin + 1e-6) {
        return { ok: false, error: 'Insufficient available margin to lower leverage' };
      }

      return persistPositionChange(id, { leverage: targetLev, margin: newMargin }, deltaMargin);
    },
    [profile?.frozen, availableMargin, persistPositionChange],
  );

  const adjustPositionMargin = useCallback(
    async (id: string, deltaMargin: number): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (!Number.isFinite(deltaMargin) || deltaMargin === 0) {
        return { ok: false, error: 'Margin adjustment must be non-zero' };
      }
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };
      if (pos.marginMode !== 'isolated') {
        return { ok: false, error: 'Margin can only be adjusted on isolated positions' };
      }
      if (deltaMargin > 0 && deltaMargin > availableMargin + 1e-6) {
        return { ok: false, error: 'Insufficient available margin' };
      }

      const minMargin = Math.max(pos.size / pos.leverage, pos.size * MAINTENANCE_MARGIN_RATE * 2);
      if (deltaMargin < 0 && pos.margin + deltaMargin < minMargin - 1e-6) {
        return { ok: false, error: `Minimum isolated margin is ${minMargin.toFixed(2)} USDT` };
      }

      const nextMargin =
        deltaMargin < 0 ? Math.max(pos.margin + deltaMargin, minMargin) : pos.margin + deltaMargin;
      const actualDelta = nextMargin - pos.margin;

      return persistPositionChange(id, { margin: nextMargin }, actualDelta);
    },
    [profile?.frozen, availableMargin, persistPositionChange],
  );

  const addCopy = useCallback(
    async (input: AddCopyInput): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (input.amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };
      if (input.amount > availableMargin) return { ok: false, error: 'Insufficient available margin' };

      if (user) {
        const { data, error } = await supabase.rpc('start_copy_trade', {
          p_trader_id: input.traderId,
          p_trader_name: input.traderName,
          p_amount: input.amount,
          p_stop_loss_pct: input.stopLossPct,
        });
        if (error) return { ok: false, error: error.message };
        if (data) {
          const copy = mapDbCopy(data as Record<string, unknown>);
          setCopies((prev) => (prev.some((c) => c.id === copy.id) ? prev : [copy, ...prev]));
        }
        refreshWallets();
        return { ok: true };
      }

      const now = Date.now();
      const copy: ActiveCopy = {
        id: makeId('tmp'),
        traderId: input.traderId,
        traderName: input.traderName,
        amount: input.amount,
        stopLossPct: input.stopLossPct,
        pnl: 0,
        startedAt: now,
      };
      setGuestAvailableMargin((prev) => Math.max(prev - input.amount, 0));
      setCopies((prev) => [copy, ...prev]);
      return { ok: true };
    },
    [availableMargin, user, profile?.frozen, refreshWallets],
  );

  const removeCopy = useCallback(
    async (id: string) => {
      if (profile?.frozen) return;
      const copy = copies.find((c) => c.id === id);
      if (!copy) return;

      if (user) {
        const { error } = await supabase.rpc('stop_copy_trade', { p_copy_id: id });
        if (!error) {
          setCopies((prev) => prev.filter((c) => c.id !== id));
          refreshWallets();
        }
        return;
      }

      setGuestAvailableMargin((prev) => prev + Math.max(copy.amount + copy.pnl, 0));
      setCopies((prev) => prev.filter((c) => c.id !== id));
    },
    [user, profile?.frozen, refreshWallets, copies],
  );

  const value = useMemo<FuturesContextValue>(
    () => ({
      futuresBalance,
      availableMargin,
      reservedOrderMargin,
      marginMode,
      leverage,
      positions,
      futuresOrders,
      futuresFills,
      copies,
      setMarginMode,
      setLeverage,
      openPosition,
      closePosition,
      partialClosePosition,
      reversePosition,
      placeFuturesOrder,
      cancelFuturesOrder,
      amendFuturesOrder,
      cancelAllFuturesOrders,
      matchFuturesOrders,
      updateTPSL,
      adjustPositionLeverage,
      adjustPositionMargin,
      addCopy,
      removeCopy,
      computeMetrics,
    }),
    [
      futuresBalance,
      availableMargin,
      reservedOrderMargin,
      marginMode,
      leverage,
      positions,
      futuresOrders,
      futuresFills,
      copies,
      openPosition,
      closePosition,
      partialClosePosition,
      reversePosition,
      placeFuturesOrder,
      cancelFuturesOrder,
      amendFuturesOrder,
      cancelAllFuturesOrders,
      matchFuturesOrders,
      updateTPSL,
      adjustPositionLeverage,
      adjustPositionMargin,
      addCopy,
      removeCopy,
      computeMetrics,
    ],
  );

  return <FuturesContext.Provider value={value}>{children}</FuturesContext.Provider>;
}

export function useFutures(): FuturesContextValue {
  const ctx = useContext(FuturesContext);
  if (!ctx) throw new Error('useFutures must be used within a FuturesProvider');
  return ctx;
}
