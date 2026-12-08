import crypto from 'node:crypto';
import type {
  AdlCandidate,
  AdlMatch,
  FuturesPositionState,
  InstrumentSpec,
  LiquidationEvent,
  MarginMode,
  OrderInput,
  OrderRecord,
  OrderSide,
  RiskCheckResult,
  TimeInForce,
  TradeFill,
} from '../types.ts';

export const DEFAULT_MAINTENANCE_MARGIN_RATE = 0.005; // 0.5%
export const CIRCUIT_BREAKER_BAND_PCT = 0.12; // +/-12%

export interface AccountState {
  userId: string;
  kycTier: number;
  balances: Map<string, number>;
  locked: Map<string, number>;
}

export interface PlaceOrderResult {
  accepted: boolean;
  order: OrderRecord;
  fills: TradeFill[];
  riskCheck: RiskCheckResult;
  linkedOrder?: OrderRecord;
  error?: string;
}

export interface CancelOrderResult {
  ok: boolean;
  order?: OrderRecord;
  error?: string;
}

export interface EngineSnapshot {
  insuranceFundBalance: number;
  feeRevenueUsdt: number;
  openOrdersCount: number;
  positionsCount: number;
  tradesCount: number;
  liquidationsCount: number;
}

interface BookEntry {
  order: OrderRecord;
  seq: number;
}

interface SymbolBook {
  bids: BookEntry[];
  asks: BookEntry[];
}

const DEFAULT_INSTRUMENTS: InstrumentSpec[] = [
  {
    symbol: 'BTCUSDT',
    base: 'BTC',
    quote: 'USDT',
    name: 'Bitcoin',
    category: 'Crypto Major',
    assetClass: 'crypto',
    tickSize: 0.01,
    lotSize: 0.0001,
    minNotional: 10,
    maxLeverage: 125,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 96420.34,
    fundingRate: 0.0001,
  },
  {
    symbol: 'ETHUSDT',
    base: 'ETH',
    quote: 'USDT',
    name: 'Ethereum',
    category: 'Crypto Major',
    assetClass: 'crypto',
    tickSize: 0.01,
    lotSize: 0.001,
    minNotional: 10,
    maxLeverage: 125,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 3380.18,
    fundingRate: 0.0001,
  },
  {
    symbol: 'SOLUSDT',
    base: 'SOL',
    quote: 'USDT',
    name: 'Solana',
    category: 'Crypto Major',
    assetClass: 'crypto',
    tickSize: 0.01,
    lotSize: 0.01,
    minNotional: 10,
    maxLeverage: 100,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 214.62,
    fundingRate: 0.00012,
  },
  {
    symbol: 'BNBUSDT',
    base: 'BNB',
    quote: 'USDT',
    name: 'BNB',
    category: 'Crypto Major',
    assetClass: 'crypto',
    tickSize: 0.01,
    lotSize: 0.01,
    minNotional: 10,
    maxLeverage: 100,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 692.41,
    fundingRate: 0.00008,
  },
  {
    symbol: 'XRPUSDT',
    base: 'XRP',
    quote: 'USDT',
    name: 'XRP',
    category: 'Crypto Major',
    assetClass: 'crypto',
    tickSize: 0.0001,
    lotSize: 1,
    minNotional: 10,
    maxLeverage: 100,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 1.342,
    fundingRate: 0.0001,
  },
  {
    symbol: 'DOGEUSDT',
    base: 'DOGE',
    quote: 'USDT',
    name: 'Dogecoin',
    category: 'Crypto Minor',
    assetClass: 'crypto',
    tickSize: 0.0001,
    lotSize: 10,
    minNotional: 10,
    maxLeverage: 75,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 0.3821,
    fundingRate: 0.00011,
  },
  {
    symbol: 'XAUUSD',
    base: 'XAU',
    quote: 'USD',
    name: 'Gold / US Dollar',
    category: 'Metals & Commodities',
    assetClass: 'commodity',
    tickSize: 0.01,
    lotSize: 0.01,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0003,
    takerFee: 0.0005,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 2654.8,
    fundingRate: 0.00008,
  },
  {
    symbol: 'XAU-USDT-SWAP',
    base: 'XAU',
    quote: 'USDT',
    name: 'Gold Perpetual',
    category: 'Futures',
    assetClass: 'futures',
    tickSize: 0.01,
    lotSize: 0.01,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0003,
    takerFee: 0.0005,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 2656.2,
    fundingRate: 0.0001,
  },
  {
    symbol: 'EURUSD',
    base: 'EUR',
    quote: 'USD',
    name: 'Euro / US Dollar',
    category: 'Forex',
    assetClass: 'forex',
    tickSize: 0.0001,
    lotSize: 1000,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0001,
    takerFee: 0.0002,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 1.0842,
    fundingRate: 0.00004,
  },
  {
    symbol: 'USDINR',
    base: 'USD',
    quote: 'INR',
    name: 'US Dollar / Indian Rupee',
    category: 'Forex',
    assetClass: 'forex',
    tickSize: 0.01,
    lotSize: 100,
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0001,
    takerFee: 0.0002,
    maintenanceMarginRate: DEFAULT_MAINTENANCE_MARGIN_RATE,
    referencePrice: 84.42,
    fundingRate: 0.00005,
  },
];

function roundFloat(value: number, decimals = 10): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function isStepAligned(value: number, step: number): boolean {
  if (!Number.isFinite(value) || value <= 0 || step <= 0) return false;
  const ratio = value / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

function sortBids(entries: BookEntry[]): void {
  entries.sort((a, b) => {
    if (b.order.price !== a.order.price) return b.order.price - a.order.price;
    return a.seq - b.seq;
  });
}

function sortAsks(entries: BookEntry[]): void {
  entries.sort((a, b) => {
    if (a.order.price !== b.order.price) return a.order.price - b.order.price;
    return a.seq - b.seq;
  });
}

export interface ExchangeEngineOptions {
  initialInsuranceFund?: number;
  circuitBreakerBandPct?: number;
  instruments?: InstrumentSpec[];
}

export class ExchangeEngine {
  private readonly instruments = new Map<string, InstrumentSpec>();
  private readonly markPrices = new Map<string, number>();
  private readonly books = new Map<string, SymbolBook>();
  private readonly accounts = new Map<string, AccountState>();
  private readonly orders = new Map<string, OrderRecord>();
  private readonly stopOrders = new Map<string, OrderRecord>();
  private readonly ocoSiblings = new Map<string, string>();
  private readonly positions = new Map<string, FuturesPositionState>();
  private readonly idempotencyCache = new Map<string, PlaceOrderResult>();
  private readonly trades: TradeFill[] = [];
  private readonly liquidations: LiquidationEvent[] = [];
  private readonly haltedSymbols = new Set<string>();

  private insuranceFundBalance: number;
  private feeRevenueUsdt = 0;
  private seqCounter = 0;
  private readonly circuitBreakerBandPct: number;

  constructor(options: ExchangeEngineOptions = {}) {
    this.insuranceFundBalance = options.initialInsuranceFund ?? 100_000;
    this.circuitBreakerBandPct =
      options.circuitBreakerBandPct ?? CIRCUIT_BREAKER_BAND_PCT;
    for (const spec of options.instruments ?? DEFAULT_INSTRUMENTS) {
      this.registerInstrument(spec);
    }
  }

  registerInstrument(spec: InstrumentSpec): void {
    const normalized = spec.symbol.toUpperCase();
    const stored: InstrumentSpec = { ...spec, symbol: normalized };
    this.instruments.set(normalized, stored);
    if (!this.markPrices.has(normalized)) {
      this.markPrices.set(normalized, spec.referencePrice);
    }
    if (!this.books.has(normalized)) {
      this.books.set(normalized, { bids: [], asks: [] });
    }
  }

  getInstrument(symbol: string): InstrumentSpec | undefined {
    return this.instruments.get(symbol.toUpperCase());
  }

  getMarkPrice(symbol: string): number {
    const key = symbol.toUpperCase();
    return this.markPrices.get(key) ?? this.instruments.get(key)?.referencePrice ?? 0;
  }

  haltSymbol(symbol: string): void {
    this.haltedSymbols.add(symbol.toUpperCase());
  }

  resumeSymbol(symbol: string): void {
    this.haltedSymbols.delete(symbol.toUpperCase());
  }

  private getOrCreateAccount(userId: string): AccountState {
    let acc = this.accounts.get(userId);
    if (!acc) {
      acc = {
        userId,
        kycTier: 2,
        balances: new Map<string, number>(),
        locked: new Map<string, number>(),
      };
      this.accounts.set(userId, acc);
    }
    return acc;
  }

  setKycTier(userId: string, kycTier: number): void {
    const acc = this.getOrCreateAccount(userId);
    acc.kycTier = kycTier;
  }

  creditBalance(userId: string, asset: string, amount: number): number {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('Credit amount must be non-negative');
    }
    const acc = this.getOrCreateAccount(userId);
    const key = asset.toUpperCase();
    const next = roundFloat((acc.balances.get(key) ?? 0) + amount);
    acc.balances.set(key, next);
    return next;
  }

  getBalance(userId: string, asset: string): { free: number; locked: number; total: number } {
    const acc = this.getOrCreateAccount(userId);
    const key = asset.toUpperCase();
    const free = roundFloat(acc.balances.get(key) ?? 0);
    const locked = roundFloat(acc.locked.get(key) ?? 0);
    return { free, locked, total: roundFloat(free + locked) };
  }

  getInsuranceFundBalance(): number {
    return roundFloat(this.insuranceFundBalance);
  }

  setInsuranceFundBalance(amount: number): void {
    this.insuranceFundBalance = Math.max(0, roundFloat(amount));
  }

  getSnapshot(): EngineSnapshot {
    let openOrdersCount = 0;
    for (const order of this.orders.values()) {
      if (order.status === 'open' || order.status === 'partial') {
        openOrdersCount += 1;
      }
    }
    return {
      insuranceFundBalance: roundFloat(this.insuranceFundBalance),
      feeRevenueUsdt: roundFloat(this.feeRevenueUsdt),
      openOrdersCount,
      positionsCount: this.positions.size,
      tradesCount: this.trades.length,
      liquidationsCount: this.liquidations.length,
    };
  }

  getOrder(orderId: string): OrderRecord | undefined {
    return this.orders.get(orderId);
  }

  listUserOrders(userId: string): OrderRecord[] {
    const out: OrderRecord[] = [];
    for (const order of this.orders.values()) {
      if (order.userId === userId) out.push(order);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  listUserPositions(userId: string): FuturesPositionState[] {
    const out: FuturesPositionState[] = [];
    for (const pos of this.positions.values()) {
      if (pos.userId === userId) {
        this.refreshPositionMetrics(pos);
        out.push({ ...pos });
      }
    }
    return out;
  }

  getPosition(
    userId: string,
    symbol: string,
    side?: 'long' | 'short',
  ): FuturesPositionState | undefined {
    const sym = symbol.toUpperCase();
    for (const pos of this.positions.values()) {
      if (pos.userId === userId && pos.symbol === sym && (!side || pos.side === side)) {
        this.refreshPositionMetrics(pos);
        return { ...pos };
      }
    }
    return undefined;
  }

  getOrderBook(
    symbol: string,
    depth = 20,
  ): { bids: Array<{ price: number; qty: number }>; asks: Array<{ price: number; qty: number }> } {
    const book = this.books.get(symbol.toUpperCase());
    if (!book) return { bids: [], asks: [] };

    const bidMap = new Map<number, number>();
    for (const entry of book.bids) {
      if (entry.order.remainingQty > 0) {
        bidMap.set(
          entry.order.price,
          roundFloat((bidMap.get(entry.order.price) ?? 0) + entry.order.remainingQty),
        );
      }
    }

    const askMap = new Map<number, number>();
    for (const entry of book.asks) {
      if (entry.order.remainingQty > 0) {
        askMap.set(
          entry.order.price,
          roundFloat((askMap.get(entry.order.price) ?? 0) + entry.order.remainingQty),
        );
      }
    }

    const bids = Array.from(bidMap.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, depth)
      .map(([price, qty]) => ({ price, qty }));
    const asks = Array.from(askMap.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, depth)
      .map(([price, qty]) => ({ price, qty }));
    return { bids, asks };
  }

  private getEffectiveBookPrice(input: OrderInput, spec: InstrumentSpec): number {
    if (input.type === 'market') {
      const book = this.books.get(spec.symbol);
      if (book) {
        if (input.side === 'buy' && book.asks.length > 0) {
          return book.asks[0].order.price;
        }
        if (input.side === 'sell' && book.bids.length > 0) {
          return book.bids[0].order.price;
        }
      }
      return this.getMarkPrice(spec.symbol);
    }
    return input.price ?? 0;
  }

  private getUserCrossUsedAndUnrealized(userId: string): {
    crossLockedMargin: number;
    crossUnrealizedPnl: number;
    crossMaintenanceMargin: number;
  } {
    let crossLockedMargin = 0;
    let crossUnrealizedPnl = 0;
    let crossMaintenanceMargin = 0;
    for (const pos of this.positions.values()) {
      if (pos.userId === userId && pos.marginMode === 'cross') {
        this.refreshPositionMetrics(pos);
        crossLockedMargin += pos.isolatedMargin;
        crossUnrealizedPnl += pos.unrealizedPnl;
        crossMaintenanceMargin += pos.maintenanceMargin;
      }
    }
    return { crossLockedMargin, crossUnrealizedPnl, crossMaintenanceMargin };
  }

  private getFreeMarginUsdt(userId: string): number {
    const acc = this.getOrCreateAccount(userId);
    const freeWallet = acc.balances.get('USDT') ?? 0;
    const { crossUnrealizedPnl } = this.getUserCrossUsedAndUnrealized(userId);
    return Math.max(0, roundFloat(freeWallet + Math.min(0, crossUnrealizedPnl)));
  }

  validateOrder(input: OrderInput): RiskCheckResult {
    const symbol = input.symbol.toUpperCase();
    const spec = this.instruments.get(symbol);
    if (!spec) {
      return { ok: false, code: 'UNKNOWN_SYMBOL', reason: `Unknown instrument ${symbol}` };
    }
    if (this.haltedSymbols.has(symbol)) {
      return {
        ok: false,
        code: 'CIRCUIT_BREAKER_HALTED',
        reason: `Trading halted by circuit breaker on ${symbol}`,
      };
    }

    const acc = this.getOrCreateAccount(input.userId);
    if (acc.kycTier < 1) {
      return {
        ok: false,
        code: 'KYC_TIER_REQUIRED',
        reason: 'KYC Tier 1 or higher required to trade',
      };
    }
    if (input.marketType === 'futures' && acc.kycTier < 2) {
      return {
        ok: false,
        code: 'KYC_TIER_2_REQUIRED',
        reason: 'KYC Tier 2 verification required for perpetual futures trading',
      };
    }

    if (!Number.isFinite(input.qty) || input.qty <= 0) {
      return { ok: false, code: 'INVALID_QTY', reason: 'Order quantity must be positive' };
    }
    if (!isStepAligned(input.qty, spec.lotSize)) {
      return {
        ok: false,
        code: 'LOT_SIZE_VIOLATION',
        reason: `Quantity ${input.qty} must align with lotSize ${spec.lotSize}`,
      };
    }

    const effectivePrice = this.getEffectiveBookPrice(input, spec);
    if (input.type !== 'market') {
      if (!Number.isFinite(input.price) || (input.price ?? 0) <= 0) {
        return { ok: false, code: 'INVALID_PRICE', reason: 'Limit price must be positive' };
      }
      if (!isStepAligned(input.price ?? 0, spec.tickSize)) {
        return {
          ok: false,
          code: 'TICK_SIZE_VIOLATION',
          reason: `Price ${input.price} must align with tickSize ${spec.tickSize}`,
        };
      }

      const refPrice = this.getMarkPrice(symbol);
      if (refPrice > 0) {
        const dev = Math.abs((input.price ?? 0) - refPrice) / refPrice;
        if (dev > this.circuitBreakerBandPct + 1e-9) {
          return {
            ok: false,
            code: 'CIRCUIT_BREAKER_BAND',
            reason: `Order price deviates ${(dev * 100).toFixed(2)}% from mark price ${refPrice} (limit +/-${(this.circuitBreakerBandPct * 100).toFixed(0)}%)`,
          };
        }
      }
    }

    if (input.type === 'stop-limit' || input.type === 'oco') {
      const triggerPx = input.type === 'stop-limit' ? input.stopPrice : input.ocoStopPrice;
      if (!Number.isFinite(triggerPx) || (triggerPx ?? 0) <= 0) {
        return {
          ok: false,
          code: 'INVALID_STOP_PRICE',
          reason: 'Trigger/stop price must be positive for stop-limit/OCO order',
        };
      }
      if (!isStepAligned(triggerPx ?? 0, spec.tickSize)) {
        return {
          ok: false,
          code: 'TICK_SIZE_VIOLATION',
          reason: `Stop price ${triggerPx} must align with tickSize ${spec.tickSize}`,
        };
      }
    }

    const notional = roundFloat(input.qty * effectivePrice);
    if (notional + 1e-9 < spec.minNotional) {
      return {
        ok: false,
        code: 'MIN_NOTIONAL',
        reason: `Order notional ${notional} below minimum ${spec.minNotional}`,
      };
    }

    if (input.marketType === 'spot') {
      const estimatedFee = roundFloat(notional * spec.takerFee);
      if (input.side === 'buy') {
        const freeQuote = acc.balances.get(spec.quote) ?? 0;
        const required = roundFloat(notional + estimatedFee);
        if (freeQuote + 1e-9 < required) {
          return {
            ok: false,
            code: 'INSUFFICIENT_BALANCE',
            reason: `Insufficient ${spec.quote} balance: need ${required}, have ${freeQuote}`,
            requiredMargin: notional,
            estimatedFee,
            freeMargin: freeQuote,
          };
        }
        return {
          ok: true,
          requiredMargin: notional,
          estimatedFee,
          freeMargin: freeQuote,
        };
      } else {
        const freeBase = acc.balances.get(spec.base) ?? 0;
        if (freeBase + 1e-9 < input.qty) {
          return {
            ok: false,
            code: 'INSUFFICIENT_BALANCE',
            reason: `Insufficient ${spec.base} balance: need ${input.qty}, have ${freeBase}`,
            requiredMargin: input.qty,
            estimatedFee,
            freeMargin: freeBase,
          };
        }
        return {
          ok: true,
          requiredMargin: input.qty,
          estimatedFee,
          freeMargin: freeBase,
        };
      }
    }

    // Futures pre-trade checks
    const leverage = input.leverage ?? 10;
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > spec.maxLeverage) {
      return {
        ok: false,
        code: 'LEVERAGE_CAP_EXCEEDED',
        reason: `Leverage ${leverage}x outside allowed range [1, ${spec.maxLeverage}] for ${symbol}`,
        leverage,
      };
    }

    const marginMode: MarginMode = input.marginMode ?? 'cross';
    const desiredPosSide = input.side === 'buy' ? 'long' : 'short';
    const oppositePosSide = desiredPosSide === 'long' ? 'short' : 'long';
    const existingOpposite = this.findPositionInternal(input.userId, symbol, oppositePosSide);

    if (input.reduceOnly) {
      if (!existingOpposite || existingOpposite.qty <= 0) {
        return {
          ok: false,
          code: 'REDUCE_ONLY_NO_POSITION',
          reason: `No opposing ${oppositePosSide} position to reduce on ${symbol}`,
          marginMode,
          leverage,
        };
      }
      if (input.qty - 1e-9 > existingOpposite.qty) {
        return {
          ok: false,
          code: 'REDUCE_ONLY_EXCEEDS_POSITION',
          reason: `Reduce-only qty ${input.qty} exceeds position qty ${existingOpposite.qty}`,
          marginMode,
          leverage,
        };
      }
      return {
        ok: true,
        requiredMargin: 0,
        estimatedFee: roundFloat(notional * spec.takerFee),
        freeMargin: this.getFreeMarginUsdt(input.userId),
        marginMode,
        leverage,
      };
    }

    // Margin required covers net new/increasing exposure beyond closing any opposite position
    const closeableQty = existingOpposite ? Math.min(existingOpposite.qty, input.qty) : 0;
    const netOpenQty = Math.max(0, roundFloat(input.qty - closeableQty));
    const netOpenNotional = roundFloat(netOpenQty * effectivePrice);
    const requiredMargin = roundFloat(netOpenNotional / leverage);
    const estimatedFee = roundFloat(notional * spec.takerFee);
    const freeMargin = this.getFreeMarginUsdt(input.userId);

    if (freeMargin + 1e-9 < requiredMargin + estimatedFee) {
      return {
        ok: false,
        code: 'INSUFFICIENT_MARGIN',
        reason: `Free margin ${freeMargin} < initialMargin (${requiredMargin}) + fee (${estimatedFee})`,
        requiredMargin,
        estimatedFee,
        freeMargin,
        marginMode,
        leverage,
      };
    }

    return {
      ok: true,
      requiredMargin,
      estimatedFee,
      freeMargin,
      marginMode,
      leverage,
    };
  }

  placeOrder(input: OrderInput): PlaceOrderResult {
    const idemKey =
      input.idempotencyKey && input.idempotencyKey.trim().length > 0
        ? `${input.userId}:${input.idempotencyKey.trim()}`
        : null;
    if (idemKey) {
      const cached = this.idempotencyCache.get(idemKey);
      if (cached) {
        return cached;
      }
    }

    const symbol = input.symbol.toUpperCase();
    const spec = this.instruments.get(symbol);
    const now = Date.now();
    const riskCheck = this.validateOrder(input);
    const tif: TimeInForce =
      input.timeInForce ?? (input.type === 'market' ? 'IOC' : 'GTC');
    const marginMode: MarginMode = input.marginMode ?? 'cross';
    const leverage = input.leverage ?? 10;

    if (!riskCheck.ok || !spec) {
      const rejectedOrder: OrderRecord = {
        id: `ord_${crypto.randomUUID()}`,
        idempotencyKey: input.idempotencyKey,
        userId: input.userId,
        symbol,
        marketType: input.marketType,
        side: input.side,
        type: input.type,
        qty: input.qty,
        remainingQty: 0,
        filledQty: 0,
        price: input.price ?? this.getMarkPrice(symbol),
        avgFillPrice: 0,
        stopPrice: input.stopPrice,
        ocoStopPrice: input.ocoStopPrice,
        timeInForce: tif,
        postOnly: Boolean(input.postOnly),
        reduceOnly: Boolean(input.reduceOnly),
        marginMode,
        leverage,
        lockedMargin: 0,
        lockedAsset: spec?.quote ?? 'USDT',
        lockedAmount: 0,
        feePaid: 0,
        status: 'rejected',
        rejectReason: riskCheck.reason ?? riskCheck.code,
        createdAt: now,
        updatedAt: now,
      };
      this.orders.set(rejectedOrder.id, rejectedOrder);
      const rejectedResult: PlaceOrderResult = {
        accepted: false,
        order: rejectedOrder,
        fills: [],
        riskCheck,
        error: riskCheck.reason ?? riskCheck.code,
      };
      if (idemKey) this.idempotencyCache.set(idemKey, rejectedResult);
      return rejectedResult;
    }

    // Check postOnly & FOK pre-conditions before locking funds
    const book = this.books.get(symbol) as SymbolBook;
    if (input.type === 'limit' && input.postOnly) {
      const crosses = this.wouldCrossBook(book, input.side, input.price ?? 0);
      if (crosses) {
        const rejected: OrderRecord = {
          id: `ord_${crypto.randomUUID()}`,
          idempotencyKey: input.idempotencyKey,
          userId: input.userId,
          symbol,
          marketType: input.marketType,
          side: input.side,
          type: input.type,
          qty: input.qty,
          remainingQty: 0,
          filledQty: 0,
          price: input.price ?? 0,
          avgFillPrice: 0,
          timeInForce: tif,
          postOnly: true,
          reduceOnly: Boolean(input.reduceOnly),
          marginMode,
          leverage,
          lockedMargin: 0,
          lockedAsset: spec.quote,
          lockedAmount: 0,
          feePaid: 0,
          status: 'rejected',
          rejectReason: 'POST_ONLY_WOULD_TAKE',
          createdAt: now,
          updatedAt: now,
        };
        this.orders.set(rejected.id, rejected);
        const res: PlaceOrderResult = {
          accepted: false,
          order: rejected,
          fills: [],
          riskCheck: {
            ok: false,
            code: 'POST_ONLY_WOULD_TAKE',
            reason: 'Post-only order would immediately match resting liquidity',
          },
          error: 'POST_ONLY_WOULD_TAKE',
        };
        if (idemKey) this.idempotencyCache.set(idemKey, res);
        return res;
      }
    }

    if (input.type === 'limit' && tif === 'FOK') {
      const fillable = this.computeAvailableFillQty(book, input.side, input.price ?? 0);
      if (fillable + 1e-9 < input.qty) {
        const canceled: OrderRecord = {
          id: `ord_${crypto.randomUUID()}`,
          idempotencyKey: input.idempotencyKey,
          userId: input.userId,
          symbol,
          marketType: input.marketType,
          side: input.side,
          type: input.type,
          qty: input.qty,
          remainingQty: 0,
          filledQty: 0,
          price: input.price ?? 0,
          avgFillPrice: 0,
          timeInForce: 'FOK',
          postOnly: Boolean(input.postOnly),
          reduceOnly: Boolean(input.reduceOnly),
          marginMode,
          leverage,
          lockedMargin: 0,
          lockedAsset: spec.quote,
          lockedAmount: 0,
          feePaid: 0,
          status: 'canceled',
          rejectReason: 'FOK_INSUFFICIENT_LIQUIDITY',
          createdAt: now,
          updatedAt: now,
        };
        this.orders.set(canceled.id, canceled);
        const res: PlaceOrderResult = {
          accepted: true,
          order: canceled,
          fills: [],
          riskCheck,
        };
        if (idemKey) this.idempotencyCache.set(idemKey, res);
        return res;
      }
    }

    // Lock funds for the order
    const effectivePrice = this.getEffectiveBookPrice(input, spec);
    const { lockedAsset, lockedAmount } = this.lockOrderCollateral(
      input,
      spec,
      riskCheck,
      effectivePrice,
    );

    const ocoGroupId = input.type === 'oco' ? `oco_${crypto.randomUUID()}` : undefined;
    const order: OrderRecord = {
      id: `ord_${crypto.randomUUID()}`,
      idempotencyKey: input.idempotencyKey,
      ocoGroupId,
      userId: input.userId,
      symbol,
      marketType: input.marketType,
      side: input.side,
      type: input.type === 'oco' ? 'limit' : input.type,
      qty: input.qty,
      remainingQty: input.qty,
      filledQty: 0,
      price: input.price ?? effectivePrice,
      avgFillPrice: 0,
      stopPrice: input.stopPrice,
      ocoStopPrice: input.ocoStopPrice,
      timeInForce: tif,
      postOnly: Boolean(input.postOnly),
      reduceOnly: Boolean(input.reduceOnly),
      marginMode,
      leverage,
      lockedMargin: riskCheck.requiredMargin ?? 0,
      lockedAsset,
      lockedAmount,
      feePaid: 0,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    this.orders.set(order.id, order);

    let linkedOrder: OrderRecord | undefined;
    if (input.type === 'oco') {
      linkedOrder = {
        ...order,
        id: `ord_${crypto.randomUUID()}`,
        idempotencyKey: undefined,
        type: 'stop-limit',
        stopPrice: input.ocoStopPrice,
        price: input.ocoStopPrice ?? order.price,
        lockedMargin: 0,
        lockedAmount: 0,
      };
      this.orders.set(linkedOrder.id, linkedOrder);
      this.stopOrders.set(linkedOrder.id, linkedOrder);
      this.ocoSiblings.set(order.id, linkedOrder.id);
      this.ocoSiblings.set(linkedOrder.id, order.id);
    }

    let fills: TradeFill[] = [];
    if (order.type === 'stop-limit') {
      this.stopOrders.set(order.id, order);
      const currentMark = this.getMarkPrice(symbol);
      if (this.shouldTriggerStop(order, currentMark)) {
        this.stopOrders.delete(order.id);
        order.type = 'limit';
        fills = this.matchOrder(order, spec);
      }
    } else {
      fills = this.matchOrder(order, spec);
    }

    const result: PlaceOrderResult = {
      accepted: true,
      order,
      fills,
      riskCheck,
      ...(linkedOrder ? { linkedOrder } : {}),
    };
    if (idemKey) {
      this.idempotencyCache.set(idemKey, result);
    }
    return result;
  }

  private lockOrderCollateral(
    input: OrderInput,
    spec: InstrumentSpec,
    riskCheck: RiskCheckResult,
    effectivePrice: number,
  ): { lockedAsset: string; lockedAmount: number } {
    const acc = this.getOrCreateAccount(input.userId);
    if (input.marketType === 'spot') {
      if (input.side === 'buy') {
        const maxNotional = roundFloat(input.qty * effectivePrice);
        const maxFee = roundFloat(maxNotional * spec.takerFee);
        const totalLock = roundFloat(maxNotional + maxFee);
        this.moveFreeToLocked(acc, spec.quote, totalLock);
        return { lockedAsset: spec.quote, lockedAmount: totalLock };
      }
      this.moveFreeToLocked(acc, spec.base, input.qty);
      return { lockedAsset: spec.base, lockedAmount: input.qty };
    }

    const totalLock = roundFloat(
      (riskCheck.requiredMargin ?? 0) + (riskCheck.estimatedFee ?? 0),
    );
    if (totalLock > 0) {
      this.moveFreeToLocked(acc, 'USDT', totalLock);
    }
    return { lockedAsset: 'USDT', lockedAmount: totalLock };
  }

  private moveFreeToLocked(acc: AccountState, asset: string, amount: number): void {
    const key = asset.toUpperCase();
    const free = acc.balances.get(key) ?? 0;
    const locked = acc.locked.get(key) ?? 0;
    const actual = Math.min(free, Math.max(0, amount));
    acc.balances.set(key, roundFloat(free - actual));
    acc.locked.set(key, roundFloat(locked + actual));
  }

  private releaseLockedToFree(acc: AccountState, asset: string, amount: number): void {
    if (amount <= 0) return;
    const key = asset.toUpperCase();
    const free = acc.balances.get(key) ?? 0;
    const locked = acc.locked.get(key) ?? 0;
    const actual = Math.min(locked, amount);
    acc.locked.set(key, roundFloat(locked - actual));
    acc.balances.set(key, roundFloat(free + actual));
  }

  private consumeLocked(acc: AccountState, asset: string, amount: number): void {
    if (amount <= 0) return;
    const key = asset.toUpperCase();
    const locked = acc.locked.get(key) ?? 0;
    acc.locked.set(key, roundFloat(Math.max(0, locked - amount)));
  }

  private wouldCrossBook(book: SymbolBook, side: OrderSide, price: number): boolean {
    if (side === 'buy') {
      return book.asks.length > 0 && price >= book.asks[0].order.price;
    }
    return book.bids.length > 0 && price <= book.bids[0].order.price;
  }

  private computeAvailableFillQty(
    book: SymbolBook,
    side: OrderSide,
    limitPrice: number,
  ): number {
    const entries = side === 'buy' ? book.asks : book.bids;
    let total = 0;
    for (const entry of entries) {
      if (side === 'buy' && entry.order.price > limitPrice) break;
      if (side === 'sell' && entry.order.price < limitPrice) break;
      total += entry.order.remainingQty;
    }
    return roundFloat(total);
  }

  private matchOrder(taker: OrderRecord, spec: InstrumentSpec): TradeFill[] {
    const book = this.books.get(spec.symbol) as SymbolBook;
    const opposite = taker.side === 'buy' ? book.asks : book.bids;
    const fills: TradeFill[] = [];
    const now = Date.now();

    while (taker.remainingQty > 1e-12 && opposite.length > 0) {
      const top = opposite[0];
      const maker = top.order;

      if (taker.type === 'limit') {
        if (taker.side === 'buy' && maker.price > taker.price) break;
        if (taker.side === 'sell' && maker.price < taker.price) break;
      }

      const matchQty = roundFloat(Math.min(taker.remainingQty, maker.remainingQty));
      const fillPrice = maker.price;
      const notional = roundFloat(matchQty * fillPrice);
      const makerFee = roundFloat(notional * spec.makerFee);
      const takerFee = roundFloat(notional * spec.takerFee);

      const { realizedPnlMaker, realizedPnlTaker } = this.settleFill(
        maker,
        taker,
        spec,
        matchQty,
        fillPrice,
        notional,
        makerFee,
        takerFee,
      );

      taker.filledQty = roundFloat(taker.filledQty + matchQty);
      taker.remainingQty = roundFloat(taker.qty - taker.filledQty);
      taker.avgFillPrice = roundFloat(
        (taker.avgFillPrice * (taker.filledQty - matchQty) + fillPrice * matchQty) /
          taker.filledQty,
      );
      taker.feePaid = roundFloat(taker.feePaid + takerFee);
      taker.updatedAt = now;
      taker.status = taker.remainingQty <= 1e-12 ? 'filled' : 'partial';

      maker.filledQty = roundFloat(maker.filledQty + matchQty);
      maker.remainingQty = roundFloat(maker.qty - maker.filledQty);
      maker.avgFillPrice = roundFloat(
        (maker.avgFillPrice * (maker.filledQty - matchQty) + fillPrice * matchQty) /
          maker.filledQty,
      );
      maker.feePaid = roundFloat(maker.feePaid + makerFee);
      maker.updatedAt = now;
      maker.status = maker.remainingQty <= 1e-12 ? 'filled' : 'partial';

      const fill: TradeFill = {
        id: `trd_${crypto.randomUUID()}`,
        symbol: spec.symbol,
        marketType: taker.marketType,
        makerOrderId: maker.id,
        takerOrderId: taker.id,
        makerUserId: maker.userId,
        takerUserId: taker.userId,
        side: taker.side,
        price: fillPrice,
        qty: matchQty,
        notional,
        makerFee,
        takerFee,
        realizedPnlMaker,
        realizedPnlTaker,
        timestamp: now,
      };
      fills.push(fill);
      this.trades.push(fill);
      this.feeRevenueUsdt = roundFloat(this.feeRevenueUsdt + makerFee + takerFee);

      if (maker.remainingQty <= 1e-12) {
        opposite.shift();
        this.releaseUnusedOrderLock(maker);
        this.cancelOcoSibling(maker.id);
      }
    }

    if (taker.remainingQty > 1e-12) {
      if (taker.type === 'market' || taker.timeInForce === 'IOC') {
        taker.status = 'canceled';
        taker.remainingQty = 0;
        this.releaseUnusedOrderLock(taker);
      } else {
        const entry: BookEntry = { order: taker, seq: ++this.seqCounter };
        if (taker.side === 'buy') {
          book.bids.push(entry);
          sortBids(book.bids);
        } else {
          book.asks.push(entry);
          sortAsks(book.asks);
        }
      }
    } else {
      this.releaseUnusedOrderLock(taker);
      this.cancelOcoSibling(taker.id);
    }

    return fills;
  }

  private settleFill(
    maker: OrderRecord,
    taker: OrderRecord,
    spec: InstrumentSpec,
    qty: number,
    price: number,
    notional: number,
    makerFee: number,
    takerFee: number,
  ): { realizedPnlMaker: number; realizedPnlTaker: number } {
    if (taker.marketType === 'spot') {
      this.settleSpotLeg(maker, spec, qty, notional, makerFee);
      this.settleSpotLeg(taker, spec, qty, notional, takerFee);
      return { realizedPnlMaker: 0, realizedPnlTaker: 0 };
    }

    const realizedPnlMaker = this.settleFuturesLeg(maker, spec, qty, price, makerFee);
    const realizedPnlTaker = this.settleFuturesLeg(taker, spec, qty, price, takerFee);
    return { realizedPnlMaker, realizedPnlTaker };
  }

  private settleSpotLeg(
    order: OrderRecord,
    spec: InstrumentSpec,
    qty: number,
    notional: number,
    fee: number,
  ): void {
    const acc = this.getOrCreateAccount(order.userId);
    if (order.side === 'buy') {
      const spend = roundFloat(notional + fee);
      this.consumeLocked(acc, spec.quote, spend);
      order.lockedAmount = roundFloat(Math.max(0, order.lockedAmount - spend));
      this.creditBalance(order.userId, spec.base, qty);
    } else {
      this.consumeLocked(acc, spec.base, qty);
      order.lockedAmount = roundFloat(Math.max(0, order.lockedAmount - qty));
      const proceed = roundFloat(Math.max(0, notional - fee));
      this.creditBalance(order.userId, spec.quote, proceed);
    }
  }

  private findPositionInternal(
    userId: string,
    symbol: string,
    side?: 'long' | 'short',
  ): FuturesPositionState | undefined {
    const sym = symbol.toUpperCase();
    for (const pos of this.positions.values()) {
      if (pos.userId === userId && pos.symbol === sym && (!side || pos.side === side)) {
        return pos;
      }
    }
    return undefined;
  }

  private settleFuturesLeg(
    order: OrderRecord,
    spec: InstrumentSpec,
    qty: number,
    price: number,
    fee: number,
  ): number {
    const acc = this.getOrCreateAccount(order.userId);
    const desiredSide: 'long' | 'short' = order.side === 'buy' ? 'long' : 'short';
    const oppositeSide: 'long' | 'short' = desiredSide === 'long' ? 'short' : 'long';

    // Release locked fee+margin slice as we apply exact margin & fee accounting
    const fillRatio = order.qty > 0 ? qty / order.qty : 1;
    const lockedSlice = roundFloat(Math.min(order.lockedAmount, order.lockedAmount * fillRatio));
    this.releaseLockedToFree(acc, 'USDT', lockedSlice);
    order.lockedAmount = roundFloat(Math.max(0, order.lockedAmount - lockedSlice));

    // Deduct trading fee from free USDT balance
    const freeUsdt = acc.balances.get('USDT') ?? 0;
    acc.balances.set('USDT', roundFloat(Math.max(0, freeUsdt - fee)));

    let realizedPnl = 0;
    let remainingQty = qty;
    const existingOpposite = this.findPositionInternal(order.userId, spec.symbol, oppositeSide);

    if (existingOpposite) {
      const closeQty = roundFloat(Math.min(existingOpposite.qty, remainingQty));
      const pnlPerUnit =
        existingOpposite.side === 'long'
          ? price - existingOpposite.entryPrice
          : existingOpposite.entryPrice - price;
      realizedPnl = roundFloat(pnlPerUnit * closeQty);

      const marginReleaseRatio = closeQty / existingOpposite.qty;
      const releasedMargin = roundFloat(existingOpposite.isolatedMargin * marginReleaseRatio);
      existingOpposite.isolatedMargin = roundFloat(
        Math.max(0, existingOpposite.isolatedMargin - releasedMargin),
      );
      existingOpposite.qty = roundFloat(existingOpposite.qty - closeQty);

      const postBalance = roundFloat(
        (acc.balances.get('USDT') ?? 0) + releasedMargin + realizedPnl,
      );
      acc.balances.set('USDT', Math.max(0, postBalance));

      if (existingOpposite.qty <= 1e-12) {
        this.positions.delete(existingOpposite.id);
      } else {
        this.refreshPositionMetrics(existingOpposite);
      }
      remainingQty = roundFloat(remainingQty - closeQty);
    }

    if (remainingQty > 1e-12 && !order.reduceOnly) {
      const addMargin = roundFloat((remainingQty * price) / order.leverage);
      const currentFree = acc.balances.get('USDT') ?? 0;
      const actualMargin = Math.min(currentFree, addMargin);
      acc.balances.set('USDT', roundFloat(currentFree - actualMargin));

      const samePos = this.findPositionInternal(order.userId, spec.symbol, desiredSide);
      if (samePos) {
        const totalQty = roundFloat(samePos.qty + remainingQty);
        samePos.entryPrice = roundFloat(
          (samePos.entryPrice * samePos.qty + price * remainingQty) / totalQty,
        );
        samePos.qty = totalQty;
        samePos.isolatedMargin = roundFloat(samePos.isolatedMargin + actualMargin);
        samePos.leverage = order.leverage;
        samePos.marginMode = order.marginMode;
        samePos.updatedAt = Date.now();
        this.refreshPositionMetrics(samePos);
      } else {
        const now = Date.now();
        const pos: FuturesPositionState = {
          id: `pos_${crypto.randomUUID()}`,
          userId: order.userId,
          symbol: spec.symbol,
          side: desiredSide,
          marginMode: order.marginMode,
          leverage: order.leverage,
          qty: remainingQty,
          entryPrice: price,
          markPrice: this.getMarkPrice(spec.symbol),
          isolatedMargin: actualMargin,
          maintenanceMarginRate: spec.maintenanceMarginRate,
          maintenanceMargin: 0,
          equity: actualMargin,
          unrealizedPnl: 0,
          marginRatio: 0,
          liquidationPrice: 0,
          effectiveLeverage: order.leverage,
          adlScore: 0,
          tp: 0,
          sl: 0,
          openedAt: now,
          updatedAt: now,
        };
        this.refreshPositionMetrics(pos);
        this.positions.set(pos.id, pos);
      }
    }

    return realizedPnl;
  }

  private releaseUnusedOrderLock(order: OrderRecord): void {
    if (order.lockedAmount <= 0) return;
    const acc = this.getOrCreateAccount(order.userId);
    this.releaseLockedToFree(acc, order.lockedAsset, order.lockedAmount);
    order.lockedAmount = 0;
  }

  private cancelOcoSibling(orderId: string): void {
    const siblingId = this.ocoSiblings.get(orderId);
    if (!siblingId) return;
    this.ocoSiblings.delete(orderId);
    this.ocoSiblings.delete(siblingId);
    const sibling = this.orders.get(siblingId);
    if (sibling && (sibling.status === 'open' || sibling.status === 'partial')) {
      this.cancelOrderInternal(sibling);
    }
  }

  cancelOrder(orderId: string, userId?: string): CancelOrderResult {
    const order = this.orders.get(orderId);
    if (!order) {
      return { ok: false, error: 'Order not found' };
    }
    if (userId && order.userId !== userId) {
      return { ok: false, error: 'Order belongs to another user' };
    }
    if (order.status !== 'open' && order.status !== 'partial') {
      return { ok: false, error: `Cannot cancel order in status ${order.status}` };
    }
    this.cancelOrderInternal(order);
    return { ok: true, order };
  }

  private cancelOrderInternal(order: OrderRecord): void {
    this.stopOrders.delete(order.id);
    const book = this.books.get(order.symbol);
    if (book) {
      book.bids = book.bids.filter((e) => e.order.id !== order.id);
      book.asks = book.asks.filter((e) => e.order.id !== order.id);
    }
    order.status = 'canceled';
    order.remainingQty = 0;
    order.updatedAt = Date.now();
    this.releaseUnusedOrderLock(order);
  }

  private shouldTriggerStop(order: OrderRecord, markPrice: number): boolean {
    if (order.stopPrice === undefined || order.stopPrice <= 0) return false;
    return order.side === 'buy'
      ? markPrice >= order.stopPrice
      : markPrice <= order.stopPrice;
  }

  private refreshPositionMetrics(pos: FuturesPositionState): void {
    const mark = this.getMarkPrice(pos.symbol);
    pos.markPrice = mark;
    const notional = pos.qty * mark;
    const pnl =
      pos.side === 'long'
        ? (mark - pos.entryPrice) * pos.qty
        : (pos.entryPrice - mark) * pos.qty;
    pos.unrealizedPnl = roundFloat(pnl);
    pos.maintenanceMargin = roundFloat(notional * pos.maintenanceMarginRate);

    let effectiveMarginPool = pos.isolatedMargin;
    if (pos.marginMode === 'cross') {
      const acc = this.getOrCreateAccount(pos.userId);
      const freeUsdt = acc.balances.get('USDT') ?? 0;
      effectiveMarginPool = pos.isolatedMargin + freeUsdt;
    }

    pos.equity = roundFloat(effectiveMarginPool + pos.unrealizedPnl);
    pos.marginRatio =
      pos.equity <= 0
        ? Number.POSITIVE_INFINITY
        : roundFloat(pos.maintenanceMargin / pos.equity, 6);

    if (pos.qty > 0) {
      if (pos.side === 'long') {
        const liq =
          (pos.entryPrice * pos.qty - effectiveMarginPool) /
          (pos.qty * (1 - pos.maintenanceMarginRate));
        pos.liquidationPrice = roundFloat(Math.max(0, liq), 6);
      } else {
        const liq =
          (pos.entryPrice * pos.qty + effectiveMarginPool) /
          (pos.qty * (1 + pos.maintenanceMarginRate));
        pos.liquidationPrice = roundFloat(Math.max(0, liq), 6);
      }
    }

    const baseMargin = Math.max(pos.isolatedMargin, 1e-9);
    const pnlPct = pos.unrealizedPnl / baseMargin;
    pos.effectiveLeverage =
      pos.equity <= 0 ? pos.leverage * 10 : roundFloat(notional / pos.equity, 4);
    pos.adlScore = roundFloat(pnlPct * pos.effectiveLeverage, 6);
    pos.updatedAt = Date.now();
  }

  getAdlCandidates(symbol: string, side?: 'long' | 'short'): AdlCandidate[] {
    const sym = symbol.toUpperCase();
    const candidates: AdlCandidate[] = [];
    for (const pos of this.positions.values()) {
      if (pos.symbol !== sym) continue;
      if (side && pos.side !== side) continue;
      this.refreshPositionMetrics(pos);
      const baseMargin = Math.max(pos.isolatedMargin, 1e-9);
      const pnlPct = roundFloat(pos.unrealizedPnl / baseMargin, 6);
      const adlScore = roundFloat(pnlPct * pos.effectiveLeverage, 6);
      candidates.push({
        positionId: pos.id,
        userId: pos.userId,
        symbol: pos.symbol,
        side: pos.side,
        qty: pos.qty,
        entryPrice: pos.entryPrice,
        markPrice: pos.markPrice,
        pnlPct,
        effectiveLeverage: pos.effectiveLeverage,
        adlScore,
        rank: 0,
      });
    }
    candidates.sort((a, b) => b.adlScore - a.adlScore);
    for (let i = 0; i < candidates.length; i += 1) {
      candidates[i].rank = i + 1;
    }
    return candidates;
  }

  updateMarkPrice(
    symbol: string,
    markPrice: number,
  ): {
    symbol: string;
    markPrice: number;
    triggeredOrders: TradeFill[];
    liquidations: LiquidationEvent[];
  } {
    const sym = symbol.toUpperCase();
    if (!Number.isFinite(markPrice) || markPrice <= 0) {
      throw new Error('Mark price must be positive');
    }
    this.markPrices.set(sym, markPrice);

    const spec = this.instruments.get(sym);
    const triggeredOrders: TradeFill[] = [];

    if (spec) {
      for (const stopOrder of Array.from(this.stopOrders.values())) {
        if (stopOrder.symbol !== sym) continue;
        if (this.shouldTriggerStop(stopOrder, markPrice)) {
          this.stopOrders.delete(stopOrder.id);
          stopOrder.type = 'limit';
          stopOrder.status = 'open';
          const fills = this.matchOrder(stopOrder, spec);
          triggeredOrders.push(...fills);
          const updatedStatus = (this.orders.get(stopOrder.id) ?? stopOrder).status;
          if (fills.length > 0 || updatedStatus === 'filled') {
            this.cancelOcoSibling(stopOrder.id);
          }
        }
      }
    }

    const liquidations = this.evaluateLiquidations(sym);
    return { symbol: sym, markPrice, triggeredOrders, liquidations };
  }

  evaluateLiquidations(symbol?: string): LiquidationEvent[] {
    const targetSymbol = symbol ? symbol.toUpperCase() : null;
    const events: LiquidationEvent[] = [];

    for (const pos of Array.from(this.positions.values())) {
      if (targetSymbol && pos.symbol !== targetSymbol) continue;
      if (!this.positions.has(pos.id)) continue;

      this.refreshPositionMetrics(pos);

      let shouldLiquidate = false;
      if (pos.marginMode === 'isolated') {
        shouldLiquidate = pos.equity <= pos.maintenanceMargin;
      } else {
        const acc = this.getOrCreateAccount(pos.userId);
        const freeUsdt = acc.balances.get('USDT') ?? 0;
        const { crossLockedMargin, crossUnrealizedPnl, crossMaintenanceMargin } =
          this.getUserCrossUsedAndUnrealized(pos.userId);
        const crossTotalEquity = freeUsdt + crossLockedMargin + crossUnrealizedPnl;
        shouldLiquidate = crossTotalEquity <= crossMaintenanceMargin;
      }

      if (shouldLiquidate) {
        events.push(this.executeLiquidation(pos));
      }
    }

    return events;
  }

  private executeLiquidation(pos: FuturesPositionState): LiquidationEvent {
    const mark = this.getMarkPrice(pos.symbol);
    const acc = this.getOrCreateAccount(pos.userId);

    const effectiveMarginPool =
      pos.marginMode === 'cross'
        ? pos.isolatedMargin + (acc.balances.get('USDT') ?? 0)
        : pos.isolatedMargin;

    if (pos.marginMode === 'cross') {
      // Seize free cross balance into liquidation pool
      acc.balances.set('USDT', 0);
    }

    const bankruptcyPrice =
      pos.side === 'long'
        ? roundFloat(Math.max(0, pos.entryPrice - effectiveMarginPool / pos.qty), 6)
        : roundFloat(pos.entryPrice + effectiveMarginPool / pos.qty, 6);

    const unrealizedAtMark =
      pos.side === 'long'
        ? (mark - pos.entryPrice) * pos.qty
        : (pos.entryPrice - mark) * pos.qty;
    const marginBalance = roundFloat(effectiveMarginPool + unrealizedAtMark);

    let insuranceFundDelta = 0;
    let adlTriggered = false;
    const adlMatches: AdlMatch[] = [];

    this.positions.delete(pos.id);

    if (marginBalance >= 0) {
      // Positive leftover margin after closing at mark price flows into the Insurance Fund
      insuranceFundDelta = roundFloat(marginBalance);
      this.insuranceFundBalance = roundFloat(
        this.insuranceFundBalance + insuranceFundDelta,
      );
    } else {
      const deficit = Math.abs(marginBalance);
      const coveredByInsurance = Math.min(this.insuranceFundBalance, deficit);
      this.insuranceFundBalance = roundFloat(
        this.insuranceFundBalance - coveredByInsurance,
      );
      insuranceFundDelta = roundFloat(-coveredByInsurance);

      let uncovered = roundFloat(deficit - coveredByInsurance);
      if (uncovered > 1e-9) {
        adlTriggered = true;
        const opposingSide = pos.side === 'long' ? 'short' : 'long';
        const candidates = this.getAdlCandidates(pos.symbol, opposingSide);
        let remainingQtyToDeleverage = pos.qty;

        for (const cand of candidates) {
          if (uncovered <= 1e-9 || remainingQtyToDeleverage <= 1e-12) break;
          const counterPos = this.positions.get(cand.positionId);
          if (!counterPos) continue;

          const matchQty = roundFloat(Math.min(counterPos.qty, remainingQtyToDeleverage));
          const closePrice = bankruptcyPrice > 0 ? bankruptcyPrice : mark;
          const realizedPnl =
            counterPos.side === 'long'
              ? roundFloat((closePrice - counterPos.entryPrice) * matchQty)
              : roundFloat((counterPos.entryPrice - closePrice) * matchQty);

          const releaseRatio = matchQty / counterPos.qty;
          const releasedMargin = roundFloat(counterPos.isolatedMargin * releaseRatio);
          counterPos.isolatedMargin = roundFloat(
            Math.max(0, counterPos.isolatedMargin - releasedMargin),
          );
          counterPos.qty = roundFloat(counterPos.qty - matchQty);

          const counterAcc = this.getOrCreateAccount(counterPos.userId);
          counterAcc.balances.set(
            'USDT',
            roundFloat(
              Math.max(0, (counterAcc.balances.get('USDT') ?? 0) + releasedMargin + realizedPnl),
            ),
          );

          if (counterPos.qty <= 1e-12) {
            this.positions.delete(counterPos.id);
          } else {
            this.refreshPositionMetrics(counterPos);
          }

          const absorbedValue = Math.abs(mark - closePrice) * matchQty;
          uncovered = roundFloat(Math.max(0, uncovered - Math.max(absorbedValue, 0.01)));
          remainingQtyToDeleverage = roundFloat(remainingQtyToDeleverage - matchQty);

          adlMatches.push({
            counterpartyUserId: cand.userId,
            counterpartyPositionId: cand.positionId,
            qty: matchQty,
            price: closePrice,
            realizedPnl,
          });
        }
      }
    }

    const event: LiquidationEvent = {
      id: `liq_${crypto.randomUUID()}`,
      positionId: pos.id,
      userId: pos.userId,
      symbol: pos.symbol,
      side: pos.side,
      marginMode: pos.marginMode,
      qty: pos.qty,
      entryPrice: pos.entryPrice,
      markPrice: mark,
      bankruptcyPrice,
      maintenanceMargin: pos.maintenanceMargin,
      marginBalance,
      insuranceFundDelta,
      adlTriggered,
      adlMatches,
      timestamp: Date.now(),
    };
    this.liquidations.push(event);
    return event;
  }

  getTrades(symbol?: string, limit = 50): TradeFill[] {
    const filtered = symbol
      ? this.trades.filter((t) => t.symbol === symbol.toUpperCase())
      : this.trades;
    return filtered.slice(-limit);
  }

  getLiquidations(symbol?: string): LiquidationEvent[] {
    return symbol
      ? this.liquidations.filter((l) => l.symbol === symbol.toUpperCase())
      : [...this.liquidations];
  }
}

export function createExchangeEngine(options: ExchangeEngineOptions = {}): ExchangeEngine {
  return new ExchangeEngine(options);
}
