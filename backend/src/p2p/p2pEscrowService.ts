import crypto from 'node:crypto';
import type {
  DisputeRecord,
  DisputeResolution,
  P2pAsset,
  P2pChatMessage,
  P2pFiat,
  P2pOfferRecord,
  P2pOrderRecord,
  P2pPaymentMethod,
} from '../types.ts';

export const DEFAULT_P2P_ORDER_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_P2P_ESCROW_FEE_RATE = 0.001; // 0.10%

export interface P2pEscrowServiceOptions {
  orderTtlMs?: number;
  escrowFeeRate?: number;
  seedDefaultOffers?: boolean;
}

export interface CreateOfferInput {
  sellerUserId: string;
  merchantName: string;
  side?: 'buy' | 'sell';
  asset: P2pAsset;
  fiat: P2pFiat;
  unitPrice: number;
  availableAmount: number;
  minFiat: number;
  maxFiat: number;
  paymentMethods: P2pPaymentMethod[];
  handle: string;
  terms?: string;
}

export interface CreateP2pOrderInput {
  offerId: string;
  buyerUserId: string;
  fiatAmount: number;
  paymentMethod: P2pPaymentMethod;
  nowMs?: number;
}

export interface SubmitPaymentProofInput {
  orderId: string;
  buyerUserId: string;
  utr: string;
  method?: P2pPaymentMethod;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  attachmentUrl?: string;
  nowMs?: number;
}

export interface ReleaseEscrowInput {
  orderId: string;
  actorUserId: string;
  nowMs?: number;
}

export interface OpenDisputeInput {
  orderId: string;
  openedBy: string;
  reason: string;
  notes?: string;
  nowMs?: number;
}

export interface ResolveDisputeInput {
  disputeId: string;
  arbiterId: string;
  resolution: DisputeResolution;
  notes?: string;
  nowMs?: number;
}

export interface AppendChatInput {
  orderId: string;
  senderId: string;
  senderRole: 'buyer' | 'seller' | 'system' | 'arbiter';
  text: string;
  nowMs?: number;
}

function roundAmt(value: number, decimals = 8): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export class P2pEscrowService {
  private readonly orderTtlMs: number;
  private readonly escrowFeeRate: number;
  private readonly offers = new Map<string, P2pOfferRecord>();
  private readonly orders = new Map<string, P2pOrderRecord>();
  private readonly disputes = new Map<string, DisputeRecord>();
  private readonly availableBalances = new Map<string, Map<string, number>>();
  private readonly escrowLockedBalances = new Map<string, Map<string, number>>();
  private readonly platformFeesCollected = new Map<string, number>();

  constructor(options: P2pEscrowServiceOptions = {}) {
    this.orderTtlMs = options.orderTtlMs ?? DEFAULT_P2P_ORDER_TTL_MS;
    this.escrowFeeRate = options.escrowFeeRate ?? DEFAULT_P2P_ESCROW_FEE_RATE;

    if (options.seedDefaultOffers !== false) {
      this.seedOffers();
    }
  }

  private seedOffers(): void {
    const seeds: Array<{
      id: string;
      sellerUserId: string;
      merchantName: string;
      asset: P2pAsset;
      fiat: P2pFiat;
      unitPrice: number;
      availableAmount: number;
      minFiat: number;
      maxFiat: number;
      paymentMethods: P2pPaymentMethod[];
      handle: string;
      terms: string;
    }> = [
      {
        id: 'p2p_offer_inr_1',
        sellerUserId: 'merchant_rupeeflow',
        merchantName: 'RupeeFlow Desk',
        asset: 'USDT',
        fiat: 'INR',
        unitPrice: 84.35,
        availableAmount: 25_000,
        minFiat: 1_000,
        maxFiat: 250_000,
        paymentMethods: ['UPI', 'IMPS'],
        handle: 'rupeeflow@okicici',
        terms: 'Pay from KYC-matched bank/UPI account only. Instant release upon UTR check.',
      },
      {
        id: 'p2p_offer_inr_2',
        sellerUserId: 'merchant_bharatx',
        merchantName: 'BharatX OTC',
        asset: 'USDT',
        fiat: 'INR',
        unitPrice: 84.5,
        availableAmount: 60_000,
        minFiat: 5_000,
        maxFiat: 500_000,
        paymentMethods: ['IMPS', 'Bank Transfer'],
        handle: 'HDFC0001245 / 50200081927311',
        terms: 'NEFT/IMPS accepted 24/7. Attach UTR screenshot in chat.',
      },
      {
        id: 'p2p_offer_usd_1',
        sellerUserId: 'merchant_atlasusd',
        merchantName: 'Atlas Liquidity',
        asset: 'USDT',
        fiat: 'USD',
        unitPrice: 1.004,
        availableAmount: 40_000,
        minFiat: 50,
        maxFiat: 10_000,
        paymentMethods: ['Bank Transfer'],
        handle: 'ATLAS-WIRE-001',
        terms: 'Same-day wire or ACH settlement.',
      },
    ];

    const now = Date.now();
    for (const s of seeds) {
      this.creditBalance(s.sellerUserId, s.asset, s.availableAmount);
      this.offers.set(s.id, {
        id: s.id,
        sellerUserId: s.sellerUserId,
        merchantName: s.merchantName,
        side: 'sell',
        asset: s.asset,
        fiat: s.fiat,
        unitPrice: s.unitPrice,
        availableAmount: s.availableAmount,
        lockedAmount: 0,
        minFiat: s.minFiat,
        maxFiat: s.maxFiat,
        paymentMethods: [...s.paymentMethods],
        handle: s.handle,
        terms: s.terms,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  private getWalletMap(
    store: Map<string, Map<string, number>>,
    userId: string,
  ): Map<string, number> {
    let m = store.get(userId);
    if (!m) {
      m = new Map<string, number>();
      store.set(userId, m);
    }
    return m;
  }

  creditBalance(userId: string, asset: string, amount: number): number {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('Credit amount must be non-negative');
    }
    const key = asset.toUpperCase();
    const wallet = this.getWalletMap(this.availableBalances, userId);
    const next = roundAmt((wallet.get(key) ?? 0) + amount);
    wallet.set(key, next);
    return next;
  }

  getBalance(
    userId: string,
    asset: string,
  ): { available: number; escrowLocked: number; total: number } {
    const key = asset.toUpperCase();
    const avail = roundAmt(this.availableBalances.get(userId)?.get(key) ?? 0);
    const locked = roundAmt(this.escrowLockedBalances.get(userId)?.get(key) ?? 0);
    return {
      available: avail,
      escrowLocked: locked,
      total: roundAmt(avail + locked),
    };
  }

  getPlatformFeeBalance(asset: string): number {
    return roundAmt(this.platformFeesCollected.get(asset.toUpperCase()) ?? 0);
  }

  createOffer(input: CreateOfferInput): P2pOfferRecord {
    if (!Number.isFinite(input.unitPrice) || input.unitPrice <= 0) {
      throw new Error('Unit price must be positive');
    }
    if (!Number.isFinite(input.availableAmount) || input.availableAmount <= 0) {
      throw new Error('Available amount must be positive');
    }
    if (input.minFiat <= 0 || input.maxFiat < input.minFiat) {
      throw new Error('Invalid min/max fiat range');
    }
    const sellerBal = this.getBalance(input.sellerUserId, input.asset);
    if (sellerBal.available + 1e-9 < input.availableAmount) {
      throw new Error(
        `Insufficient ${input.asset} balance to back offer: have ${sellerBal.available}, need ${input.availableAmount}`,
      );
    }

    const now = Date.now();
    const offer: P2pOfferRecord = {
      id: `p2p_offer_${crypto.randomUUID()}`,
      sellerUserId: input.sellerUserId,
      merchantName: input.merchantName,
      side: input.side ?? 'sell',
      asset: input.asset,
      fiat: input.fiat,
      unitPrice: input.unitPrice,
      availableAmount: roundAmt(input.availableAmount),
      lockedAmount: 0,
      minFiat: input.minFiat,
      maxFiat: input.maxFiat,
      paymentMethods: [...input.paymentMethods],
      handle: input.handle,
      terms: input.terms ?? '',
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    this.offers.set(offer.id, offer);
    return offer;
  }

  listOffers(filter?: {
    asset?: P2pAsset;
    fiat?: P2pFiat;
    paymentMethod?: P2pPaymentMethod;
  }): P2pOfferRecord[] {
    const out: P2pOfferRecord[] = [];
    for (const offer of this.offers.values()) {
      if (!offer.active) continue;
      if (filter?.asset && offer.asset !== filter.asset) continue;
      if (filter?.fiat && offer.fiat !== filter.fiat) continue;
      if (
        filter?.paymentMethod &&
        !offer.paymentMethods.includes(filter.paymentMethod)
      ) {
        continue;
      }
      out.push({ ...offer, paymentMethods: [...offer.paymentMethods] });
    }
    return out.sort((a, b) => a.unitPrice - b.unitPrice);
  }

  getOffer(offerId: string): P2pOfferRecord | undefined {
    const offer = this.offers.get(offerId);
    return offer ? { ...offer, paymentMethods: [...offer.paymentMethods] } : undefined;
  }

  createOrder(input: CreateP2pOrderInput): P2pOrderRecord {
    const now = input.nowMs ?? Date.now();
    const offer = this.offers.get(input.offerId);
    if (!offer || !offer.active) {
      throw new Error('P2P offer not found or inactive');
    }
    if (input.buyerUserId === offer.sellerUserId) {
      throw new Error('Buyer and seller cannot be the same user');
    }
    if (!offer.paymentMethods.includes(input.paymentMethod)) {
      throw new Error(`Payment method ${input.paymentMethod} not supported by offer`);
    }
    if (
      !Number.isFinite(input.fiatAmount) ||
      input.fiatAmount < offer.minFiat ||
      input.fiatAmount > offer.maxFiat
    ) {
      throw new Error(
        `Fiat amount must be between ${offer.minFiat} and ${offer.maxFiat} ${offer.fiat}`,
      );
    }

    const cryptoAmount = roundAmt(input.fiatAmount / offer.unitPrice);
    if (cryptoAmount <= 0) {
      throw new Error('Calculated crypto amount must be positive');
    }
    if (offer.availableAmount + 1e-9 < cryptoAmount) {
      throw new Error(
        `Offer liquidity insufficient: available ${offer.availableAmount} ${offer.asset}, requested ${cryptoAmount}`,
      );
    }

    const sellerWallet = this.getWalletMap(this.availableBalances, offer.sellerUserId);
    const sellerAvail = sellerWallet.get(offer.asset) ?? 0;
    if (sellerAvail + 1e-9 < cryptoAmount) {
      throw new Error(
        `Seller balance insufficient for escrow hold: available ${sellerAvail}, required ${cryptoAmount}`,
      );
    }

    // Lock seller crypto in escrow
    sellerWallet.set(offer.asset, roundAmt(Math.max(0, sellerAvail - cryptoAmount)));
    const lockWallet = this.getWalletMap(this.escrowLockedBalances, offer.sellerUserId);
    lockWallet.set(offer.asset, roundAmt((lockWallet.get(offer.asset) ?? 0) + cryptoAmount));

    offer.availableAmount = roundAmt(Math.max(0, offer.availableAmount - cryptoAmount));
    offer.lockedAmount = roundAmt(offer.lockedAmount + cryptoAmount);
    offer.updatedAt = now;

    const escrowFeeCrypto = roundAmt(cryptoAmount * this.escrowFeeRate);
    const netBuyerCrypto = roundAmt(Math.max(0, cryptoAmount - escrowFeeCrypto));

    const orderId = `p2p_ord_${crypto.randomUUID()}`;
    const order: P2pOrderRecord = {
      id: orderId,
      offerId: offer.id,
      buyerUserId: input.buyerUserId,
      sellerUserId: offer.sellerUserId,
      asset: offer.asset,
      fiat: offer.fiat,
      unitPrice: offer.unitPrice,
      fiatAmount: input.fiatAmount,
      cryptoAmount,
      escrowFeeCrypto,
      netBuyerCrypto,
      paymentMethod: input.paymentMethod,
      state: 'awaiting_payment',
      escrowLocked: true,
      paymentProof: null,
      disputeId: null,
      chat: [
        {
          id: `msg_${crypto.randomUUID()}`,
          orderId,
          senderId: 'system',
          senderRole: 'system',
          text: `Escrow locked ${cryptoAmount} ${offer.asset}. Buyer must pay ${input.fiatAmount} ${offer.fiat} via ${input.paymentMethod} and submit UTR proof before timeout.`,
          createdAt: now,
        },
      ],
      expiresAt: now + this.orderTtlMs,
      createdAt: now,
      updatedAt: now,
      releasedAt: null,
      canceledAt: null,
    };

    this.orders.set(order.id, order);
    return order;
  }

  submitPaymentProof(input: SubmitPaymentProofInput): P2pOrderRecord {
    const now = input.nowMs ?? Date.now();
    const order = this.orders.get(input.orderId);
    if (!order) {
      throw new Error('P2P order not found');
    }
    if (order.buyerUserId !== input.buyerUserId) {
      throw new Error('Only buyer can submit payment proof');
    }
    if (order.state !== 'awaiting_payment') {
      throw new Error(`Cannot submit proof when order is in state ${order.state}`);
    }
    if (now >= order.expiresAt) {
      throw new Error('Order payment window has expired');
    }
    const utr = input.utr.trim();
    if (utr.length < 6) {
      throw new Error('Valid UTR / bank reference (min 6 chars) is required');
    }

    order.paymentProof = {
      utr,
      method: input.method ?? order.paymentMethod,
      attachmentName: input.attachmentName,
      attachmentMimeType: input.attachmentMimeType,
      attachmentSizeBytes: input.attachmentSizeBytes,
      attachmentUrl: input.attachmentUrl,
      submittedBy: input.buyerUserId,
      submittedAt: now,
    };
    order.state = 'paid_escrow_locked';
    order.updatedAt = now;

    order.chat.push({
      id: `msg_${crypto.randomUUID()}`,
      orderId: order.id,
      senderId: 'system',
      senderRole: 'system',
      text: `Buyer submitted payment proof (UTR: ${utr}). Escrow remains locked awaiting seller release.`,
      createdAt: now,
    });

    return order;
  }

  releaseEscrow(input: ReleaseEscrowInput): P2pOrderRecord {
    const now = input.nowMs ?? Date.now();
    const order = this.orders.get(input.orderId);
    if (!order) {
      throw new Error('P2P order not found');
    }
    if (order.sellerUserId !== input.actorUserId) {
      throw new Error('Only seller can release escrow');
    }
    if (order.state !== 'paid_escrow_locked') {
      throw new Error(`Cannot release escrow in state ${order.state}`);
    }

    this.settleEscrowToBuyer(order, now, 'Seller confirmed fiat receipt and released escrow.');
    return order;
  }

  private settleEscrowToBuyer(
    order: P2pOrderRecord,
    now: number,
    systemNote: string,
  ): void {
    const sellerLocks = this.getWalletMap(
      this.escrowLockedBalances,
      order.sellerUserId,
    );
    const currentLocked = sellerLocks.get(order.asset) ?? 0;
    sellerLocks.set(
      order.asset,
      roundAmt(Math.max(0, currentLocked - order.cryptoAmount)),
    );

    const offer = this.offers.get(order.offerId);
    if (offer) {
      offer.lockedAmount = roundAmt(Math.max(0, offer.lockedAmount - order.cryptoAmount));
      offer.updatedAt = now;
    }

    this.creditBalance(order.buyerUserId, order.asset, order.netBuyerCrypto);
    const prevFee = this.platformFeesCollected.get(order.asset) ?? 0;
    this.platformFeesCollected.set(order.asset, roundAmt(prevFee + order.escrowFeeCrypto));

    order.escrowLocked = false;
    order.state = 'released';
    order.releasedAt = now;
    order.updatedAt = now;

    order.chat.push({
      id: `msg_${crypto.randomUUID()}`,
      orderId: order.id,
      senderId: 'system',
      senderRole: 'system',
      text: `${systemNote} Buyer credited ${order.netBuyerCrypto} ${order.asset} (escrow fee ${order.escrowFeeCrypto} ${order.asset}).`,
      createdAt: now,
    });
  }

  private refundEscrowToSeller(
    order: P2pOrderRecord,
    targetState: 'canceled' | 'expired',
    now: number,
    systemNote: string,
  ): void {
    if (order.escrowLocked) {
      const sellerLocks = this.getWalletMap(
        this.escrowLockedBalances,
        order.sellerUserId,
      );
      const currentLocked = sellerLocks.get(order.asset) ?? 0;
      sellerLocks.set(
        order.asset,
        roundAmt(Math.max(0, currentLocked - order.cryptoAmount)),
      );
      this.creditBalance(order.sellerUserId, order.asset, order.cryptoAmount);

      const offer = this.offers.get(order.offerId);
      if (offer) {
        offer.lockedAmount = roundAmt(Math.max(0, offer.lockedAmount - order.cryptoAmount));
        offer.availableAmount = roundAmt(offer.availableAmount + order.cryptoAmount);
        offer.updatedAt = now;
      }
      order.escrowLocked = false;
    }

    order.state = targetState;
    order.canceledAt = now;
    order.updatedAt = now;
    order.chat.push({
      id: `msg_${crypto.randomUUID()}`,
      orderId: order.id,
      senderId: 'system',
      senderRole: 'system',
      text: systemNote,
      createdAt: now,
    });
  }

  cancelOrder(orderId: string, actorUserId: string, nowMs = Date.now()): P2pOrderRecord {
    const order = this.orders.get(orderId);
    if (!order) {
      throw new Error('P2P order not found');
    }
    if (order.state !== 'awaiting_payment') {
      throw new Error(`Cannot cancel order in state ${order.state}`);
    }
    if (order.buyerUserId !== actorUserId && nowMs < order.expiresAt) {
      throw new Error('Only buyer can cancel before expiry');
    }
    this.refundEscrowToSeller(
      order,
      'canceled',
      nowMs,
      `Order canceled by ${actorUserId}; ${order.cryptoAmount} ${order.asset} unlocked back to seller.`,
    );
    return order;
  }

  openDispute(input: OpenDisputeInput): { dispute: DisputeRecord; order: P2pOrderRecord } {
    const now = input.nowMs ?? Date.now();
    const order = this.orders.get(input.orderId);
    if (!order) {
      throw new Error('P2P order not found');
    }
    if (order.buyerUserId !== input.openedBy && order.sellerUserId !== input.openedBy) {
      throw new Error('Only buyer or seller may open a dispute');
    }
    if (order.state !== 'awaiting_payment' && order.state !== 'paid_escrow_locked') {
      throw new Error(`Cannot open dispute for order in state ${order.state}`);
    }

    const dispute: DisputeRecord = {
      id: `dsp_${crypto.randomUUID()}`,
      orderId: order.id,
      openedBy: input.openedBy,
      reason: input.reason.trim() || 'Escrow arbitration requested',
      notes: (input.notes ?? '').trim(),
      status: 'open',
      resolution: null,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: now,
    };

    this.disputes.set(dispute.id, dispute);
    order.disputeId = dispute.id;
    order.state = 'disputed';
    order.updatedAt = now;

    order.chat.push({
      id: `msg_${crypto.randomUUID()}`,
      orderId: order.id,
      senderId: 'system',
      senderRole: 'system',
      text: `Dispute ${dispute.id} opened by ${input.openedBy}: ${dispute.reason}`,
      createdAt: now,
    });

    return { dispute, order };
  }

  resolveDispute(input: ResolveDisputeInput): {
    dispute: DisputeRecord;
    order: P2pOrderRecord;
  } {
    const now = input.nowMs ?? Date.now();
    const dispute = this.disputes.get(input.disputeId);
    if (!dispute) {
      throw new Error('Dispute not found');
    }
    if (dispute.status !== 'open') {
      throw new Error('Dispute already resolved');
    }
    const order = this.orders.get(dispute.orderId);
    if (!order || order.state !== 'disputed') {
      throw new Error('Order is not in disputed state');
    }

    dispute.status = 'resolved';
    dispute.resolution = input.resolution;
    dispute.resolvedBy = input.arbiterId;
    dispute.resolvedAt = now;
    if (input.notes) {
      dispute.notes = `${dispute.notes ? `${dispute.notes}\n` : ''}${input.notes}`;
    }

    if (input.resolution === 'release_to_buyer') {
      this.settleEscrowToBuyer(
        order,
        now,
        `Arbitration (${dispute.id}) resolved in favor of buyer by ${input.arbiterId}.`,
      );
    } else {
      this.refundEscrowToSeller(
        order,
        'canceled',
        now,
        `Arbitration (${dispute.id}) refunded escrow to seller by ${input.arbiterId}.`,
      );
    }

    return { dispute, order };
  }

  cancelExpiredOrders(nowMs = Date.now()): P2pOrderRecord[] {
    const expired: P2pOrderRecord[] = [];
    for (const order of this.orders.values()) {
      if (order.state === 'awaiting_payment' && nowMs >= order.expiresAt) {
        this.refundEscrowToSeller(
          order,
          'expired',
          nowMs,
          `Order expired after payment timeout; ${order.cryptoAmount} ${order.asset} returned to seller.`,
        );
        expired.push(order);
      }
    }
    return expired;
  }

  appendChatMessage(input: AppendChatInput): P2pChatMessage {
    const now = input.nowMs ?? Date.now();
    const order = this.orders.get(input.orderId);
    if (!order) {
      throw new Error('P2P order not found');
    }
    const text = input.text.trim();
    if (!text) {
      throw new Error('Chat message text cannot be empty');
    }

    const msg: P2pChatMessage = {
      id: `msg_${crypto.randomUUID()}`,
      orderId: order.id,
      senderId: input.senderId,
      senderRole: input.senderRole,
      text,
      createdAt: now,
    };
    order.chat.push(msg);
    order.updatedAt = now;
    return msg;
  }

  getOrder(orderId: string): P2pOrderRecord | undefined {
    return this.orders.get(orderId);
  }

  getDispute(disputeId: string): DisputeRecord | undefined {
    return this.disputes.get(disputeId);
  }

  listUserOrders(userId: string): P2pOrderRecord[] {
    const out: P2pOrderRecord[] = [];
    for (const order of this.orders.values()) {
      if (order.buyerUserId === userId || order.sellerUserId === userId) {
        out.push(order);
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
}

export function createP2pEscrowService(
  options: P2pEscrowServiceOptions = {},
): P2pEscrowService {
  return new P2pEscrowService(options);
}
