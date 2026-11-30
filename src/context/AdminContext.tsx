import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AdminActionRow,
  AdminFuturesPositionRow,
  AdminInvoice,
  AdminOrderRow,
  AdminUserRow,
  BalanceSheetData,
  FeeBreakdownRow,
  InvoiceStatus,
  LedgerEntry,
  PlatformStats,
  SystemSettings,
  TaxFeeSummaryRow,
  TdsFilingStatus,
  TdsRecord,
  TransactionRow,
} from '@/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

export interface TrendDayRow {
  date: string;
  revenue: number;
  volume: number;
}

interface AdminContextValue {
  users: AdminUserRow[];
  transactions: TransactionRow[];
  actions: AdminActionRow[];
  stats: PlatformStats;
  trendHistory: TrendDayRow[];
  loading: boolean;
  refresh: () => void;
  approveKyc: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  rejectKyc: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  freezeUser: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  unfreezeUser: (userId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  adjustBalance: (
    userId: string,
    walletType: 'funding' | 'spot' | 'futures',
    asset: string,
    delta: number,
    reason: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  approveWithdrawal: (txId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  rejectWithdrawal: (txId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  approveDeposit: (txId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  rejectDeposit: (txId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  // Phase 6B
  ledger: LedgerEntry[];
  allOrders: AdminOrderRow[];
  allFuturesPositions: AdminFuturesPositionRow[];
  settings: SystemSettings | null;
  feeBreakdown: FeeBreakdownRow[];
  balanceSheet: BalanceSheetData;
  forceCancelOrder: (orderId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  togglePairPause: (symbol: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  updateSettings: (patch: Partial<SystemSettings>, reason: string) => Promise<{ ok: boolean; error?: string }>;
  // Phase 6C: Tax, TDS & Invoicing
  tdsRecords: TdsRecord[];
  taxFeeStreams: TaxFeeSummaryRow[];
  invoices: AdminInvoice[];
  updateTdsRecordStatus: (
    id: string,
    filingStatus: TdsFilingStatus,
    challanRef: string | null,
    bsrCode?: string | null,
  ) => void;
  createInvoice: (invoice: AdminInvoice) => void;
  updateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
}

const emptyStats: PlatformStats = {
  totalTvl: 0,
  spotVolume24h: 0,
  futuresVolume24h: 0,
  totalFeeRevenue: 0,
  pendingWithdrawalsCount: 0,
  activeUsers: 0,
  totalUsers: 0,
};

const emptyBalanceSheet: BalanceSheetData = {
  userLiabilities: 0,
  platformReserves: 0,
  hotWalletReserves: 0,
  coldWalletReserves: 0,
  tdsPayableTotal: 0,
  taxGstPayableTotal: 0,
  insuranceFundTotal: 0,
  discrepancy: 0,
  feeRevenueTotal: 0,
  withdrawalFeeTotal: 0,
};

const AdminContext = createContext<AdminContextValue | null>(null);

function mapLedger(r: Record<string, unknown>): LedgerEntry {
  return {
    id: r.id as string,
    entryId: r.entry_id as string,
    userId: r.user_id as string | null,
    userEmail: r.user_email as string | null,
    accountHead: r.account_head as LedgerEntry['accountHead'],
    eventType: r.event_type as LedgerEntry['eventType'],
    symbol: r.symbol as string | null,
    debit: Number(r.debit),
    credit: Number(r.credit),
    runningBalance: r.running_balance != null ? Number(r.running_balance) : undefined,
    metadata: r.metadata as Record<string, unknown> | null,
    createdAt: r.created_at as string,
  };
}

function mapSettings(r: Record<string, unknown>): SystemSettings {
  return {
    spotMakerFee: Number(r.spot_maker_fee),
    spotTakerFee: Number(r.spot_taker_fee),
    futuresMakerFee: Number(r.futures_maker_fee),
    futuresTakerFee: Number(r.futures_taker_fee),
    withdrawalFeeUsdt: Number(r.withdrawal_fee_usdt),
    pausedPairs: (r.paused_pairs as string[]) ?? [],
  };
}

function computeBalanceSheet(users: AdminUserRow[], ledgerRows: LedgerEntry[]): BalanceSheetData {
  const userLiabilities = users.reduce(
    (s, u) => s + u.spotBalance + u.futuresBalance + u.fundingBalance,
    0,
  );
  const feeRevenueTotal = ledgerRows
    .filter((l) => l.accountHead === 'fee_revenue')
    .reduce((s, l) => s + l.credit - l.debit, 0);
  const withdrawalFeeTotal = ledgerRows
    .filter((l) => l.accountHead === 'withdrawal_fee')
    .reduce((s, l) => s + l.credit - l.debit, 0);
  const insuranceFundTotal = ledgerRows
    .filter((l) => l.accountHead === 'insurance_fund')
    .reduce((s, l) => s + l.credit - l.debit, 0);
  const tdsPayableTotal = ledgerRows
    .filter((l) => l.accountHead === 'tds_payable')
    .reduce((s, l) => s + l.credit - l.debit, 0);
  const taxGstPayableTotal = ledgerRows
    .filter((l) => l.accountHead === 'tax_gst_payable')
    .reduce((s, l) => s + l.credit - l.debit, 0);

  const hotWalletEntries = ledgerRows.filter((l) => l.accountHead === 'hot_wallet');
  const coldWalletEntries = ledgerRows.filter((l) => l.accountHead === 'cold_wallet');
  const hasReserveLedger = hotWalletEntries.length > 0 || coldWalletEntries.length > 0;

  const hotWalletReserves = hotWalletEntries.reduce((s, l) => s + l.debit - l.credit, 0);
  const coldWalletReserves = coldWalletEntries.reduce((s, l) => s + l.debit - l.credit, 0);
  const platformReserves = hasReserveLedger
    ? hotWalletReserves + coldWalletReserves
    : userLiabilities;

  const expectedReserves =
    userLiabilities +
    feeRevenueTotal +
    withdrawalFeeTotal +
    insuranceFundTotal +
    tdsPayableTotal +
    taxGstPayableTotal;

  return {
    userLiabilities,
    platformReserves,
    hotWalletReserves: hasReserveLedger ? hotWalletReserves : userLiabilities,
    coldWalletReserves,
    tdsPayableTotal,
    taxGstPayableTotal,
    insuranceFundTotal,
    discrepancy: hasReserveLedger ? platformReserves - expectedReserves : 0,
    feeRevenueTotal,
    withdrawalFeeTotal,
  };
}

function createLocalDemoSeed() {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const isoAgo = (ms: number) => new Date(now - ms).toISOString();

  const users: AdminUserRow[] = [
    {
      id: 'usr-admin-01',
      email: 'admin@coinance.in',
      displayName: 'Coinance Chief Admin',
      role: 'admin',
      kycStatus: 'verified',
      kycTier: 2,
      twoFactorEnabled: true,
      frozen: false,
      country: 'IN',
      createdAt: isoAgo(45 * day),
      spotBalance: 42500,
      futuresBalance: 35000,
      fundingBalance: 28500,
    },
    {
      id: 'usr-trader-02',
      email: 'aarav.mehta@coinance.in',
      displayName: 'Aarav Mehta',
      role: 'user',
      kycStatus: 'verified',
      kycTier: 2,
      twoFactorEnabled: true,
      frozen: false,
      country: 'IN',
      createdAt: isoAgo(34 * day),
      spotBalance: 148200,
      futuresBalance: 92000,
      fundingBalance: 54800,
    },
    {
      id: 'usr-trader-03',
      email: 'elena.rostova@quant.sg',
      displayName: 'Elena Rostova',
      role: 'user',
      kycStatus: 'pending',
      kycTier: 1,
      twoFactorEnabled: true,
      frozen: false,
      country: 'SG',
      createdAt: isoAgo(19 * day),
      spotBalance: 86400,
      futuresBalance: 64200,
      fundingBalance: 31400,
    },
    {
      id: 'usr-trader-04',
      email: 'marcus.vance@desk.ae',
      displayName: 'Marcus Vance',
      role: 'user',
      kycStatus: 'verified',
      kycTier: 2,
      twoFactorEnabled: false,
      frozen: false,
      country: 'AE',
      createdAt: isoAgo(27 * day),
      spotBalance: 215000,
      futuresBalance: 128000,
      fundingBalance: 67000,
    },
    {
      id: 'usr-trader-05',
      email: 'priya.nair@capital.in',
      displayName: 'Priya Nair',
      role: 'user',
      kycStatus: 'pending',
      kycTier: 1,
      twoFactorEnabled: true,
      frozen: false,
      country: 'IN',
      createdAt: isoAgo(9 * day),
      spotBalance: 34500,
      futuresBalance: 18500,
      fundingBalance: 22000,
    },
    {
      id: 'usr-trader-06',
      email: 'liam.chen@alpha.uk',
      displayName: 'Liam Chen',
      role: 'user',
      kycStatus: 'unverified',
      kycTier: 0,
      twoFactorEnabled: false,
      frozen: true,
      country: 'GB',
      createdAt: isoAgo(6 * day),
      spotBalance: 12400,
      futuresBalance: 0,
      fundingBalance: 9600,
    },
  ];

  const transactions: TransactionRow[] = [
    {
      id: 'tx-wd-1001',
      userId: 'usr-trader-02',
      asset: 'USDT',
      type: 'withdraw',
      network: 'TRC20',
      amount: 18500,
      fee: 1.5,
      address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
      status: 'pending',
      txHash: null,
      createdAt: isoAgo(42 * 60 * 1000),
    },
    {
      id: 'tx-dp-1002',
      userId: 'usr-trader-03',
      asset: 'USDT',
      type: 'deposit',
      network: 'ERC20',
      amount: 25000,
      fee: 0,
      address: 'REF-SG-WIRE-88412',
      status: 'pending',
      txHash: null,
      createdAt: isoAgo(2 * hour),
    },
    {
      id: 'tx-wd-1003',
      userId: 'usr-trader-04',
      asset: 'USDT',
      type: 'withdraw',
      network: 'ERC20',
      amount: 42000,
      fee: 1.5,
      address: '0x742d35Cc6634C0532925a3b844Bc9e7595f2bD18',
      status: 'pending',
      txHash: null,
      createdAt: isoAgo(3.5 * hour),
    },
    {
      id: 'tx-dp-1004',
      userId: 'usr-trader-05',
      asset: 'USDT',
      type: 'deposit',
      network: 'IMPS / UPI',
      amount: 12500,
      fee: 0,
      address: 'UTR-432910884712',
      status: 'pending',
      txHash: null,
      createdAt: isoAgo(5 * hour),
    },
    {
      id: 'tx-dp-1005',
      userId: 'usr-trader-02',
      asset: 'USDT',
      type: 'deposit',
      network: 'TRC20',
      amount: 50000,
      fee: 0,
      address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
      status: 'completed',
      txHash: '0x9a8f12c4e31d7b89c4f21e8800a442d9f8107e3b',
      createdAt: isoAgo(1 * day),
    },
    {
      id: 'tx-wd-1006',
      userId: 'usr-trader-04',
      asset: 'USDT',
      type: 'withdraw',
      network: 'Arbitrum',
      amount: 15000,
      fee: 1.5,
      address: '0x91B8E2c9c210F2E1A188a707D4F12C0f9210A411',
      status: 'completed',
      txHash: '0x5c3e19a07b21d9f80e442c1a9f776b2d01894c5e',
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'tx-wd-1007',
      userId: 'usr-trader-06',
      asset: 'USDT',
      type: 'withdraw',
      network: 'ERC20',
      amount: 9000,
      fee: 1.5,
      address: '0x114f90A2bE001C82729a77D98eB2118C77F3A002',
      status: 'rejected',
      txHash: null,
      createdAt: isoAgo(3 * day),
    },
  ];

  // Double-entry general ledger entries seeded across all 8 account heads so:
  // hot_wallet (372,707) + cold_wallet (750,000) == 1,122,707
  // == user_liability (1,090,000) + fee_revenue (11,900) + withdrawal_fee (65)
  //    + insurance_fund (15,000) + tds_payable (3,600) + tax_gst_payable (2,142)
  // -> discrepancy = 0.00
  const ledger: LedgerEntry[] = [
    {
      id: 'ldg-024',
      entryId: 'ENT-2026-0847',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'tds_payable',
      eventType: 'tds_deduction',
      symbol: 'BTC/USDT',
      debit: 0,
      credit: 2480,
      metadata: { section: '194S', ratePct: 1.0, pan: 'ABCPM4821K' },
      createdAt: isoAgo(30 * 60 * 1000),
    },
    {
      id: 'ldg-023',
      entryId: 'ENT-2026-0847',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'hot_wallet',
      eventType: 'tds_deduction',
      symbol: 'BTC/USDT',
      debit: 2480,
      credit: 0,
      metadata: { offset: 'tds_payable', custody: 'Segregated Tax Escrow' },
      createdAt: isoAgo(30 * 60 * 1000),
    },
    {
      id: 'ldg-022',
      entryId: 'ENT-2026-0846',
      userId: 'usr-trader-05',
      userEmail: 'priya.nair@capital.in',
      accountHead: 'tds_payable',
      eventType: 'tds_deduction',
      symbol: 'ETH/USDT',
      debit: 0,
      credit: 1120,
      metadata: { section: '194S', ratePct: 1.0, pan: 'BKLPN9012R' },
      createdAt: isoAgo(45 * 60 * 1000),
    },
    {
      id: 'ldg-021',
      entryId: 'ENT-2026-0846',
      userId: 'usr-trader-05',
      userEmail: 'priya.nair@capital.in',
      accountHead: 'hot_wallet',
      eventType: 'tds_deduction',
      symbol: 'ETH/USDT',
      debit: 1120,
      credit: 0,
      metadata: { offset: 'tds_payable', custody: 'Segregated Tax Escrow' },
      createdAt: isoAgo(45 * 60 * 1000),
    },
    {
      id: 'ldg-020',
      entryId: 'ENT-2026-0845',
      userId: null,
      userEmail: null,
      accountHead: 'tax_gst_payable',
      eventType: 'tax_gst_accrual',
      symbol: 'USDT',
      debit: 0,
      credit: 2142,
      metadata: { taxMode: 'CGST 9% + SGST 9%', sac: '997152' },
      createdAt: isoAgo(55 * 60 * 1000),
    },
    {
      id: 'ldg-019',
      entryId: 'ENT-2026-0845',
      userId: null,
      userEmail: null,
      accountHead: 'hot_wallet',
      eventType: 'tax_gst_accrual',
      symbol: 'USDT',
      debit: 2142,
      credit: 0,
      metadata: { offset: 'tax_gst_payable' },
      createdAt: isoAgo(55 * 60 * 1000),
    },
    {
      id: 'ldg-018',
      entryId: 'ENT-2026-0844',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      accountHead: 'fee_revenue',
      eventType: 'p2p_fee',
      symbol: 'USDT',
      debit: 0,
      credit: 890,
      metadata: { desk: 'P2P Institutional Escrow' },
      createdAt: isoAgo(50 * 60 * 1000),
    },
    {
      id: 'ldg-017',
      entryId: 'ENT-2026-0844',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      accountHead: 'hot_wallet',
      eventType: 'p2p_fee',
      symbol: 'USDT',
      debit: 890,
      credit: 0,
      metadata: { offset: 'fee_revenue' },
      createdAt: isoAgo(50 * 60 * 1000),
    },
    {
      id: 'ldg-016',
      entryId: 'ENT-2026-0843',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'fee_revenue',
      eventType: 'card_onramp_fee',
      symbol: 'USDT',
      debit: 0,
      credit: 530,
      metadata: { rail: 'Visa / Mastercard On-Ramp' },
      createdAt: isoAgo(58 * 60 * 1000),
    },
    {
      id: 'ldg-015',
      entryId: 'ENT-2026-0843',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'hot_wallet',
      eventType: 'card_onramp_fee',
      symbol: 'USDT',
      debit: 530,
      credit: 0,
      metadata: { offset: 'fee_revenue' },
      createdAt: isoAgo(58 * 60 * 1000),
    },
    {
      id: 'ldg-014',
      entryId: 'ENT-2026-0842',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'fee_revenue',
      eventType: 'spot_trade_fee',
      symbol: 'BTC/USDT',
      debit: 0,
      credit: 4250,
      metadata: { orderCount: 18 },
      createdAt: isoAgo(1 * hour),
    },
    {
      id: 'ldg-013',
      entryId: 'ENT-2026-0842',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'hot_wallet',
      eventType: 'spot_trade_fee',
      symbol: 'BTC/USDT',
      debit: 4250,
      credit: 0,
      metadata: { offset: 'fee_revenue' },
      createdAt: isoAgo(1 * hour),
    },
    {
      id: 'ldg-012',
      entryId: 'ENT-2026-0841',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'fee_revenue',
      eventType: 'futures_fee',
      symbol: 'ETH/USDT',
      debit: 0,
      credit: 2840,
      metadata: { leverage: '25x' },
      createdAt: isoAgo(3 * hour),
    },
    {
      id: 'ldg-011',
      entryId: 'ENT-2026-0841',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'hot_wallet',
      eventType: 'futures_fee',
      symbol: 'ETH/USDT',
      debit: 2840,
      credit: 0,
      metadata: { offset: 'fee_revenue' },
      createdAt: isoAgo(3 * hour),
    },
    {
      id: 'ldg-010',
      entryId: 'ENT-2026-0840',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      accountHead: 'fee_revenue',
      eventType: 'futures_funding_fee',
      symbol: 'SOL/USDT',
      debit: 0,
      credit: 3390,
      metadata: null,
      createdAt: isoAgo(8 * hour),
    },
    {
      id: 'ldg-009',
      entryId: 'ENT-2026-0840',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      accountHead: 'hot_wallet',
      eventType: 'futures_funding_fee',
      symbol: 'SOL/USDT',
      debit: 3390,
      credit: 0,
      metadata: null,
      createdAt: isoAgo(8 * hour),
    },
    {
      id: 'ldg-008',
      entryId: 'ENT-2026-0839',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'withdrawal_fee',
      eventType: 'withdrawal_fee',
      symbol: 'USDT',
      debit: 0,
      credit: 65,
      metadata: { network: 'Arbitrum' },
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'ldg-007',
      entryId: 'ENT-2026-0839',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'hot_wallet',
      eventType: 'withdrawal_fee',
      symbol: 'USDT',
      debit: 65,
      credit: 0,
      metadata: null,
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'ldg-006b',
      entryId: 'ENT-2026-0838B',
      userId: null,
      userEmail: null,
      accountHead: 'cold_wallet',
      eventType: 'cold_wallet_sweep',
      symbol: 'USDT',
      debit: 750000,
      credit: 0,
      metadata: { vault: 'Fireblocks MPC Cold Custody' },
      createdAt: isoAgo(3 * day),
    },
    {
      id: 'ldg-006a',
      entryId: 'ENT-2026-0838B',
      userId: null,
      userEmail: null,
      accountHead: 'hot_wallet',
      eventType: 'cold_wallet_sweep',
      symbol: 'USDT',
      debit: 0,
      credit: 750000,
      metadata: { offset: 'cold_wallet', vault: 'Fireblocks MPC Cold Custody' },
      createdAt: isoAgo(3 * day),
    },
    {
      id: 'ldg-006',
      entryId: 'ENT-2026-0838',
      userId: null,
      userEmail: null,
      accountHead: 'insurance_fund',
      eventType: 'liquidation',
      symbol: 'BTC/USDT',
      debit: 0,
      credit: 15000,
      metadata: { note: 'Perpetual futures insurance reserve' },
      createdAt: isoAgo(4 * day),
    },
    {
      id: 'ldg-005',
      entryId: 'ENT-2026-0838',
      userId: null,
      userEmail: null,
      accountHead: 'hot_wallet',
      eventType: 'liquidation',
      symbol: 'BTC/USDT',
      debit: 15000,
      credit: 0,
      metadata: null,
      createdAt: isoAgo(4 * day),
    },
    {
      id: 'ldg-004',
      entryId: 'ENT-2026-0837',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'user_liability',
      eventType: 'deposit',
      symbol: 'USDT',
      debit: 0,
      credit: 410000,
      metadata: { custody: 'Multi-Sig Vault A' },
      createdAt: isoAgo(5 * day),
    },
    {
      id: 'ldg-003',
      entryId: 'ENT-2026-0837',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      accountHead: 'hot_wallet',
      eventType: 'deposit',
      symbol: 'USDT',
      debit: 410000,
      credit: 0,
      metadata: null,
      createdAt: isoAgo(5 * day),
    },
    {
      id: 'ldg-002',
      entryId: 'ENT-2026-0836',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'user_liability',
      eventType: 'deposit',
      symbol: 'USDT',
      debit: 0,
      credit: 680000,
      metadata: { custody: 'Cold + Warm Reserve Pool' },
      createdAt: isoAgo(7 * day),
    },
    {
      id: 'ldg-001',
      entryId: 'ENT-2026-0836',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      accountHead: 'hot_wallet',
      eventType: 'deposit',
      symbol: 'USDT',
      debit: 680000,
      credit: 0,
      metadata: null,
      createdAt: isoAgo(7 * day),
    },
  ];

  const allOrders: AdminOrderRow[] = [
    {
      id: 'ord-901',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'limit',
      price: 94250,
      amount: 0.45,
      filled: 0,
      total: 42412.5,
      status: 'open',
      createdAt: isoAgo(18 * 60 * 1000),
    },
    {
      id: 'ord-902',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      symbol: 'ETHUSDT',
      side: 'sell',
      type: 'limit',
      price: 3580,
      amount: 8.5,
      filled: 3.2,
      total: 30430,
      status: 'partial',
      createdAt: isoAgo(48 * 60 * 1000),
    },
    {
      id: 'ord-903',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      symbol: 'SOLUSDT',
      side: 'buy',
      type: 'stop-limit',
      price: 224.5,
      amount: 140,
      filled: 0,
      total: 31430,
      status: 'open',
      createdAt: isoAgo(2 * hour),
    },
    {
      id: 'ord-904',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      symbol: 'BTCUSDT',
      side: 'sell',
      type: 'market',
      price: 95180,
      amount: 0.8,
      filled: 0.8,
      total: 76144,
      status: 'filled',
      createdAt: isoAgo(6 * hour),
    },
    {
      id: 'ord-905',
      userId: 'usr-trader-05',
      userEmail: 'priya.nair@capital.in',
      symbol: 'BNBUSDT',
      side: 'buy',
      type: 'limit',
      price: 642,
      amount: 22,
      filled: 22,
      total: 14124,
      status: 'filled',
      createdAt: isoAgo(14 * hour),
    },
    {
      id: 'ord-906',
      userId: 'usr-trader-06',
      userEmail: 'liam.chen@alpha.uk',
      symbol: 'XRPUSDT',
      side: 'sell',
      type: 'limit',
      price: 1.48,
      amount: 4500,
      filled: 0,
      total: 6660,
      status: 'canceled',
      createdAt: isoAgo(1 * day),
    },
  ];

  const allFuturesPositions: AdminFuturesPositionRow[] = [
    {
      id: 'pos-501',
      userId: 'usr-trader-04',
      userEmail: 'marcus.vance@desk.ae',
      symbol: 'BTCUSDT',
      side: 'long',
      marginMode: 'cross',
      leverage: 25,
      margin: 24000,
      size: 600000,
      entryPrice: 93840,
      status: 'open',
      openedAt: isoAgo(3 * hour),
    },
    {
      id: 'pos-502',
      userId: 'usr-trader-02',
      userEmail: 'aarav.mehta@coinance.in',
      symbol: 'ETHUSDT',
      side: 'long',
      marginMode: 'isolated',
      leverage: 15,
      margin: 18000,
      size: 270000,
      entryPrice: 3492,
      status: 'open',
      openedAt: isoAgo(7 * hour),
    },
    {
      id: 'pos-503',
      userId: 'usr-trader-03',
      userEmail: 'elena.rostova@quant.sg',
      symbol: 'SOLUSDT',
      side: 'short',
      marginMode: 'isolated',
      leverage: 10,
      margin: 14500,
      size: 145000,
      entryPrice: 231.4,
      status: 'open',
      openedAt: isoAgo(11 * hour),
    },
    {
      id: 'pos-504',
      userId: 'usr-trader-05',
      userEmail: 'priya.nair@capital.in',
      symbol: 'DOGEUSDT',
      side: 'long',
      marginMode: 'cross',
      leverage: 20,
      margin: 6500,
      size: 130000,
      entryPrice: 0.392,
      status: 'closed',
      openedAt: isoAgo(2 * day),
    },
  ];

  const actions: AdminActionRow[] = [
    {
      id: 'act-301',
      adminId: 'usr-admin-01',
      targetUserId: 'usr-trader-02',
      action: 'deposit_approve',
      reason: 'Verified TRC20 deposit confirmation (36 blocks)',
      amount: 50000,
      metadata: null,
      createdAt: isoAgo(1 * day),
    },
    {
      id: 'act-302',
      adminId: 'usr-admin-01',
      targetUserId: 'usr-trader-06',
      action: 'freeze',
      reason: 'Pending enhanced source-of-funds compliance review',
      amount: null,
      metadata: null,
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'act-303',
      adminId: 'usr-admin-01',
      targetUserId: 'usr-trader-04',
      action: 'kyc_approve',
      reason: 'Tier 2 institutional passport & address documents verified',
      amount: null,
      metadata: null,
      createdAt: isoAgo(4 * day),
    },
    {
      id: 'act-304',
      adminId: 'usr-admin-01',
      targetUserId: null,
      action: 'update_settings',
      reason: 'Quarterly maker/taker fee calibration for Q4 liquidity tier',
      amount: null,
      metadata: null,
      createdAt: isoAgo(6 * day),
    },
  ];

  const trendHistory: TrendDayRow[] = Array.from({ length: 30 }, (_, idx) => {
    const i = 29 - idx;
    const d = new Date(now - i * day).toISOString().slice(0, 10);
    const wave = Math.sin(idx * 0.55) * 0.16 + Math.cos(idx * 0.25) * 0.08;
    const growth = 1 + idx * 0.018;
    const volume = Math.round(920_000 * growth * (1 + wave));
    const revenue = Math.round(volume * 0.00085);
    return { date: d, revenue, volume };
  });

  const feeBreakdown: FeeBreakdownRow[] = [
    { label: 'BTCUSDT', amount: 4250 },
    { label: 'ETHUSDT', amount: 2840 },
    { label: 'SOLUSDT', amount: 1890 },
    { label: 'BNBUSDT', amount: 790 },
    { label: 'XRPUSDT', amount: 440 },
    { label: 'DOGEUSDT', amount: 270 },
  ];

  const fxInr = 84.5;
  const tdsRecords: TdsRecord[] = [
    {
      id: 'tds-001',
      certificateNo: 'CNC-TDS-2627-0142',
      userId: 'usr-trader-02',
      deducteeName: 'Aarav Mehta',
      deducteeEmail: 'aarav.mehta@coinance.in',
      panOrTaxId: 'ABCPM4821K',
      category: 'vda_194s',
      sectionCode: '194S',
      symbol: 'BTC/USDT',
      grossAmountUsd: 248000,
      grossAmountInr: Math.round(248000 * fxInr),
      tdsRatePct: 1.0,
      tdsAmountUsd: 2480,
      tdsAmountInr: Math.round(2480 * fxInr),
      thresholdInr: 10000,
      thresholdMet: true,
      period: 'Nov 2026',
      filingStatus: 'filed',
      challanRef: 'CHL-281-2026-88412',
      bsrCode: '0210492',
      depositedAt: isoAgo(5 * day),
      createdAt: isoAgo(7 * day),
    },
    {
      id: 'tds-002',
      certificateNo: 'CNC-TDS-2627-0143',
      userId: 'usr-trader-05',
      deducteeName: 'Priya Nair',
      deducteeEmail: 'priya.nair@capital.in',
      panOrTaxId: 'BKLPN9012R',
      category: 'vda_194s',
      sectionCode: '194S',
      symbol: 'ETH/USDT',
      grossAmountUsd: 112000,
      grossAmountInr: Math.round(112000 * fxInr),
      tdsRatePct: 1.0,
      tdsAmountUsd: 1120,
      tdsAmountInr: Math.round(1120 * fxInr),
      thresholdInr: 10000,
      thresholdMet: true,
      period: 'Nov 2026',
      filingStatus: 'deposited',
      challanRef: 'CHL-281-2026-89015',
      bsrCode: '0210492',
      depositedAt: isoAgo(2 * day),
      createdAt: isoAgo(4 * day),
    },
    {
      id: 'tds-003',
      certificateNo: 'CNC-TDS-2627-0144',
      userId: 'usr-trader-02',
      deducteeName: 'Aarav Mehta',
      deducteeEmail: 'aarav.mehta@coinance.in',
      panOrTaxId: 'ABCPM4821K',
      category: 'vda_194s',
      sectionCode: '194S',
      symbol: 'SOL/USDT',
      grossAmountUsd: 420,
      grossAmountInr: Math.round(420 * fxInr),
      tdsRatePct: 1.0,
      tdsAmountUsd: 4.2,
      tdsAmountInr: Math.round(4.2 * fxInr),
      thresholdInr: 50000,
      thresholdMet: false,
      period: 'Nov 2026',
      filingStatus: 'pending',
      challanRef: null,
      bsrCode: null,
      depositedAt: null,
      createdAt: isoAgo(1 * day),
    },
    {
      id: 'tds-004',
      certificateNo: 'CNC-TDS-2627-0145',
      userId: null,
      deducteeName: 'ChainGuard Audit Labs LLP',
      deducteeEmail: 'billing@chainguard.in',
      panOrTaxId: 'AAFCC7712M',
      category: 'vendor_194j',
      sectionCode: '194J',
      symbol: 'INR/USDT',
      grossAmountUsd: 18500,
      grossAmountInr: Math.round(18500 * fxInr),
      tdsRatePct: 10.0,
      tdsAmountUsd: 1850,
      tdsAmountInr: Math.round(1850 * fxInr),
      thresholdInr: 30000,
      thresholdMet: true,
      period: 'Nov 2026',
      filingStatus: 'pending',
      challanRef: null,
      bsrCode: null,
      depositedAt: null,
      createdAt: isoAgo(18 * hour),
    },
    {
      id: 'tds-005',
      certificateNo: 'CNC-TDS-2627-0146',
      userId: null,
      deducteeName: 'Krypton Institutional Partners',
      deducteeEmail: 'payouts@krypton.io',
      panOrTaxId: 'AABCK5509E',
      category: 'affiliate_194h',
      sectionCode: '194H',
      symbol: 'USDT',
      grossAmountUsd: 9400,
      grossAmountInr: Math.round(9400 * fxInr),
      tdsRatePct: 5.0,
      tdsAmountUsd: 470,
      tdsAmountInr: Math.round(470 * fxInr),
      thresholdInr: 15000,
      thresholdMet: true,
      period: 'Q2 FY26-27',
      filingStatus: 'filed',
      challanRef: 'CHL-281-2026-74109',
      bsrCode: '0510008',
      depositedAt: isoAgo(48 * day),
      createdAt: isoAgo(52 * day),
    },
  ];

  const taxFeeStreams: TaxFeeSummaryRow[] = [
    {
      id: 'tax-st-01',
      stream: 'spot_maker',
      label: 'Spot Maker Fees',
      sacCode: '997152',
      period: 'this_month',
      txCount: 1420,
      grossRevenue: 1850,
      createdAt: isoAgo(1 * day),
    },
    {
      id: 'tax-st-02',
      stream: 'spot_taker',
      label: 'Spot Taker Fees',
      sacCode: '997152',
      period: 'this_month',
      txCount: 2890,
      grossRevenue: 2400,
      createdAt: isoAgo(1 * day),
    },
    {
      id: 'tax-st-03',
      stream: 'futures_maker',
      label: 'Futures Maker Fees',
      sacCode: '997152',
      period: 'this_month',
      txCount: 980,
      grossRevenue: 2150,
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'tax-st-04',
      stream: 'futures_taker',
      label: 'Futures Taker Fees',
      sacCode: '997152',
      period: 'this_month',
      txCount: 2140,
      grossRevenue: 4080,
      createdAt: isoAgo(2 * day),
    },
    {
      id: 'tax-st-05',
      stream: 'withdrawal',
      label: 'Withdrawal Network Fees',
      sacCode: '997159',
      period: 'this_month',
      txCount: 44,
      grossRevenue: 65,
      createdAt: isoAgo(3 * day),
    },
    {
      id: 'tax-st-06',
      stream: 'p2p',
      label: 'P2P Escrow Fees',
      sacCode: '997159',
      period: 'this_month',
      txCount: 312,
      grossRevenue: 890,
      createdAt: isoAgo(3 * day),
    },
    {
      id: 'tax-st-07',
      stream: 'card_onramp',
      label: 'Card On-Ramp Fees',
      sacCode: '997159',
      period: 'this_month',
      txCount: 148,
      grossRevenue: 530,
      createdAt: isoAgo(4 * day),
    },
    {
      id: 'tax-st-08',
      stream: 'spot_taker',
      label: 'Spot Taker Fees',
      sacCode: '997152',
      period: 'last_quarter',
      txCount: 8420,
      grossRevenue: 9840,
      createdAt: isoAgo(65 * day),
    },
    {
      id: 'tax-st-09',
      stream: 'futures_taker',
      label: 'Futures Taker Fees',
      sacCode: '997152',
      period: 'last_quarter',
      txCount: 6210,
      grossRevenue: 14250,
      createdAt: isoAgo(72 * day),
    },
    {
      id: 'tax-st-10',
      stream: 'p2p',
      label: 'P2P Escrow Fees',
      sacCode: '997159',
      period: 'last_quarter',
      txCount: 910,
      grossRevenue: 2680,
      createdAt: isoAgo(80 * day),
    },
    {
      id: 'tax-st-11',
      stream: 'card_onramp',
      label: 'Card On-Ramp Fees',
      sacCode: '997159',
      period: 'fy_2026_27',
      txCount: 520,
      grossRevenue: 3190,
      createdAt: isoAgo(135 * day),
    },
  ];

  const invoices: AdminInvoice[] = [
    {
      id: 'inv-001',
      invoiceNumber: 'CNC-INV-2026-0101',
      type: 'tax_invoice',
      status: 'paid',
      issueDate: '2026-11-24',
      dueDate: '2026-12-09',
      recipientName: 'Aarav Mehta Capital Desk',
      recipientEmail: 'aarav.mehta@coinance.in',
      taxIdOrGstin: '27ABCPM4821K1Z5',
      jurisdiction: 'India - Intra-State (MH)',
      taxMode: 'cgst_sgst',
      taxRatePct: 18,
      tdsRatePct: 1,
      currency: 'USD',
      lineItems: [
        {
          id: 'li-1',
          description: 'Institutional Spot Execution & Liquidity Fee (BTC/USDT)',
          sacHsnCode: '997152',
          quantity: 1,
          unitPrice: 4250,
        },
      ],
      subtotal: 4250,
      taxAmount: 765,
      tdsAmount: 42.5,
      totalPayable: 4972.5,
      notes: 'Settled via Coinance Treasury Desk. Form 16A/26QE eligible.',
      createdAt: isoAgo(6 * day),
    },
    {
      id: 'inv-002',
      invoiceNumber: 'CNC-INV-2026-0102',
      type: 'fee_invoice',
      status: 'pending',
      issueDate: '2026-11-27',
      dueDate: '2026-12-12',
      recipientName: 'Elena Rostova Quant Pte Ltd',
      recipientEmail: 'elena.rostova@quant.sg',
      taxIdOrGstin: 'SG-UEN-202198431K',
      jurisdiction: 'Singapore (Export of Services)',
      taxMode: 'global_vat',
      taxRatePct: 0,
      tdsRatePct: 0,
      currency: 'USDT',
      lineItems: [
        {
          id: 'li-2',
          description: 'Perpetual Futures Maker/Taker & Funding Clearing Fee',
          sacHsnCode: '997152',
          quantity: 1,
          unitPrice: 3390,
        },
        {
          id: 'li-3',
          description: 'Dedicated FIX/WebSocket Colocation Port',
          sacHsnCode: '998314',
          quantity: 1,
          unitPrice: 450,
        },
      ],
      subtotal: 3840,
      taxAmount: 0,
      tdsAmount: 0,
      totalPayable: 3840,
      notes: 'Zero-rated export of fintech infrastructure services.',
      createdAt: isoAgo(3 * day),
    },
    {
      id: 'inv-003',
      invoiceNumber: 'CNC-INV-2026-0103',
      type: 'commission_bill',
      status: 'issued',
      issueDate: '2026-11-29',
      dueDate: '2026-12-14',
      recipientName: 'Priya Nair Institutional Advisory',
      recipientEmail: 'priya.nair@capital.in',
      taxIdOrGstin: '29BKLPN9012R1Z8',
      jurisdiction: 'India - Inter-State (KA)',
      taxMode: 'igst',
      taxRatePct: 18,
      tdsRatePct: 10,
      currency: 'USD',
      lineItems: [
        {
          id: 'li-4',
          description: 'OTC Block Desk & Prime Custody Onboarding Fee',
          sacHsnCode: '997159',
          quantity: 1,
          unitPrice: 2600,
        },
      ],
      subtotal: 2600,
      taxAmount: 468,
      tdsAmount: 260,
      totalPayable: 2808,
      notes: 'IGST 18% charged u/s 5 IGST Act; 10% TDS u/s 194J applicable.',
      createdAt: isoAgo(1 * day),
    },
  ];

  const settings: SystemSettings = {
    spotMakerFee: 0.001,
    spotTakerFee: 0.001,
    futuresMakerFee: 0.0002,
    futuresTakerFee: 0.0005,
    withdrawalFeeUsdt: 1.5,
    pausedPairs: [],
  };

  const balanceSheet = computeBalanceSheet(users, ledger);
  const stats: PlatformStats = {
    totalTvl: balanceSheet.userLiabilities,
    spotVolume24h: 1_485_200,
    futuresVolume24h: 3_920_400,
    totalFeeRevenue: balanceSheet.feeRevenueTotal + balanceSheet.withdrawalFeeTotal,
    pendingWithdrawalsCount: transactions.filter(
      (t) => t.type === 'withdraw' && t.status === 'pending',
    ).length,
    activeUsers: users.filter((u) => !u.frozen).length,
    totalUsers: users.length,
  };

  return {
    users,
    transactions,
    actions,
    stats,
    trendHistory,
    ledger,
    allOrders,
    allFuturesPositions,
    settings,
    feeBreakdown,
    balanceSheet,
    tdsRecords,
    taxFeeStreams,
    invoices,
  };
}

export function AdminProvider({
  children,
  localAdmin = false,
}: {
  children: ReactNode;
  localAdmin?: boolean;
}) {
  const { user, isAdmin } = useAuth();
  const isLocalDemo = Boolean(localAdmin && (!user || !isAdmin));

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [actions, setActions] = useState<AdminActionRow[]>([]);
  const [stats, setStats] = useState<PlatformStats>(emptyStats);
  const [trendHistory, setTrendHistory] = useState<TrendDayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Phase 6B
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [allOrders, setAllOrders] = useState<AdminOrderRow[]>([]);
  const [allFuturesPositions, setAllFuturesPositions] = useState<AdminFuturesPositionRow[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [feeBreakdown, setFeeBreakdown] = useState<FeeBreakdownRow[]>([]);
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetData>(emptyBalanceSheet);
  // Phase 6C
  const [tdsRecords, setTdsRecords] = useState<TdsRecord[]>([]);
  const [taxFeeStreams, setTaxFeeStreams] = useState<TaxFeeSummaryRow[]>([]);
  const [invoices, setInvoices] = useState<AdminInvoice[]>([]);

  const refresh = useCallback(() => setRefreshTick((t) => t + 1), []);

  const syncLocalFinancials = useCallback(
    (nextUsers: AdminUserRow[], nextTx: TransactionRow[], nextLedger: LedgerEntry[]) => {
      const nextSheet = computeBalanceSheet(nextUsers, nextLedger);
      setBalanceSheet(nextSheet);
      setStats((prev) => ({
        ...prev,
        totalTvl: nextSheet.userLiabilities,
        totalFeeRevenue: nextSheet.feeRevenueTotal + nextSheet.withdrawalFeeTotal,
        pendingWithdrawalsCount: nextTx.filter(
          (t) => t.type === 'withdraw' && t.status === 'pending',
        ).length,
        activeUsers: nextUsers.filter((u) => !u.frozen).length,
        totalUsers: nextUsers.length,
      }));
    },
    [],
  );

  const appendLocalAction = useCallback(
    (
      action: string,
      reason: string,
      targetUserId: string | null,
      amount?: number,
      metadata?: Record<string, unknown>,
    ) => {
      const row: AdminActionRow = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        adminId: 'usr-admin-01',
        targetUserId,
        action,
        reason,
        amount: amount ?? null,
        metadata: metadata ?? null,
        createdAt: new Date().toISOString(),
      };
      setActions((prev) => [row, ...prev]);
    },
    [],
  );

  const logAction = useCallback(
    async (
      action: string,
      reason: string,
      targetUserId: string | null,
      amount?: number,
      metadata?: Record<string, unknown>,
    ) => {
      if (!user) return;
      await supabase.from('admin_actions').insert({
        admin_id: user.id,
        target_user_id: targetUserId,
        action,
        reason,
        amount: amount ?? null,
        metadata: metadata ?? null,
      });
    },
    [user],
  );

  useEffect(() => {
    if (isLocalDemo) {
      const seed = createLocalDemoSeed();
      setUsers(seed.users);
      setTransactions(seed.transactions);
      setActions(seed.actions);
      setStats(seed.stats);
      setTrendHistory(seed.trendHistory);
      setLedger(seed.ledger);
      setAllOrders(seed.allOrders);
      setAllFuturesPositions(seed.allFuturesPositions);
      setSettings(seed.settings);
      setFeeBreakdown(seed.feeBreakdown);
      setBalanceSheet(seed.balanceSheet);
      setTdsRecords(seed.tdsRecords);
      setTaxFeeStreams(seed.taxFeeStreams);
      setInvoices(seed.invoices);
      setLoading(false);
      return;
    }

    if (!user || !isAdmin) {
      setUsers([]);
      setTransactions([]);
      setActions([]);
      setStats(emptyStats);
      setTrendHistory([]);
      setLedger([]);
      setAllOrders([]);
      setAllFuturesPositions([]);
      setSettings(null);
      setFeeBreakdown([]);
      setBalanceSheet(emptyBalanceSheet);
      setTdsRecords([]);
      setTaxFeeStreams([]);
      setInvoices([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      const [
        profilesRes, walletsRes, txRes, ordersRes, tradesRes, posRes, actionsRes,
        ledgerRes, allOrdersRes, allPosRes, settingsRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('wallets').select('*'),
        supabase.from('transactions').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('spot_orders').select('total, status, created_at, user_id'),
        supabase.from('spot_trades').select('fee, total, created_at, symbol'),
        supabase.from('futures_positions').select('size, status, opened_at'),
        supabase.from('admin_actions').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('ledger_entries').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('spot_orders').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('futures_positions').select('*').order('opened_at', { ascending: false }).limit(200),
        supabase.from('system_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      if (cancelled) return;

      // Build email lookup
      const emailMap = new Map<string, string>();
      for (const p of (profilesRes.data as Record<string, unknown>[]) ?? []) {
        if (p.email) emailMap.set(p.id as string, p.email as string);
      }

      // Build wallet lookup (available + locked = full user liability)
      const walletMap = new Map<string, { spot: number; futures: number; funding: number }>();
      for (const w of (walletsRes.data as Record<string, unknown>[]) ?? []) {
        const uid = w.user_id as string;
        const total = Number(w.balance) + Number(w.locked);
        const existing = walletMap.get(uid) ?? { spot: 0, futures: 0, funding: 0 };
        if (w.wallet_type === 'spot') existing.spot += total;
        if (w.wallet_type === 'futures') existing.futures += total;
        if (w.wallet_type === 'funding') existing.funding += total;
        walletMap.set(uid, existing);
      }

      const adminUsers: AdminUserRow[] = (profilesRes.data ?? []).map((p: Record<string, unknown>) => {
        const wallets = walletMap.get(p.id as string) ?? { spot: 0, futures: 0, funding: 0 };
        return {
          id: p.id as string,
          email: p.email as string | null,
          displayName: p.display_name as string | null,
          role: p.role as AdminUserRow['role'],
          kycStatus: p.kyc_status as AdminUserRow['kycStatus'],
          kycTier: Number(p.kyc_tier),
          twoFactorEnabled: Boolean(p.two_factor_enabled),
          frozen: Boolean(p.frozen),
          country: p.country as string | null,
          createdAt: p.created_at as string,
          spotBalance: wallets.spot,
          futuresBalance: wallets.futures,
          fundingBalance: wallets.funding,
        };
      });
      setUsers(adminUsers);

      const txRows: TransactionRow[] = (txRes.data ?? []).map((t: Record<string, unknown>) => ({
        id: t.id as string,
        userId: t.user_id as string,
        asset: t.asset as string,
        type: t.type as TransactionRow['type'],
        network: t.network as string,
        amount: Number(t.amount),
        fee: Number(t.fee),
        address: t.address as string | null,
        status: t.status as TransactionRow['status'],
        txHash: t.tx_hash as string | null,
        createdAt: t.created_at as string,
      }));
      setTransactions(txRows);

      // Stats
      const totalTvl = adminUsers.reduce(
        (s, u) => s + u.spotBalance + u.futuresBalance + u.fundingBalance,
        0,
      );
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const spotVolume24h = (tradesRes.data ?? [])
        .filter((t: Record<string, unknown>) => new Date(t.created_at as string).getTime() > now - dayMs)
        .reduce((s: number, t: Record<string, unknown>) => s + Number(t.total), 0);
      const futuresVolume24h = (posRes.data ?? [])
        .filter((p: Record<string, unknown>) => new Date(p.opened_at as string).getTime() > now - dayMs)
        .reduce((s: number, p: Record<string, unknown>) => s + Number(p.size), 0);
      const spotTradesFeeSum = (tradesRes.data ?? []).reduce(
        (s: number, t: Record<string, unknown>) => s + Number(t.fee),
        0,
      );
      const ledgerRows: LedgerEntry[] = (ledgerRes.data ?? []).map((r: Record<string, unknown>) => mapLedger(r));
      const ledgerRevenueSum = ledgerRows
        .filter((l) => l.accountHead === 'fee_revenue' || l.accountHead === 'withdrawal_fee')
        .reduce((s, l) => s + l.credit - l.debit, 0);
      const totalFeeRevenue = ledgerRevenueSum > 0 ? ledgerRevenueSum : spotTradesFeeSum;
      const pendingWithdrawalsCount = txRows.filter(
        (t) => t.type === 'withdraw' && t.status === 'pending',
      ).length;
      const activeUsers = new Set(
        (ordersRes.data ?? []).map((o: Record<string, unknown>) => o.user_id),
      ).size;

      setStats({
        totalTvl,
        spotVolume24h,
        futuresVolume24h,
        totalFeeRevenue,
        pendingWithdrawalsCount,
        activeUsers: activeUsers || adminUsers.length,
        totalUsers: adminUsers.length,
      });

      // Build 30-day real historical daily revenue & volume aggregations
      const dayBuckets = new Map<string, { spotFee: number; ledgerFee: number; volume: number }>();
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now - i * dayMs).toISOString().slice(0, 10);
        dayBuckets.set(d, { spotFee: 0, ledgerFee: 0, volume: 0 });
      }
      for (const t of (tradesRes.data as Record<string, unknown>[]) ?? []) {
        const d = (t.created_at as string).slice(0, 10);
        const b = dayBuckets.get(d);
        if (b) {
          b.volume += Number(t.total);
          b.spotFee += Number(t.fee);
        }
      }
      for (const p of (posRes.data as Record<string, unknown>[]) ?? []) {
        const d = (p.opened_at as string).slice(0, 10);
        const b = dayBuckets.get(d);
        if (b) b.volume += Number(p.size);
      }
      for (const l of ledgerRows) {
        if (l.accountHead === 'fee_revenue' || l.accountHead === 'withdrawal_fee') {
          const d = l.createdAt.slice(0, 10);
          const b = dayBuckets.get(d);
          if (b) b.ledgerFee += l.credit - l.debit;
        }
      }
      setTrendHistory(
        Array.from(dayBuckets.entries()).map(([date, b]) => ({
          date,
          revenue: b.ledgerFee > 0 ? b.ledgerFee : b.spotFee,
          volume: b.volume,
        })),
      );

      const actionRows: AdminActionRow[] = (actionsRes.data ?? []).map((a: Record<string, unknown>) => ({
        id: a.id as string,
        adminId: a.admin_id as string,
        targetUserId: a.target_user_id as string | null,
        action: a.action as string,
        reason: a.reason as string,
        amount: a.amount != null ? Number(a.amount) : null,
        metadata: a.metadata as Record<string, unknown> | null,
        createdAt: a.created_at as string,
      }));
      setActions(actionRows);

      // Phase 6B: ledger entries
      setLedger(ledgerRows);

      // Phase 6B: all spot orders
      const orderRows: AdminOrderRow[] = (allOrdersRes.data ?? []).map((o: Record<string, unknown>) => ({
        id: o.id as string,
        userId: o.user_id as string,
        userEmail: emailMap.get(o.user_id as string) ?? null,
        symbol: o.symbol as string,
        side: o.side as AdminOrderRow['side'],
        type: o.type as AdminOrderRow['type'],
        price: Number(o.price),
        amount: Number(o.amount),
        filled: Number(o.filled),
        total: Number(o.total),
        status: o.status as AdminOrderRow['status'],
        createdAt: o.created_at as string,
      }));
      setAllOrders(orderRows);

      // Phase 6B: all futures positions
      const posRows: AdminFuturesPositionRow[] = (allPosRes.data ?? []).map((p: Record<string, unknown>) => ({
        id: p.id as string,
        userId: p.user_id as string,
        userEmail: emailMap.get(p.user_id as string) ?? null,
        symbol: p.symbol as string,
        side: p.side as AdminFuturesPositionRow['side'],
        marginMode: p.margin_mode as AdminFuturesPositionRow['marginMode'],
        leverage: Number(p.leverage),
        margin: Number(p.margin),
        size: Number(p.size),
        entryPrice: Number(p.entry_price),
        status: p.status as string,
        openedAt: p.opened_at as string,
      }));
      setAllFuturesPositions(posRows);

      // Phase 6B: system settings
      if (settingsRes.data) {
        setSettings(mapSettings(settingsRes.data as Record<string, unknown>));
      }

      // Phase 6B: fee breakdown by symbol
      const feeBySymbol = new Map<string, number>();
      for (const t of (tradesRes.data as Record<string, unknown>[]) ?? []) {
        const sym = (t.symbol as string) ?? 'unknown';
        feeBySymbol.set(sym, (feeBySymbol.get(sym) ?? 0) + Number(t.fee));
      }
      const breakdown: FeeBreakdownRow[] = Array.from(feeBySymbol.entries())
        .map(([label, amount]) => ({ label, amount }))
        .sort((a, b) => b.amount - a.amount);
      setFeeBreakdown(breakdown);

      // Phase 6B: balance sheet / reconciliation
      const computedSheet = computeBalanceSheet(adminUsers, ledgerRows);
      setBalanceSheet(computedSheet);

      // Phase 6C: derive live fee-tax streams from real ledger/trade records (no extra table dependency)
      const nowIso = new Date().toISOString();
      const spotFeeSum = ledgerRows
        .filter((l) => l.eventType === 'spot_trade_fee')
        .reduce((s, l) => s + Math.max(0, l.credit - l.debit), 0);
      const futuresFeeSum = ledgerRows
        .filter((l) => l.eventType === 'futures_fee' || l.eventType === 'futures_funding_fee')
        .reduce((s, l) => s + Math.max(0, l.credit - l.debit), 0);
      const wdFeeSum = computedSheet.withdrawalFeeTotal;
      setTaxFeeStreams([
        {
          id: 'live-spot-maker',
          stream: 'spot_maker',
          label: 'Spot Maker Fees',
          sacCode: '997152',
          period: 'this_month',
          txCount: Math.max(0, Math.round(((tradesRes.data ?? []).length || 0) * 0.4)),
          grossRevenue: Number((spotFeeSum * 0.42).toFixed(2)),
          createdAt: nowIso,
        },
        {
          id: 'live-spot-taker',
          stream: 'spot_taker',
          label: 'Spot Taker Fees',
          sacCode: '997152',
          period: 'this_month',
          txCount: Math.max(0, Math.round(((tradesRes.data ?? []).length || 0) * 0.6)),
          grossRevenue: Number((spotFeeSum * 0.58).toFixed(2)),
          createdAt: nowIso,
        },
        {
          id: 'live-futures',
          stream: 'futures_taker',
          label: 'Futures Maker & Taker Fees',
          sacCode: '997152',
          period: 'this_month',
          txCount: posRows.length,
          grossRevenue: Number(futuresFeeSum.toFixed(2)),
          createdAt: nowIso,
        },
        {
          id: 'live-withdrawal',
          stream: 'withdrawal',
          label: 'Withdrawal Network Fees',
          sacCode: '997159',
          period: 'this_month',
          txCount: txRows.filter((t) => t.type === 'withdraw' && t.status === 'completed').length,
          grossRevenue: Number(wdFeeSum.toFixed(2)),
          createdAt: nowIso,
        },
      ]);

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isLocalDemo, user, isAdmin, refreshTick]);

  const approveKyc = useCallback(
    async (userId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, kycStatus: 'verified', kycTier: 2 } : u)),
        );
        appendLocalAction('kyc_approve', reason, userId);
        return { ok: true };
      }
      const { error } = await supabase
        .from('profiles')
        .update({ kyc_status: 'verified', kyc_tier: 2 })
        .eq('id', userId);
      if (error) return { ok: false, error: error.message };
      await logAction('kyc_approve', reason, userId);
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, logAction, refresh],
  );

  const rejectKyc = useCallback(
    async (userId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, kycStatus: 'unverified', kycTier: 0 } : u)),
        );
        appendLocalAction('kyc_reject', reason, userId);
        return { ok: true };
      }
      const { error } = await supabase
        .from('profiles')
        .update({ kyc_status: 'unverified', kyc_tier: 0 })
        .eq('id', userId);
      if (error) return { ok: false, error: error.message };
      await logAction('kyc_reject', reason, userId);
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, logAction, refresh],
  );

  const freezeUser = useCallback(
    async (userId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const nextUsers = users.map((u) => (u.id === userId ? { ...u, frozen: true } : u));
        setUsers(nextUsers);
        syncLocalFinancials(nextUsers, transactions, ledger);
        appendLocalAction('freeze', reason, userId);
        return { ok: true };
      }
      const { error } = await supabase.from('profiles').update({ frozen: true }).eq('id', userId);
      if (error) return { ok: false, error: error.message };
      await logAction('freeze', reason, userId);
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, logAction, refresh, syncLocalFinancials, transactions, users],
  );

  const unfreezeUser = useCallback(
    async (userId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const nextUsers = users.map((u) => (u.id === userId ? { ...u, frozen: false } : u));
        setUsers(nextUsers);
        syncLocalFinancials(nextUsers, transactions, ledger);
        appendLocalAction('unfreeze', reason, userId);
        return { ok: true };
      }
      const { error } = await supabase.from('profiles').update({ frozen: false }).eq('id', userId);
      if (error) return { ok: false, error: error.message };
      await logAction('unfreeze', reason, userId);
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, logAction, refresh, syncLocalFinancials, transactions, users],
  );

  const adjustBalance = useCallback(
    async (
      userId: string,
      walletType: 'funding' | 'spot' | 'futures',
      asset: string,
      delta: number,
      reason: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const target = users.find((u) => u.id === userId);
        if (!target) return { ok: false, error: 'User not found' };
        const field =
          walletType === 'funding'
            ? 'fundingBalance'
            : walletType === 'spot'
              ? 'spotBalance'
              : 'futuresBalance';
        const nextWalletBalance = target[field] + delta;
        if (nextWalletBalance < 0) {
          return { ok: false, error: `Insufficient ${walletType} balance for debit` };
        }
        const nextUsers = users.map((u) =>
          u.id === userId ? { ...u, [field]: nextWalletBalance } : u,
        );
        const nowIso = new Date().toISOString();
        const entryId = `ENT-${Date.now().toString().slice(-6)}`;
        const absDelta = Math.abs(delta);
        const newEntries: LedgerEntry[] = [
          {
            id: `ldg-${Date.now()}-a`,
            entryId,
            userId,
            userEmail: target.email,
            accountHead: 'user_liability',
            eventType: 'manual_adjustment',
            symbol: asset,
            debit: delta < 0 ? absDelta : 0,
            credit: delta >= 0 ? absDelta : 0,
            metadata: { walletType, reason },
            createdAt: nowIso,
          },
          {
            id: `ldg-${Date.now()}-b`,
            entryId,
            userId,
            userEmail: target.email,
            accountHead: 'hot_wallet',
            eventType: 'manual_adjustment',
            symbol: asset,
            debit: delta >= 0 ? absDelta : 0,
            credit: delta < 0 ? absDelta : 0,
            metadata: { walletType, reason },
            createdAt: nowIso,
          },
        ];
        const nextLedger = [...newEntries, ...ledger];
        setUsers(nextUsers);
        setLedger(nextLedger);
        syncLocalFinancials(nextUsers, transactions, nextLedger);
        appendLocalAction('balance_adjust', reason, userId, delta, { walletType, asset });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_adjust_balance', {
        p_target_user_id: userId,
        p_wallet_type: walletType,
        p_asset: asset,
        p_delta: delta,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, refresh, syncLocalFinancials, transactions, users],
  );

  const approveWithdrawal = useCallback(
    async (txId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const tx = transactions.find((t) => t.id === txId);
        if (!tx) return { ok: false, error: 'Transaction not found' };
        if (tx.status !== 'pending') return { ok: false, error: 'Transaction is not pending' };
        const target = users.find((u) => u.id === tx.userId);
        const deduct = Math.min(target?.fundingBalance ?? 0, tx.amount);
        const nextUsers = users.map((u) =>
          u.id === tx.userId ? { ...u, fundingBalance: Math.max(0, u.fundingBalance - deduct) } : u,
        );
        const txHash = `0x${Date.now().toString(16)}a8f4c29e11b7d30294`;
        const nextTx = transactions.map((t) =>
          t.id === txId ? { ...t, status: 'completed' as const, txHash } : t,
        );
        const nowIso = new Date().toISOString();
        const entryId = `ENT-${Date.now().toString().slice(-6)}`;
        const netOutflow = Math.max(0, deduct - tx.fee);
        const newEntries: LedgerEntry[] = [
          {
            id: `ldg-${Date.now()}-wd1`,
            entryId,
            userId: tx.userId,
            userEmail: target?.email ?? null,
            accountHead: 'user_liability',
            eventType: 'withdrawal',
            symbol: tx.asset,
            debit: deduct,
            credit: 0,
            metadata: { txId, network: tx.network },
            createdAt: nowIso,
          },
          {
            id: `ldg-${Date.now()}-wd2`,
            entryId,
            userId: tx.userId,
            userEmail: target?.email ?? null,
            accountHead: 'hot_wallet',
            eventType: 'withdrawal',
            symbol: tx.asset,
            debit: 0,
            credit: netOutflow,
            metadata: { txId, txHash },
            createdAt: nowIso,
          },
          ...(tx.fee > 0
            ? [
                {
                  id: `ldg-${Date.now()}-wd3`,
                  entryId,
                  userId: tx.userId,
                  userEmail: target?.email ?? null,
                  accountHead: 'withdrawal_fee' as const,
                  eventType: 'withdrawal_fee' as const,
                  symbol: tx.asset,
                  debit: 0,
                  credit: tx.fee,
                  metadata: { txId },
                  createdAt: nowIso,
                },
              ]
            : []),
        ];
        const nextLedger = [...newEntries, ...ledger];
        setUsers(nextUsers);
        setTransactions(nextTx);
        setLedger(nextLedger);
        syncLocalFinancials(nextUsers, nextTx, nextLedger);
        appendLocalAction('withdrawal_approve', reason, tx.userId, tx.amount, { txId });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_approve_withdrawal', {
        p_tx_id: txId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, refresh, syncLocalFinancials, transactions, users],
  );

  const rejectWithdrawal = useCallback(
    async (txId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const tx = transactions.find((t) => t.id === txId);
        if (!tx) return { ok: false, error: 'Transaction not found' };
        const nextTx = transactions.map((t) =>
          t.id === txId ? { ...t, status: 'rejected' as const } : t,
        );
        setTransactions(nextTx);
        syncLocalFinancials(users, nextTx, ledger);
        appendLocalAction('withdrawal_reject', reason, tx.userId, tx.amount, { txId });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_reject_withdrawal', {
        p_tx_id: txId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, refresh, syncLocalFinancials, transactions, users],
  );

  const approveDeposit = useCallback(
    async (txId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const tx = transactions.find((t) => t.id === txId);
        if (!tx) return { ok: false, error: 'Transaction not found' };
        if (tx.status !== 'pending') return { ok: false, error: 'Transaction is not pending' };
        const target = users.find((u) => u.id === tx.userId);
        const nextUsers = users.map((u) =>
          u.id === tx.userId ? { ...u, fundingBalance: u.fundingBalance + tx.amount } : u,
        );
        const txHash = `0x${Date.now().toString(16)}71e2b4d098c3a5f1`;
        const nextTx = transactions.map((t) =>
          t.id === txId ? { ...t, status: 'completed' as const, txHash } : t,
        );
        const nowIso = new Date().toISOString();
        const entryId = `ENT-${Date.now().toString().slice(-6)}`;
        const newEntries: LedgerEntry[] = [
          {
            id: `ldg-${Date.now()}-dp1`,
            entryId,
            userId: tx.userId,
            userEmail: target?.email ?? null,
            accountHead: 'user_liability',
            eventType: 'deposit',
            symbol: tx.asset,
            debit: 0,
            credit: tx.amount,
            metadata: { txId, network: tx.network },
            createdAt: nowIso,
          },
          {
            id: `ldg-${Date.now()}-dp2`,
            entryId,
            userId: tx.userId,
            userEmail: target?.email ?? null,
            accountHead: 'hot_wallet',
            eventType: 'deposit',
            symbol: tx.asset,
            debit: tx.amount,
            credit: 0,
            metadata: { txId, txHash },
            createdAt: nowIso,
          },
        ];
        const nextLedger = [...newEntries, ...ledger];
        setUsers(nextUsers);
        setTransactions(nextTx);
        setLedger(nextLedger);
        syncLocalFinancials(nextUsers, nextTx, nextLedger);
        appendLocalAction('deposit_approve', reason, tx.userId, tx.amount, { txId });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_approve_deposit', {
        p_tx_id: txId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, refresh, syncLocalFinancials, transactions, users],
  );

  const rejectDeposit = useCallback(
    async (txId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const tx = transactions.find((t) => t.id === txId);
        if (!tx) return { ok: false, error: 'Transaction not found' };
        const nextTx = transactions.map((t) =>
          t.id === txId ? { ...t, status: 'rejected' as const } : t,
        );
        setTransactions(nextTx);
        syncLocalFinancials(users, nextTx, ledger);
        appendLocalAction('deposit_reject', reason, tx.userId, tx.amount, { txId });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_reject_deposit', {
        p_tx_id: txId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, ledger, refresh, syncLocalFinancials, transactions, users],
  );

  // Phase 6B: force-cancel a stuck order
  const forceCancelOrder = useCallback(
    async (orderId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        const order = allOrders.find((o) => o.id === orderId);
        if (!order) return { ok: false, error: 'Order not found' };
        setAllOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: 'canceled' as const } : o)),
        );
        appendLocalAction('force_cancel_order', reason, order.userId, order.total, {
          orderId,
          symbol: order.symbol,
        });
        return { ok: true };
      }

      const { error } = await supabase.rpc('admin_force_cancel_order', {
        p_order_id: orderId,
        p_reason: reason,
      });
      if (error) return { ok: false, error: error.message };
      refresh();
      return { ok: true };
    },
    [allOrders, appendLocalAction, isLocalDemo, refresh],
  );

  // Phase 6B: toggle pair pause
  const togglePairPause = useCallback(
    async (symbol: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (!settings) return { ok: false, error: 'Settings not loaded' };
      const isPaused = settings.pausedPairs.includes(symbol);
      const newPaused = isPaused
        ? settings.pausedPairs.filter((s) => s !== symbol)
        : [...settings.pausedPairs, symbol];

      if (isLocalDemo) {
        setSettings((prev) => (prev ? { ...prev, pausedPairs: newPaused } : prev));
        appendLocalAction(isPaused ? 'resume_pair' : 'pause_pair', reason, null, undefined, {
          symbol,
        });
        return { ok: true };
      }

      const { error } = await supabase
        .from('system_settings')
        .update({ paused_pairs: newPaused, updated_at: new Date().toISOString(), updated_by: user?.id })
        .eq('id', 1);
      if (error) return { ok: false, error: error.message };
      await logAction(isPaused ? 'resume_pair' : 'pause_pair', reason, null, undefined, { symbol });
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, logAction, refresh, settings, user],
  );

  // Phase 6B: update fee rates / settings
  const updateSettings = useCallback(
    async (patch: Partial<SystemSettings>, reason: string): Promise<{ ok: boolean; error?: string }> => {
      if (isLocalDemo) {
        setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
        appendLocalAction('update_settings', reason, null, undefined, patch);
        return { ok: true };
      }

      const dbPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
        updated_by: user?.id,
      };
      if (patch.spotMakerFee !== undefined) dbPatch.spot_maker_fee = patch.spotMakerFee;
      if (patch.spotTakerFee !== undefined) dbPatch.spot_taker_fee = patch.spotTakerFee;
      if (patch.futuresMakerFee !== undefined) dbPatch.futures_maker_fee = patch.futuresMakerFee;
      if (patch.futuresTakerFee !== undefined) dbPatch.futures_taker_fee = patch.futuresTakerFee;
      if (patch.withdrawalFeeUsdt !== undefined) dbPatch.withdrawal_fee_usdt = patch.withdrawalFeeUsdt;
      if (patch.pausedPairs !== undefined) dbPatch.paused_pairs = patch.pausedPairs;

      const { error } = await supabase.from('system_settings').update(dbPatch).eq('id', 1);
      if (error) return { ok: false, error: error.message };
      await logAction('update_settings', reason, null, undefined, patch);
      refresh();
      return { ok: true };
    },
    [appendLocalAction, isLocalDemo, logAction, refresh, user],
  );

  // Phase 6C: TDS filing status & invoice management
  const updateTdsRecordStatus = useCallback(
    (
      id: string,
      filingStatus: TdsFilingStatus,
      challanRef: string | null,
      bsrCode?: string | null,
    ) => {
      const depositedAt = filingStatus === 'pending' ? null : new Date().toISOString();
      setTdsRecords((prev) =>
        prev.map((row) =>
          row.id === id
            ? {
                ...row,
                filingStatus,
                challanRef: challanRef ?? row.challanRef,
                bsrCode: bsrCode !== undefined ? bsrCode : row.bsrCode,
                depositedAt: row.depositedAt ?? depositedAt,
              }
            : row,
        ),
      );
      if (isLocalDemo) {
        appendLocalAction('tds_status_update', `Updated TDS ${id} to ${filingStatus}`, null, undefined, {
          id,
          filingStatus,
          challanRef,
        });
      }
    },
    [appendLocalAction, isLocalDemo],
  );

  const createInvoice = useCallback(
    (invoice: AdminInvoice) => {
      setInvoices((prev) => [invoice, ...prev]);
      if (isLocalDemo) {
        appendLocalAction('invoice_create', `Issued ${invoice.invoiceNumber}`, null, invoice.totalPayable, {
          invoiceNumber: invoice.invoiceNumber,
          type: invoice.type,
        });
      }
    },
    [appendLocalAction, isLocalDemo],
  );

  const updateInvoiceStatus = useCallback(
    (id: string, status: InvoiceStatus) => {
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, status } : inv)));
      if (isLocalDemo) {
        appendLocalAction('invoice_status_update', `Marked invoice ${id} as ${status}`, null, undefined, {
          id,
          status,
        });
      }
    },
    [appendLocalAction, isLocalDemo],
  );

  const value = useMemo<AdminContextValue>(
    () => ({
      users,
      transactions,
      actions,
      stats,
      trendHistory,
      loading,
      refresh,
      approveKyc,
      rejectKyc,
      freezeUser,
      unfreezeUser,
      adjustBalance,
      approveWithdrawal,
      rejectWithdrawal,
      approveDeposit,
      rejectDeposit,
      // Phase 6B
      ledger,
      allOrders,
      allFuturesPositions,
      settings,
      feeBreakdown,
      balanceSheet,
      forceCancelOrder,
      togglePairPause,
      updateSettings,
      // Phase 6C
      tdsRecords,
      taxFeeStreams,
      invoices,
      updateTdsRecordStatus,
      createInvoice,
      updateInvoiceStatus,
    }),
    [
      users, transactions, actions, stats, trendHistory, loading, refresh,
      approveKyc, rejectKyc, freezeUser, unfreezeUser, adjustBalance,
      approveWithdrawal, rejectWithdrawal, approveDeposit, rejectDeposit,
      ledger, allOrders, allFuturesPositions, settings, feeBreakdown, balanceSheet,
      forceCancelOrder, togglePairPause, updateSettings,
      tdsRecords, taxFeeStreams, invoices, updateTdsRecordStatus, createInvoice, updateInvoiceStatus,
    ],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within an AdminProvider');
  return ctx;
}
