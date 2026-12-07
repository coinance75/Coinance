export type Trend = 'up' | 'down';

export type AssetClass = 'crypto' | 'forex' | 'commodity' | 'futures';

export type WorkspaceMode = 'pro' | 'simple';

export type MarketCategory =
  | 'Crypto Major'
  | 'Crypto Minor'
  | 'Metals & Commodities'
  | 'Forex'
  | 'Futures';

export interface Coin {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  category: MarketCategory;
  assetClass: AssetClass;
  /** Last price in quote currency (USDT). */
  price: number;
  /** Absolute 24h change in quote. */
  change24h: number;
  /** Percent 24h change. */
  changePct24h: number;
  /** 24h high. */
  high24h: number;
  /** 24h low. */
  low24h: number;
  /** 24h quote volume. */
  volume24h: number;
  /** Seed for deterministic sparkline shape. */
  sparkSeed: number;
  /** Minimum price increment. */
  tickSize: number;
  /** Minimum quantity increment. */
  lotSize: number;
  /** Minimum order notional in quote currency. */
  minNotional: number;
  /** Market trading session schedule. */
  tradingHours: string;
  /** Maximum supported leverage for perpetual / margin trading. */
  maxLeverage: number;
  /** Maker fee rate as decimal (e.g. 0.0008 = 0.08%). */
  makerFee: number;
  /** Taker fee rate as decimal (e.g. 0.001 = 0.10%). */
  takerFee: number;
  /** Highlight badge for newly listed instruments. */
  isNewListing?: boolean;
  /** Indicative 8h perpetual funding rate as decimal. */
  fundingRate?: number;
}

export interface TickerPrice {
  symbol: string;
  price: number;
  prevPrice: number;
  changePct24h: number;
  change24h?: number;
  high24h?: number;
  low24h?: number;
  volume24h?: number;
  trend: Trend;
  updatedAt: number;
}

export interface MoverRow extends Coin {
  spark: number[];
}

export type Page = 'home' | 'markets' | 'trade' | 'futures' | 'assets' | 'download' | 'p2p';

export type OnRampMode = 'card' | 'p2p' | 'bank';

export type MarketMoverTab = 'hot' | 'gainers' | 'losers' | 'volume';

export type MarketsFilter =
  | 'Favorites'
  | 'All'
  | 'Crypto Major'
  | 'Crypto Minor'
  | 'Metals & Commodities'
  | 'Forex'
  | 'Futures'
  /** @deprecated Legacy filter aliases kept temporarily for Stage 1 compatibility */
  | 'Spot'
  | 'Meme'
  | 'AI';

export type SortKey = 'volume24h' | 'changePct24h' | 'price';
export type SortDir = 'asc' | 'desc';

/* ───────────── Phase 2: Spot Trading Terminal ───────────── */

export type Timeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D';

export type OrderSide = 'buy' | 'sell';

export type TimeInForce = 'GTC' | 'IOC' | 'FOK';

export type OrderType = 'limit' | 'market' | 'stop-limit' | 'oco';

export type OrderStatus = 'open' | 'filled' | 'canceled' | 'partial';

export interface Order {
  id: string;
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
  note?: string;
  amount: number;
  filled: number;
  total: number;
  status: OrderStatus;
  createdAt: number;
  updatedAt: number;
}

export interface TradeRecord {
  id: string;
  orderId: string;
  symbol: string;
  base: string;
  side: OrderSide;
  price: number;
  amount: number;
  total: number;
  fee: number;
  createdAt: number;
}

export interface OrderBookLevel {
  price: number;
  amount: number;
  total: number;
}

export interface MarketTrade {
  id: string;
  price: number;
  amount: number;
  side: OrderSide;
  time: number;
}

export interface OrderBook {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
}

export interface Balance {
  usdt: number;
  [base: string]: number;
}

/* ───────────── Phase 3: Perpetual Futures & Copy Trading ───────────── */

export type MarginMode = 'cross' | 'isolated';

export type FuturesOrderType = 'market' | 'limit' | 'stop' | 'trigger';

export type FuturesOrderStatus = 'open' | 'filled' | 'canceled' | 'triggered';

export type PositionSide = 'long' | 'short';

export interface FuturesOrder {
  id: string;
  symbol: string;
  base: string;
  quote: string;
  side: PositionSide;
  type: FuturesOrderType;
  marginMode: MarginMode;
  leverage: number;
  margin: number;
  price: number;
  triggerPrice?: number;
  tp: number;
  sl: number;
  reduceOnly?: boolean;
  qty: number;
  filledQty: number;
  fee: number;
  status: FuturesOrderStatus;
  createdAt: number;
  updatedAt: number;
}

export interface FuturesFillRecord {
  id: string;
  orderId: string;
  symbol: string;
  base: string;
  quote: string;
  side: PositionSide;
  type: FuturesOrderType;
  action: 'open' | 'close' | 'partial-close' | 'reverse' | 'liquidation';
  price: number;
  qty: number;
  notional: number;
  fee: number;
  realizedPnl: number;
  createdAt: number;
}

export interface FuturesPosition {
  id: string;
  symbol: string;
  base: string;
  side: PositionSide;
  marginMode: MarginMode;
  leverage: number;
  /** Margin committed in USDT. */
  margin: number;
  /** Position notional size in USDT. */
  size: number;
  /** Quantity in base asset. */
  qty: number;
  entryPrice: number;
  /** Take-profit price (0 = none). */
  tp: number;
  /** Stop-loss price (0 = none). */
  sl: number;
  openedAt: number;
}

export interface CopyTrader {
  id: string;
  name: string;
  avatarSeed: number;
  roi30d: number;
  pnl30d: number;
  winRate: number;
  copiers: number;
  aum: number;
  followers: number;
  maxDrawdown: number;
  strategy: string;
  pairs: string[];
}

export interface ActiveCopy {
  id: string;
  traderId: string;
  traderName: string;
  amount: number;
  stopLossPct: number;
  /** Realized PnL accumulator. */
  pnl: number;
  startedAt: number;
}

export type FuturesTab = 'trading' | 'positions' | 'copy';

/* ───────────── Phase 4: Auth, KYC & Wallet System ───────────── */

export type UserRole = 'user' | 'admin';

export type KycStatus = 'unverified' | 'pending' | 'verified';

export type WalletType = 'funding' | 'spot' | 'futures';

export type CurrencyDisplay = 'USDT' | 'USD' | 'INR';

export interface UserProfile {
  id: string;
  email: string | null;
  phone?: string | null;
  displayName: string | null;
  role: UserRole;
  kycStatus: KycStatus;
  kycTier: number;
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;
  country: string | null;
  frozen: boolean;
}

export interface WalletRow {
  id: string;
  userId: string;
  asset: string;
  walletType: WalletType;
  balance: number;
  locked: number;
}

export type TxType = 'deposit' | 'withdraw' | 'transfer';
export type TxStatus = 'pending' | 'completed' | 'rejected';

export interface TransactionRow {
  id: string;
  userId: string;
  asset: string;
  type: TxType;
  network: string;
  amount: number;
  fee: number;
  address: string | null;
  status: TxStatus;
  txHash: string | null;
  createdAt: string;
}

/* ───────────── Phase 6A: Admin Panel ───────────── */

export type AdminSection =
  | 'overview'
  | 'users'
  | 'transactions'
  | 'orders'
  | 'accounting'
  | 'invoices_tax'
  | 'settings';

export interface AdminUserRow {
  id: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  kycStatus: KycStatus;
  kycTier: number;
  twoFactorEnabled: boolean;
  frozen: boolean;
  country: string | null;
  createdAt: string;
  spotBalance: number;
  futuresBalance: number;
  fundingBalance: number;
}

export interface AdminActionRow {
  id: string;
  adminId: string;
  targetUserId: string | null;
  action: string;
  reason: string;
  amount: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface PlatformStats {
  totalTvl: number;
  spotVolume24h: number;
  futuresVolume24h: number;
  totalFeeRevenue: number;
  pendingWithdrawalsCount: number;
  activeUsers: number;
  totalUsers: number;
}

/* ───────────── Phase 6B: Accounting, Ledger & Order Management ───────────── */

export type LedgerAccountHead =
  | 'user_liability'
  | 'fee_revenue'
  | 'hot_wallet'
  | 'cold_wallet'
  | 'tds_payable'
  | 'tax_gst_payable'
  | 'insurance_fund'
  | 'withdrawal_fee';

export type LedgerEventType =
  | 'spot_trade_fee'
  | 'futures_funding_fee'
  | 'futures_fee'
  | 'deposit'
  | 'withdrawal'
  | 'withdrawal_fee'
  | 'manual_adjustment'
  | 'liquidation'
  | 'transfer'
  | 'tds_deduction'
  | 'tax_gst_accrual'
  | 'cold_wallet_sweep'
  | 'p2p_fee'
  | 'card_onramp_fee';

export interface LedgerEntry {
  id: string;
  entryId: string;
  userId: string | null;
  userEmail: string | null;
  accountHead: LedgerAccountHead;
  eventType: LedgerEventType;
  symbol: string | null;
  debit: number;
  credit: number;
  runningBalance?: number;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SystemSettings {
  spotMakerFee: number;
  spotTakerFee: number;
  futuresMakerFee: number;
  futuresTakerFee: number;
  withdrawalFeeUsdt: number;
  pausedPairs: string[];
}

export interface FeeBreakdownRow {
  label: string;
  amount: number;
}

export interface BalanceSheetData {
  userLiabilities: number;
  platformReserves: number;
  hotWalletReserves?: number;
  coldWalletReserves?: number;
  tdsPayableTotal?: number;
  taxGstPayableTotal?: number;
  insuranceFundTotal?: number;
  discrepancy: number;
  feeRevenueTotal: number;
  withdrawalFeeTotal: number;
}

/* ───────────── Phase 6C: Tax, TDS & Invoicing Suite ───────────── */

export type TdsCategory = 'vda_194s' | 'vendor_194j' | 'affiliate_194h';

export type TdsFilingStatus = 'pending' | 'deposited' | 'filed';

export interface TdsRecord {
  id: string;
  certificateNo: string;
  userId: string | null;
  deducteeName: string;
  deducteeEmail: string;
  panOrTaxId: string;
  category: TdsCategory;
  sectionCode: '194S' | '194J' | '194H';
  symbol: string;
  grossAmountUsd: number;
  grossAmountInr: number;
  tdsRatePct: number;
  tdsAmountUsd: number;
  tdsAmountInr: number;
  thresholdInr: number;
  thresholdMet: boolean;
  period: string;
  filingStatus: TdsFilingStatus;
  challanRef: string | null;
  bsrCode: string | null;
  depositedAt: string | null;
  createdAt: string;
}

export type TaxJurisdictionMode = 'cgst_sgst' | 'igst' | 'global_vat';

export type TaxPeriodFilter = 'this_month' | 'last_quarter' | 'fy_2026_27' | 'all';

export type FeeTaxStream =
  | 'spot_maker'
  | 'spot_taker'
  | 'futures_maker'
  | 'futures_taker'
  | 'withdrawal'
  | 'p2p'
  | 'card_onramp';

export interface TaxFeeSummaryRow {
  id: string;
  stream: FeeTaxStream;
  label: string;
  sacCode: string;
  period: Exclude<TaxPeriodFilter, 'all'>;
  txCount: number;
  grossRevenue: number;
  createdAt: string;
}

export type InvoiceType = 'tax_invoice' | 'fee_invoice' | 'settlement_note' | 'commission_bill';

export type InvoiceStatus = 'paid' | 'pending' | 'issued';

export interface InvoiceLineItem {
  id: string;
  description: string;
  sacHsnCode: string;
  quantity: number;
  unitPrice: number;
}

export interface AdminInvoice {
  id: string;
  invoiceNumber: string;
  type: InvoiceType;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  recipientName: string;
  recipientEmail: string;
  taxIdOrGstin: string;
  jurisdiction: string;
  taxMode: TaxJurisdictionMode;
  taxRatePct: number;
  tdsRatePct: number;
  currency: 'USD' | 'INR' | 'USDT';
  lineItems: InvoiceLineItem[];
  subtotal: number;
  taxAmount: number;
  tdsAmount: number;
  totalPayable: number;
  notes: string;
  createdAt: string;
}

export interface AdminOrderRow {
  id: string;
  userId: string;
  userEmail: string | null;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  amount: number;
  filled: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
}

export interface AdminFuturesPositionRow {
  id: string;
  userId: string;
  userEmail: string | null;
  symbol: string;
  side: PositionSide;
  marginMode: MarginMode;
  leverage: number;
  margin: number;
  size: number;
  entryPrice: number;
  status: string;
  openedAt: string;
}

