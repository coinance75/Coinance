import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { SystemSettings, TransactionRow, WalletRow, WalletType, TxType } from '@/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

export type Network = 'TRC20' | 'ERC20' | 'BEP20' | 'SOL';

export const NETWORK_FEES: Record<Network, Record<string, number>> = {
  TRC20: { USDT: 1, BTC: 0, ETH: 0, SOL: 0 },
  ERC20: { USDT: 12, BTC: 0, ETH: 0, SOL: 0 },
  BEP20: { USDT: 0.8, BTC: 0, ETH: 0, SOL: 0 },
  SOL: { USDT: 0.05, BTC: 0, ETH: 0, SOL: 0.001 },
};

export const DEFAULT_SETTINGS: SystemSettings = {
  spotMakerFee: 0.001,
  spotTakerFee: 0.001,
  futuresMakerFee: 0.0002,
  futuresTakerFee: 0.0005,
  withdrawalFeeUsdt: 1,
  pausedPairs: [],
};

const USD_TO_INR = 83.5;

const INITIAL_GUEST_WALLETS: WalletRow[] = [
  { id: 'demo_fund_usdt', userId: 'guest', asset: 'USDT', walletType: 'funding', balance: 50_000, locked: 0 },
  { id: 'demo_spot_usdt', userId: 'guest', asset: 'USDT', walletType: 'spot', balance: 10_000, locked: 0 },
  { id: 'demo_fut_usdt', userId: 'guest', asset: 'USDT', walletType: 'futures', balance: 10_000, locked: 0 },
];

interface WalletContextValue {
  wallets: WalletRow[];
  transactions: TransactionRow[];
  settings: SystemSettings;
  loading: boolean;
  /** Get a specific wallet available balance. */
  getBalance: (asset: string, type: WalletType) => number;
  /** Get a specific wallet locked balance. */
  getLocked: (asset: string, type: WalletType) => number;
  /** Compute withdrawal fee honoring system_settings for USDT. */
  getWithdrawFee: (asset: string, network: Network) => number;
  /** Total estimated value across all wallets in USDT. */
  totalUsdt: number;
  /** Per-wallet-type totals in USDT. */
  walletTotals: Record<WalletType, number>;
  /** Transfer between wallets (same asset). */
  transfer: (asset: string, from: WalletType, to: WalletType, amount: number) => Promise<{ ok: boolean; error?: string }>;
  /** Record a deposit — adds to funding wallet + creates a completed transaction + ledger entry. */
  recordDeposit: (asset: string, network: string, amount: number, address: string) => Promise<{ ok: boolean; error?: string }>;
  /** Record a pending bank deposit awaiting admin approval (does not credit balance yet). */
  recordPendingDeposit: (asset: string, network: string, amount: number, address: string) => Promise<{ ok: boolean; error?: string }>;
  /** Settle a P2P sell — debits funding wallet + creates a completed payout transaction + ledger entry. */
  recordP2pSell: (asset: string, network: string, amount: number, address: string) => Promise<{ ok: boolean; error?: string }>;
  /** Record a withdrawal — deducts from funding wallet + creates a pending transaction + ledger entry. */
  recordWithdraw: (asset: string, network: Network, amount: number, address: string, fee: number) => Promise<{ ok: boolean; error?: string }>;
  /** Convert USDT amount to display currency. */
  convert: (usdt: number, currency: 'USDT' | 'USD' | 'INR') => number;
  refresh: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

function mapSettingsRow(r: Record<string, unknown>): SystemSettings {
  return {
    spotMakerFee: Number(r.spot_maker_fee ?? 0.001),
    spotTakerFee: Number(r.spot_taker_fee ?? 0.001),
    futuresMakerFee: Number(r.futures_maker_fee ?? 0.0002),
    futuresTakerFee: Number(r.futures_taker_fee ?? 0.0005),
    withdrawalFeeUsdt: Number(r.withdrawal_fee_usdt ?? 1),
    pausedPairs: Array.isArray(r.paused_pairs) ? (r.paused_pairs as string[]) : [],
  };
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [wallets, setWallets] = useState<WalletRow[]>(INITIAL_GUEST_WALLETS);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = useCallback(() => setRefreshTick((t) => t + 1), []);

  // Initial load from Supabase (re-runs when user changes or refresh is called).
  useEffect(() => {
    if (!user) {
      setWallets(INITIAL_GUEST_WALLETS);
      setTransactions([]);
      setSettings(DEFAULT_SETTINGS);
      setLoading(false);
      return;
    }
    setLoading(true);
    (async () => {
      const [wRes, tRes, sRes] = await Promise.all([
        supabase.from('wallets').select('*').eq('user_id', user.id),
        supabase.from('transactions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('system_settings').select('*').eq('id', 1).maybeSingle(),
      ]);
      if (wRes.data) {
        setWallets(
          wRes.data.map((w: Record<string, unknown>) => ({
            id: w.id as string,
            userId: w.user_id as string,
            asset: w.asset as string,
            walletType: w.wallet_type as WalletType,
            balance: Number(w.balance),
            locked: Number(w.locked),
          })),
        );
      }
      if (tRes.data) {
        setTransactions(
          tRes.data.map((t: Record<string, unknown>) => ({
            id: t.id as string,
            userId: t.user_id as string,
            asset: t.asset as string,
            type: t.type as TxType,
            network: t.network as string,
            amount: Number(t.amount),
            fee: Number(t.fee),
            address: t.address as string | null,
            status: t.status as TransactionRow['status'],
            txHash: t.tx_hash as string | null,
            createdAt: t.created_at as string,
          })),
        );
      }
      if (sRes.data) {
        setSettings(mapSettingsRow(sRes.data as Record<string, unknown>));
      }
      setLoading(false);
    })();
  }, [user, refreshTick]);

  // Realtime subscriptions for wallet + transaction changes.
  useEffect(() => {
    if (!user) return;

    const walletChannel = supabase
      .channel('wallets_rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wallets', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const r = payload.new as Record<string, unknown> | null;
          if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && r) {
            const row: WalletRow = {
              id: r.id as string,
              userId: r.user_id as string,
              asset: r.asset as string,
              walletType: r.wallet_type as WalletType,
              balance: Number(r.balance),
              locked: Number(r.locked),
            };
            setWallets((prev) => {
              const idx = prev.findIndex((w) => w.id === row.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = row;
                return next;
              }
              return [...prev, row];
            });
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as Record<string, unknown>).id as string;
            setWallets((prev) => prev.filter((w) => w.id !== id));
          }
        },
      )
      .subscribe();

    const txChannel = supabase
      .channel('transactions_rt')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (!payload.new) return;
          const r = payload.new as Record<string, unknown>;
          const row: TransactionRow = {
            id: r.id as string,
            userId: r.user_id as string,
            asset: r.asset as string,
            type: r.type as TxType,
            network: r.network as string,
            amount: Number(r.amount),
            fee: Number(r.fee),
            address: r.address as string | null,
            status: r.status as TransactionRow['status'],
            txHash: r.tx_hash as string | null,
            createdAt: r.created_at as string,
          };
          setTransactions((prev) => (prev.some((t) => t.id === row.id) ? prev : [row, ...prev]));
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'transactions', filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (!payload.new) return;
          const r = payload.new as Record<string, unknown>;
          const id = r.id as string;
          setTransactions((prev) =>
            prev.map((t) =>
              t.id === id
                ? { ...t, status: r.status as TransactionRow['status'], txHash: r.tx_hash as string | null }
                : t,
            ),
          );
        },
      )
      .subscribe();

    const settingsChannel = supabase
      .channel('settings_rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_settings', filter: 'id=eq.1' },
        (payload) => {
          if (payload.new) {
            setSettings(mapSettingsRow(payload.new as Record<string, unknown>));
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(walletChannel);
      supabase.removeChannel(txChannel);
      supabase.removeChannel(settingsChannel);
    };
  }, [user]);

  const getBalance = useCallback(
    (asset: string, type: WalletType): number => {
      const w = wallets.find((w) => w.asset === asset && w.walletType === type);
      return w?.balance ?? 0;
    },
    [wallets],
  );

  const getLocked = useCallback(
    (asset: string, type: WalletType): number => {
      const w = wallets.find((w) => w.asset === asset && w.walletType === type);
      return w?.locked ?? 0;
    },
    [wallets],
  );

  const getWithdrawFee = useCallback(
    (asset: string, network: Network): number => {
      if (asset === 'USDT') return settings.withdrawalFeeUsdt;
      return NETWORK_FEES[network]?.[asset] ?? 0;
    },
    [settings.withdrawalFeeUsdt],
  );

  const walletTotals = useMemo<Record<WalletType, number>>(() => {
    const totals: Record<WalletType, number> = { funding: 0, spot: 0, futures: 0 };
    for (const w of wallets) {
      totals[w.walletType] += w.balance + w.locked;
    }
    return totals;
  }, [wallets]);

  const totalUsdt = useMemo(
    () => walletTotals.funding + walletTotals.spot + walletTotals.futures,
    [walletTotals],
  );

  const transfer = useCallback(
    async (asset: string, from: WalletType, to: WalletType, amount: number): Promise<{ ok: boolean; error?: string }> => {
      if (!user) return { ok: false, error: 'Not authenticated' };
      if (profile?.frozen) return { ok: false, error: 'Account is frozen' };
      if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };
      if (from === to) return { ok: false, error: 'Cannot transfer to the same wallet' };

      const { error } = await supabase.rpc('transfer_wallet', {
        p_asset: asset,
        p_from: from,
        p_to: to,
        p_amount: amount,
      });
      if (error) return { ok: false, error: error.message };

      refresh();
      return { ok: true };
    },
    [user, profile?.frozen, refresh],
  );

  const recordDeposit = useCallback(
    async (asset: string, network: string, amount: number, address: string): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen' };
      if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };

      if (!user) {
        setWallets((prev) => {
          const idx = prev.findIndex((w) => w.asset === asset && w.walletType === 'funding');
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], balance: next[idx].balance + amount };
            return next;
          }
          return [
            ...prev,
            {
              id: `demo_fund_${asset.toLowerCase()}`,
              userId: 'guest',
              asset,
              walletType: 'funding',
              balance: amount,
              locked: 0,
            },
          ];
        });
        const tx: TransactionRow = {
          id: `demo_tx_${Date.now().toString(36)}`,
          userId: 'guest',
          asset,
          type: 'deposit',
          network,
          amount,
          fee: 0,
          address,
          status: 'completed',
          txHash: 'DEMO-' + Math.random().toString(16).slice(2, 10).toUpperCase(),
          createdAt: new Date().toISOString(),
        };
        setTransactions((prev) => [tx, ...prev]);
        return { ok: true };
      }

      const { error } = await supabase.rpc('record_deposit', {
        p_asset: asset,
        p_network: network,
        p_amount: amount,
        p_address: address,
      });
      if (error) return { ok: false, error: error.message };

      refresh();
      return { ok: true };
    },
    [user, profile?.frozen, refresh],
  );

  const recordPendingDeposit = useCallback(
    async (asset: string, network: string, amount: number, address: string): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen' };
      if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };

      if (!user) {
        const tx: TransactionRow = {
          id: `demo_bnk_${Date.now().toString(36)}`,
          userId: 'guest',
          asset,
          type: 'deposit',
          network,
          amount,
          fee: 0,
          address,
          status: 'pending',
          txHash: 'BNK-' + Math.random().toString(16).slice(2, 10).toUpperCase(),
          createdAt: new Date().toISOString(),
        };
        setTransactions((prev) => [tx, ...prev]);
        return { ok: true };
      }

      const { error } = await supabase.rpc('request_pending_deposit', {
        p_asset: asset,
        p_network: network,
        p_amount: amount,
        p_address: address,
      });
      if (error) return { ok: false, error: error.message };

      refresh();
      return { ok: true };
    },
    [user, profile?.frozen, refresh],
  );

  const recordP2pSell = useCallback(
    async (asset: string, network: string, amount: number, address: string): Promise<{ ok: boolean; error?: string }> => {
      if (profile?.frozen) return { ok: false, error: 'Account is frozen' };
      if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };

      if (!user) {
        const fundingBal = getBalance(asset, 'funding');
        if (fundingBal < amount) {
          return { ok: false, error: `Insufficient ${asset} balance in funding wallet` };
        }
        setWallets((prev) =>
          prev.map((w) =>
            w.asset === asset && w.walletType === 'funding'
              ? { ...w, balance: Math.max(w.balance - amount, 0) }
              : w,
          ),
        );
        const tx: TransactionRow = {
          id: `demo_p2p_${Date.now().toString(36)}`,
          userId: 'guest',
          asset,
          type: 'withdraw',
          network,
          amount,
          fee: 0,
          address,
          status: 'completed',
          txHash: 'P2P-' + Math.random().toString(16).slice(2, 10).toUpperCase(),
          createdAt: new Date().toISOString(),
        };
        setTransactions((prev) => [tx, ...prev]);
        return { ok: true };
      }

      const { error } = await supabase.rpc('p2p_sell_settlement', {
        p_asset: asset,
        p_network: network,
        p_amount: amount,
        p_address: address,
      });
      if (error) return { ok: false, error: error.message };

      refresh();
      return { ok: true };
    },
    [user, profile?.frozen, getBalance, refresh],
  );

  const recordWithdraw = useCallback(
    async (asset: string, network: Network, amount: number, address: string, fee: number): Promise<{ ok: boolean; error?: string }> => {
      if (!user) return { ok: false, error: 'Not authenticated' };
      if (profile?.frozen) return { ok: false, error: 'Account is frozen' };
      if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0' };

      const { error } = await supabase.rpc('request_withdrawal', {
        p_asset: asset,
        p_network: network,
        p_amount: amount,
        p_address: address,
        p_fee: fee,
      });
      if (error) return { ok: false, error: error.message };

      refresh();
      return { ok: true };
    },
    [user, profile?.frozen, refresh],
  );

  const convert = useCallback((usdt: number, currency: 'USDT' | 'USD' | 'INR'): number => {
    if (currency === 'USDT') return usdt;
    if (currency === 'USD') return usdt; // 1 USDT ≈ 1 USD
    return usdt * USD_TO_INR; // INR
  }, []);

  const value = useMemo<WalletContextValue>(
    () => ({
      wallets,
      transactions,
      settings,
      loading,
      getBalance,
      getLocked,
      getWithdrawFee,
      totalUsdt,
      walletTotals,
      transfer,
      recordDeposit,
      recordPendingDeposit,
      recordP2pSell,
      recordWithdraw,
      convert,
      refresh,
    }),
    [wallets, transactions, settings, loading, getBalance, getLocked, getWithdrawFee, totalUsdt, walletTotals, transfer, recordDeposit, recordPendingDeposit, recordP2pSell, recordWithdraw, convert, refresh],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within a WalletProvider');
  return ctx;
}
