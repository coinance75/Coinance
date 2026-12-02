import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ActiveCopy, FuturesPosition, MarginMode, PositionSide } from '@/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';

const STARTING_FUTURES_BALANCE = 10_000;
const MAINTENANCE_MARGIN_RATE = 0.005; // 0.5%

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
  marginMode: MarginMode;
  leverage: number;
  positions: FuturesPosition[];
  copies: ActiveCopy[];
  setMarginMode: (m: MarginMode) => void;
  setLeverage: (l: number) => void;
  openPosition: (input: OpenPositionInput) => Promise<{ ok: boolean; error?: string }>;
  closePosition: (id: string, markPrice?: number, isLiquidation?: boolean) => Promise<ClosePositionResult>;
  updateTPSL: (id: string, tp: number, sl: number) => void;
  adjustPositionLeverage: (id: string, newLeverage: number) => Promise<{ ok: boolean; error?: string }>;
  adjustPositionMargin: (id: string, deltaMargin: number) => Promise<{ ok: boolean; error?: string }>;
  addCopy: (input: AddCopyInput) => Promise<{ ok: boolean; error?: string }>;
  removeCopy: (id: string) => Promise<void>;
  computeMetrics: (pos: FuturesPosition, markPrice: number) => PositionMetrics;
}

const FuturesContext = createContext<FuturesContextValue | null>(null);

function tsToMs(ts: string): number {
  return new Date(ts).getTime();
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

export function FuturesProvider({ children, initialBalance }: { children: ReactNode; initialBalance?: number }) {
  const { user, profile } = useAuth();
  const { getBalance, settings, refresh: refreshWallets } = useWallet();

  const [guestAvailableMargin, setGuestAvailableMargin] = useState<number>(initialBalance ?? STARTING_FUTURES_BALANCE);
  const [marginMode, setMarginMode] = useState<MarginMode>('cross');
  const [leverage, setLeverage] = useState<number>(20);
  const [positions, setPositions] = useState<FuturesPosition[]>([]);
  const [copies, setCopies] = useState<ActiveCopy[]>([]);
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  // Available margin is `wallets.balance` (free USDT in futures wallet); locked margin lives in `wallets.locked`.
  const availableMargin = user ? getBalance('USDT', 'futures') : guestAvailableMargin;

  // Load positions + copies from Supabase and subscribe to realtime.
  useEffect(() => {
    if (!user) {
      setPositions([]);
      setCopies([]);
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
        setPositions(
          pRes.data.map((r: Record<string, unknown>) => ({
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
          })),
        );
      }
      if (cRes.data) {
        setCopies(
          cRes.data.map((r: Record<string, unknown>) => ({
            id: r.id as string,
            traderId: r.trader_id as string,
            traderName: r.trader_name as string,
            amount: Number(r.amount),
            stopLossPct: Number(r.stop_loss_pct),
            pnl: Number(r.pnl),
            startedAt: tsToMs(r.started_at as string),
          })),
        );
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
            const pos: FuturesPosition = {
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
            setPositions((prev) => (prev.some((p) => p.id === pos.id) ? prev : [pos, ...prev]));
          } else if (payload.eventType === 'UPDATE' && r) {
            const id = r.id as string;
            if (r.status === 'closed') {
              setPositions((prev) => prev.filter((p) => p.id !== id));
            } else {
              setPositions((prev) =>
                prev.map((p) =>
                  p.id === id
                    ? { ...p, tp: Number(r.tp), sl: Number(r.sl), margin: Number(r.margin), leverage: Number(r.leverage) }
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
            const copy: ActiveCopy = {
              id: r.id as string,
              traderId: r.trader_id as string,
              traderName: r.trader_name as string,
              amount: Number(r.amount),
              stopLossPct: Number(r.stop_loss_pct),
              pnl: Number(r.pnl),
              startedAt: tsToMs(r.started_at as string),
            };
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
    const priceMoveToLiq = (pos.margin * (1 - mmr)) / pos.qty;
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
  // Total futures balance = free availableMargin + margin locked in open positions & active copies.
  const futuresBalance = availableMargin + lockedMargin + lockedCopy;

  const openPosition = useCallback(
    async (input: OpenPositionInput): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (settings.pausedPairs.includes(input.symbol)) {
        return { ok: false, error: `${input.symbol} trading is currently paused` };
      }
      if (input.margin <= 0) return { ok: false, error: 'Margin must be greater than 0' };
      if (input.leverage < 1 || input.leverage > 125) return { ok: false, error: 'Invalid leverage' };
      if (input.entryPrice <= 0) return { ok: false, error: 'Invalid entry price' };

      const size = input.margin * input.leverage;
      const openFee = size * settings.futuresTakerFee;
      if (input.margin + openFee > availableMargin) {
        return { ok: false, error: 'Insufficient available margin (including opening fee)' };
      }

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
        if (data) {
          const pos = mapDbPosition(data as Record<string, unknown>);
          setPositions((prev) => (prev.some((p) => p.id === pos.id) ? prev : [pos, ...prev]));
        }
        refreshWallets();
        return { ok: true };
      }

      // Guest demo mode
      const now = Date.now();
      const qty = size / input.entryPrice;
      const pos: FuturesPosition = {
        id: `tmp_${now.toString(36)}`,
        symbol: input.symbol,
        base: input.base,
        side: input.side,
        marginMode: input.marginMode,
        leverage: input.leverage,
        margin: input.margin,
        size,
        qty,
        entryPrice: input.entryPrice,
        tp: 0,
        sl: 0,
        openedAt: now,
      };
      setGuestAvailableMargin((prev) => Math.max(prev - (input.margin + openFee), 0));
      setPositions((prev) => [pos, ...prev]);
      return { ok: true };
    },
    [availableMargin, user, profile?.frozen, settings.pausedPairs, settings.futuresTakerFee, refreshWallets],
  );

  const closePosition = useCallback(
    async (id: string, markPrice?: number, isLiquidation = false): Promise<ClosePositionResult> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };
      const mp = markPrice ?? pos.entryPrice;
      const dir = pos.side === 'long' ? 1 : -1;
      const realizedPnl = (mp - pos.entryPrice) * pos.qty * dir;
      const fee = isLiquidation ? 0 : pos.size * settings.futuresTakerFee;
      const returnAmount = isLiquidation ? 0 : Math.max(pos.margin + realizedPnl - fee, 0);

      if (user) {
        const { data, error } = await supabase.rpc('close_futures_position', {
          p_position_id: id,
          p_mark_price: mp,
          p_is_liquidation: isLiquidation,
        });
        if (error) return { ok: false, error: error.message };
        setPositions((prev) => prev.filter((p) => p.id !== id));
        refreshWallets();
        return { ok: true, realizedPnl: data != null ? Number(data) : realizedPnl };
      }

      // Guest demo mode — settle margin + PnL - fee back to guestAvailableMargin
      setGuestAvailableMargin((prev) => prev + returnAmount);
      setPositions((prev) => prev.filter((p) => p.id !== id));
      return { ok: true, realizedPnl };
    },
    [user, profile?.frozen, settings.futuresTakerFee, refreshWallets],
  );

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
    async (id: string, newLeverage: number): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen. Contact support.' };
      if (!Number.isFinite(newLeverage) || newLeverage < 1 || newLeverage > 125) {
        return { ok: false, error: 'Leverage must be between 1x and 125x' };
      }
      const targetLev = Math.round(newLeverage);
      const pos = positionsRef.current.find((p) => p.id === id);
      if (!pos) return { ok: false, error: 'Position not found' };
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
        id: `tmp_${now.toString(36)}`,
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
      marginMode,
      leverage,
      positions,
      copies,
      setMarginMode,
      setLeverage,
      openPosition,
      closePosition,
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
      marginMode,
      leverage,
      positions,
      copies,
      openPosition,
      closePosition,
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
