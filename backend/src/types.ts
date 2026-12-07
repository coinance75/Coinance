export type UserRole = 'user' | 'admin';

export type KycStatus = 'unverified' | 'pending' | 'verified';

export interface JwtPayload {
  sub: string;
  email: string | null;
  role: UserRole;
  kycTier: number;
  sessionId: string;
  type: 'access' | 'refresh';
  jti: string;
  iat: number;
  exp: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  refreshExpiresInSec: number;
  tokenType: 'Bearer';
  sessionId: string;
}

export interface UserRecord {
  id: string;
  email: string | null;
  phone: string | null;
  passwordHash: string;
  role: UserRole;
  kycTier: number;
  kycStatus: KycStatus;
  frozen: boolean;
  twoFactorEnabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenId: string;
  refreshTokenHash: string;
  familyId: string;
  deviceName?: string;
  ip?: string;
  userAgent?: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  revokedAt: number | null;
  replacedBySessionId?: string | null;
}

export type OtpChannel = 'email' | 'phone';

export interface OtpRateLimitState {
  allowed: boolean;
  remainingCooldownSeconds: number;
  attemptsUsed: number;
  remainingAttempts: number;
  windowResetSeconds: number;
  reason?: string;
}

export type OrderSide = 'buy' | 'sell';

export type OrderType = 'market' | 'limit' | 'stop-limit' | 'oco';

export type TimeInForce = 'GTC' | 'IOC' | 'FOK';

export type OrderStatus =
  | 'open'
  | 'partial'
  | 'filled'
  | 'canceled'
  | 'rejected'
  | 'triggered';

export type MarginMode = 'cross' | 'isolated';

export type MarketKind = 'spot' | 'futures';

export type AssetClass = 'crypto' | 'forex' | 'commodity' | 'futures';

export interface InstrumentSpec {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  category: string;
  assetClass: AssetClass;
  tickSize: number;
  lotSize: number;
  minNotional: number;
  maxLeverage: number;
  makerFee: number;
  takerFee: number;
  maintenanceMarginRate: number;
  referencePrice: number;
  fundingRate?: number;
}

export interface OrderInput {
  idempotencyKey?: string;
  userId: string;
  symbol: string;
  marketType: MarketKind;
  side: OrderSide;
  type: OrderType;
  qty: number;
  price?: number;
  stopPrice?: number;
  ocoStopPrice?: number;
  timeInForce?: TimeInForce;
  postOnly?: boolean;
  reduceOnly?: boolean;
  marginMode?: MarginMode;
  leverage?: number;
  tp?: number;
  sl?: number;
}

export interface OrderRecord {
  id: string;
  idempotencyKey?: string;
  ocoGroupId?: string;
  userId: string;
  symbol: string;
  marketType: MarketKind;
  side: OrderSide;
  type: OrderType;
  qty: number;
  remainingQty: number;
  filledQty: number;
  price: number;
  avgFillPrice: number;
  stopPrice?: number;
  ocoStopPrice?: number;
  timeInForce: TimeInForce;
  postOnly: boolean;
  reduceOnly: boolean;
  marginMode: MarginMode;
  leverage: number;
  lockedMargin: number;
  lockedAsset: string;
  lockedAmount: number;
  feePaid: number;
  status: OrderStatus;
  rejectReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TradeFill {
  id: string;
  symbol: string;
  marketType: MarketKind;
  makerOrderId: string;
  takerOrderId: string;
  makerUserId: string;
  takerUserId: string;
  side: OrderSide;
  price: number;
  qty: number;
  notional: number;
  makerFee: number;
  takerFee: number;
  realizedPnlMaker: number;
  realizedPnlTaker: number;
  timestamp: number;
}

export interface FuturesPositionState {
  id: string;
  userId: string;
  symbol: string;
  side: 'long' | 'short';
  marginMode: MarginMode;
  leverage: number;
  qty: number;
  entryPrice: number;
  markPrice: number;
  isolatedMargin: number;
  maintenanceMarginRate: number;
  maintenanceMargin: number;
  equity: number;
  unrealizedPnl: number;
  marginRatio: number;
  liquidationPrice: number;
  effectiveLeverage: number;
  adlScore: number;
  tp: number;
  sl: number;
  openedAt: number;
  updatedAt: number;
}

export interface RiskCheckResult {
  ok: boolean;
  code?: string;
  reason?: string;
  requiredMargin?: number;
  estimatedFee?: number;
  freeMargin?: number;
  marginMode?: MarginMode;
  leverage?: number;
}

export interface AdlCandidate {
  positionId: string;
  userId: string;
  symbol: string;
  side: 'long' | 'short';
  qty: number;
  entryPrice: number;
  markPrice: number;
  pnlPct: number;
  effectiveLeverage: number;
  adlScore: number;
  rank: number;
}

export interface AdlMatch {
  counterpartyUserId: string;
  counterpartyPositionId: string;
  qty: number;
  price: number;
  realizedPnl: number;
}

export interface LiquidationEvent {
  id: string;
  positionId: string;
  userId: string;
  symbol: string;
  side: 'long' | 'short';
  marginMode: MarginMode;
  qty: number;
  entryPrice: number;
  markPrice: number;
  bankruptcyPrice: number;
  maintenanceMargin: number;
  marginBalance: number;
  insuranceFundDelta: number;
  adlTriggered: boolean;
  adlMatches: AdlMatch[];
  timestamp: number;
}

export interface MarketTick {
  symbol: string;
  price: number;
  prevPrice: number;
  bid: number;
  ask: number;
  change24h: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  source: 'binance' | 'okx' | 'forex' | 'metals' | 'synthetic';
  timestamp: number;
}

export interface DepthDelta {
  symbol: string;
  eventTime: number;
  U: number;
  u: number;
  bids: Array<[string, string]>;
  asks: Array<[string, string]>;
  source: 'binance' | 'okx' | 'synthetic';
}

export interface KlineTick {
  symbol: string;
  interval: string;
  openTime: number;
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closed: boolean;
}

export type PubSubHandler = (channel: string, message: string) => void;

export interface PubSubAdapter {
  mode: 'redis' | 'memory';
  isConnected(): boolean;
  publish(channel: string, payload: unknown): Promise<number>;
  subscribe(channel: string, handler: PubSubHandler): Promise<() => Promise<void>>;
  unsubscribe(channel: string, handler?: PubSubHandler): Promise<void>;
  close(): Promise<void>;
}

export type P2pOrderState =
  | 'awaiting_payment'
  | 'paid_escrow_locked'
  | 'released'
  | 'disputed'
  | 'canceled'
  | 'expired';

export type P2pPaymentMethod = 'UPI' | 'IMPS' | 'Bank Transfer';

export type P2pFiat = 'INR' | 'USD';

export type P2pAsset = 'USDT' | 'BTC' | 'ETH';

export interface P2pOfferRecord {
  id: string;
  sellerUserId: string;
  merchantName: string;
  side: 'buy' | 'sell';
  asset: P2pAsset;
  fiat: P2pFiat;
  unitPrice: number;
  availableAmount: number;
  lockedAmount: number;
  minFiat: number;
  maxFiat: number;
  paymentMethods: P2pPaymentMethod[];
  handle: string;
  terms: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface P2pPaymentProof {
  utr: string;
  method: P2pPaymentMethod;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  attachmentUrl?: string;
  submittedBy: string;
  submittedAt: number;
}

export interface P2pChatMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderRole: 'buyer' | 'seller' | 'system' | 'arbiter';
  text: string;
  createdAt: number;
}

export interface P2pOrderRecord {
  id: string;
  offerId: string;
  buyerUserId: string;
  sellerUserId: string;
  asset: P2pAsset;
  fiat: P2pFiat;
  unitPrice: number;
  fiatAmount: number;
  cryptoAmount: number;
  escrowFeeCrypto: number;
  netBuyerCrypto: number;
  paymentMethod: P2pPaymentMethod;
  state: P2pOrderState;
  escrowLocked: boolean;
  paymentProof: P2pPaymentProof | null;
  disputeId: string | null;
  chat: P2pChatMessage[];
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
  releasedAt: number | null;
  canceledAt: number | null;
}

export type DisputeResolution = 'release_to_buyer' | 'refund_seller';

export interface DisputeRecord {
  id: string;
  orderId: string;
  openedBy: string;
  reason: string;
  notes: string;
  status: 'open' | 'resolved';
  resolution: DisputeResolution | null;
  resolvedBy: string | null;
  resolvedAt: number | null;
  createdAt: number;
}
