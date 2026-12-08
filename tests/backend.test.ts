import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  clearHttpOnlyCookie,
  createAuthService,
  formatHttpOnlyCookie,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword,
} from '../backend/src/auth/jwtService.ts';
import { createP2pEscrowService } from '../backend/src/p2p/p2pEscrowService.ts';
import { createCoinanceServer } from '../backend/src/server.ts';
import { createExchangeEngine } from '../backend/src/trading/matchingRiskEngine.ts';

describe('AuthService', () => {
  const secret = 'coinance-test-jwt-secret-123456';

  it('signs and verifies HS256 JWTs and rejects tampered or expired tokens', () => {
    const t0 = 1_700_000_000_000;
    const token = signJwt(
      {
        sub: 'usr_1',
        email: 'alice@coinance.io',
        role: 'user',
        kycTier: 2,
        sessionId: 'ses_1',
        type: 'access',
      },
      secret,
      900,
      { nowMs: t0 },
    );

    const ok = verifyJwt(token, secret, { nowMs: t0 + 10_000, expectedType: 'access' });
    assert.equal(ok.valid, true);
    assert.equal(ok.payload?.sub, 'usr_1');
    assert.equal(ok.payload?.kycTier, 2);

    const [h, , s] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...ok.payload, role: 'admin' }),
      'utf8',
    ).toString('base64url');
    const tampered = verifyJwt(`${h}.${tamperedPayload}.${s}`, secret, { nowMs: t0 });
    assert.equal(tampered.valid, false);
    assert.equal(tampered.error, 'Invalid JWT signature');

    const wrongType = verifyJwt(token, secret, {
      nowMs: t0,
      expectedType: 'refresh',
    });
    assert.equal(wrongType.valid, false);

    const expired = verifyJwt(token, secret, { nowMs: t0 + 900_000 });
    assert.equal(expired.valid, false);
    assert.equal(expired.error, 'JWT expired');
  });

  it('rotates refresh tokens and revokes entire session family on token reuse', () => {
    const auth = createAuthService({ jwtSecret: secret });
    const user = auth.registerUser({
      email: 'trader@coinance.io',
      password: 'strong-password-99',
      kycTier: 2,
    });

    const t0 = 1_700_000_000_000;
    const pair1 = auth.issueTokenPair(user, { nowMs: t0 });
    assert.equal(auth.verifyAccessToken(pair1.accessToken, t0 + 1000).valid, true);

    const rot1 = auth.rotateRefreshToken(pair1.refreshToken, { nowMs: t0 + 2000 });
    assert.equal(rot1.ok, true);
    assert.ok(rot1.tokenPair);
    assert.notEqual(rot1.tokenPair.sessionId, pair1.sessionId);

    const pair2 = rot1.tokenPair;
    assert.equal(auth.verifyAccessToken(pair2.accessToken, t0 + 3000).valid, true);

    // Reusing pair1.refreshToken must trigger family revocation
    const reuse = auth.rotateRefreshToken(pair1.refreshToken, { nowMs: t0 + 4000 });
    assert.equal(reuse.ok, false);
    assert.equal(reuse.reuseDetected, true);

    // Downstream rotated session must also be revoked
    const afterReuse = auth.verifyAccessToken(pair2.accessToken, t0 + 5000);
    assert.equal(afterReuse.valid, false);
    assert.equal(afterReuse.error, 'Session revoked or expired');
  });

  it('formats and clears httpOnly cookies and hashes passwords with scrypt', () => {
    const cookie = formatHttpOnlyCookie('coinance_refresh', 'tok_abc=1', {
      maxAgeSec: 3600,
      sameSite: 'Strict',
    });
    assert.match(cookie, /^coinance_refresh=tok_abc%3D1;/);
    assert.match(cookie, /\bHttpOnly\b/);
    assert.match(cookie, /\bSecure\b/);
    assert.match(cookie, /\bSameSite=Strict\b/);
    assert.match(cookie, /\bMax-Age=3600\b/);

    const cleared = clearHttpOnlyCookie('coinance_refresh');
    assert.match(cleared, /\bMax-Age=0\b/);
    assert.match(cleared, /\bHttpOnly\b/);

    const hash = hashPassword('Satoshi#2026');
    assert.ok(hash.startsWith('scrypt$16384$8$1$'));
    assert.equal(verifyPassword('Satoshi#2026', hash), true);
    assert.equal(verifyPassword('wrong-password', hash), false);
  });

  it('enforces OTP 60s cooldown and 3-per-10m rate limit', () => {
    const auth = createAuthService({ jwtSecret: secret });
    const t0 = 1_700_000_000_000;

    const r1 = auth.generateOtp('email', 'OtpUser@Coinance.io', t0);
    assert.equal(r1.ok, true);
    assert.ok(r1.code && r1.code.length === 6);

    // Cooldown violation within 60s
    const tooSoon = auth.generateOtp('email', 'otpuser@coinance.io', t0 + 30_000);
    assert.equal(tooSoon.ok, false);
    assert.equal(tooSoon.rateLimit.remainingCooldownSeconds, 30);

    // 2nd and 3rd OTPs after 60s gaps
    const r2 = auth.generateOtp('email', 'otpuser@coinance.io', t0 + 61_000);
    assert.equal(r2.ok, true);
    const r3 = auth.generateOtp('email', 'otpuser@coinance.io', t0 + 122_000);
    assert.equal(r3.ok, true);
    assert.equal(r3.rateLimit.attemptsUsed, 3);
    assert.equal(r3.rateLimit.remainingAttempts, 0);

    // 4th OTP within 10 minutes must be rejected even after 60s cooldown
    const r4 = auth.generateOtp('email', 'otpuser@coinance.io', t0 + 185_000);
    assert.equal(r4.ok, false);
    assert.equal(r4.rateLimit.attemptsUsed, 3);
    assert.equal(r4.rateLimit.remainingAttempts, 0);

    // Verify latest valid OTP succeeds
    const wrongVerify = auth.verifyOtp('email', 'otpuser@coinance.io', '000000', t0 + 186_000);
    assert.equal(wrongVerify.ok, false);
    const okVerify = auth.verifyOtp('email', 'otpuser@coinance.io', r3.code!, t0 + 187_000);
    assert.equal(okVerify.ok, true);

    // After 10m window passes for the 1st request, another OTP is allowed
    const r5 = auth.generateOtp('email', 'otpuser@coinance.io', t0 + 10 * 60_000 + 1_000);
    assert.equal(r5.ok, true);
  });
});

describe('ExchangeEngine', () => {
  it('deduplicates orders by idempotencyKey and enforces +/-12% circuit breaker', () => {
    const engine = createExchangeEngine();
    engine.creditBalance('u_alice', 'USDT', 50_000);

    const first = engine.placeOrder({
      idempotencyKey: 'idem-spot-1',
      userId: 'u_alice',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.1,
      price: 96_000,
    });
    assert.equal(first.accepted, true);
    const lockedAfterFirst = engine.getBalance('u_alice', 'USDT').locked;

    const dup = engine.placeOrder({
      idempotencyKey: 'idem-spot-1',
      userId: 'u_alice',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.1,
      price: 96_000,
    });
    assert.equal(dup.order.id, first.order.id);
    assert.equal(engine.getBalance('u_alice', 'USDT').locked, lockedAfterFirst);

    // +/-12% circuit breaker rejection (mark is 96420.34 -> 115000 is > +12%)
    const cbReject = engine.placeOrder({
      userId: 'u_alice',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.01,
      price: 115_000,
    });
    assert.equal(cbReject.accepted, false);
    assert.equal(cbReject.riskCheck.code, 'CIRCUIT_BREAKER_BAND');
  });

  it('matches Spot limit, postOnly, IOC, FOK, stop-limit, and OCO orders', () => {
    const engine = createExchangeEngine();
    engine.creditBalance('maker', 'BTC', 2);
    engine.creditBalance('maker', 'USDT', 200_000);
    engine.creditBalance('taker', 'BTC', 2);
    engine.creditBalance('taker', 'USDT', 200_000);

    // Maker posts sell 0.2 BTC @ 96,400
    const ask1 = engine.placeOrder({
      userId: 'maker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'sell',
      type: 'limit',
      qty: 0.2,
      price: 96_400,
    });
    assert.equal(ask1.accepted, true);
    assert.equal(ask1.order.status, 'open');

    // postOnly buy at crossing price must be rejected
    const postOnlyReject = engine.placeOrder({
      userId: 'taker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.1,
      price: 96_400,
      postOnly: true,
    });
    assert.equal(postOnlyReject.accepted, false);
    assert.equal(postOnlyReject.riskCheck.code, 'POST_ONLY_WOULD_TAKE');

    // FOK requesting 0.5 BTC when only 0.2 is available must cancel unfilled
    const fokCancel = engine.placeOrder({
      userId: 'taker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.5,
      price: 96_500,
      timeInForce: 'FOK',
    });
    assert.equal(fokCancel.order.status, 'canceled');
    assert.equal(fokCancel.fills.length, 0);

    // IOC requesting 0.3 BTC fills 0.2 and cancels remaining 0.1
    const iocOrder = engine.placeOrder({
      userId: 'taker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.3,
      price: 96_500,
      timeInForce: 'IOC',
    });
    assert.equal(iocOrder.fills.length, 1);
    assert.equal(iocOrder.fills[0].qty, 0.2);
    assert.equal(iocOrder.order.status, 'canceled');
    assert.equal(iocOrder.order.filledQty, 0.2);

    // Stop-limit triggers on mark price move
    engine.placeOrder({
      userId: 'maker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.1,
      price: 94_500,
    });
    const stopSell = engine.placeOrder({
      userId: 'taker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'sell',
      type: 'stop-limit',
      qty: 0.1,
      price: 94_400,
      stopPrice: 95_000,
    });
    assert.equal(stopSell.accepted, true);
    assert.equal(stopSell.fills.length, 0);

    const markUpdate = engine.updateMarkPrice('BTCUSDT', 94_900);
    assert.equal(markUpdate.triggeredOrders.length, 1);
    assert.equal(engine.getOrder(stopSell.order.id)?.status, 'filled');

    // OCO: when limit leg fills, linked stop leg is canceled
    const ocoSell = engine.placeOrder({
      userId: 'taker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'sell',
      type: 'oco',
      qty: 0.05,
      price: 96_000,
      ocoStopPrice: 93_000,
    });
    assert.equal(ocoSell.accepted, true);
    assert.ok(ocoSell.linkedOrder);
    assert.equal(ocoSell.linkedOrder.status, 'open');

    const fillOco = engine.placeOrder({
      userId: 'maker',
      symbol: 'BTCUSDT',
      marketType: 'spot',
      side: 'buy',
      type: 'limit',
      qty: 0.05,
      price: 96_000,
    });
    assert.equal(fillOco.fills.length, 1);
    assert.equal(engine.getOrder(ocoSell.order.id)?.status, 'filled');
    assert.equal(engine.getOrder(ocoSell.linkedOrder.id)?.status, 'canceled');
  });

  it('executes Cross/Isolated liquidations and ranks ADL by pnlPct * leverage', () => {
    const engine = createExchangeEngine({ initialInsuranceFund: 0 });
    engine.updateMarkPrice('ETHUSDT', 3_000);

    // Two short counterparties with different effective leverages
    engine.creditBalance('short_high', 'USDT', 5_000);
    engine.creditBalance('short_low', 'USDT', 5_000);
    engine.creditBalance('long_iso', 'USDT', 300);
    engine.creditBalance('long_cross', 'USDT', 100);

    // short_high opens 1 ETH short @ 3,000 with 20x isolated (margin 150)
    engine.placeOrder({
      userId: 'short_high',
      symbol: 'ETHUSDT',
      marketType: 'futures',
      side: 'sell',
      type: 'limit',
      qty: 1,
      price: 3_000,
      marginMode: 'isolated',
      leverage: 20,
    });
    // short_low opens 1 ETH short @ 3,000 with 5x isolated (margin 600)
    engine.placeOrder({
      userId: 'short_low',
      symbol: 'ETHUSDT',
      marketType: 'futures',
      side: 'sell',
      type: 'limit',
      qty: 1,
      price: 3_000,
      marginMode: 'isolated',
      leverage: 5,
    });

    // long_iso opens 1 ETH long @ 3,000 with 20x isolated (margin 150)
    engine.placeOrder({
      userId: 'long_iso',
      symbol: 'ETHUSDT',
      marketType: 'futures',
      side: 'buy',
      type: 'limit',
      qty: 1,
      price: 3_000,
      marginMode: 'isolated',
      leverage: 20,
    });

    // long_cross opens 0.5 ETH long @ 3,000 with 20x cross (margin 75, ~22 free)
    engine.placeOrder({
      userId: 'long_cross',
      symbol: 'ETHUSDT',
      marketType: 'futures',
      side: 'buy',
      type: 'limit',
      qty: 0.5,
      price: 3_000,
      marginMode: 'cross',
      leverage: 20,
    });

    // Drop mark price to 2,800 (-200 per ETH):
    // long_iso equity = 150 - 200 = -50 (deficit -> insurance fund is 0 -> triggers ADL!)
    // long_cross equity = 75 + ~22 - 100 < maintenanceMargin (liquidated too)
    // First check ADL ranking at 2,920 before liquidation
    engine.updateMarkPrice('ETHUSDT', 2_920);
    const candidates = engine.getAdlCandidates('ETHUSDT', 'short');
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].userId, 'short_high');
    assert.equal(candidates[0].rank, 1);
    assert.equal(candidates[1].userId, 'short_low');
    assert.ok(candidates[0].adlScore > candidates[1].adlScore);
    const expectedAdl0 =
      Math.round(candidates[0].pnlPct * candidates[0].effectiveLeverage * 1e6) / 1e6;
    assert.ok(Math.abs(candidates[0].adlScore - expectedAdl0) <= 1e-4);

    // Now drop to 2,800 to trigger isolated & cross liquidations + ADL
    const liqRes = engine.updateMarkPrice('ETHUSDT', 2_800);
    assert.equal(liqRes.liquidations.length, 2);
    const isoLiq = liqRes.liquidations.find((l) => l.userId === 'long_iso');
    const crossLiq = liqRes.liquidations.find((l) => l.userId === 'long_cross');
    assert.ok(isoLiq);
    assert.ok(crossLiq);
    assert.equal(isoLiq.marginMode, 'isolated');
    assert.equal(crossLiq.marginMode, 'cross');
    assert.equal(isoLiq.adlTriggered, true);
    assert.ok(isoLiq.adlMatches.length >= 1);
    assert.equal(isoLiq.adlMatches[0].counterpartyUserId, 'short_high');
    assert.equal(engine.listUserPositions('long_iso').length, 0);
    assert.equal(engine.listUserPositions('long_cross').length, 0);
  });
});

describe('P2pEscrowService', () => {
  it('locks escrow, accepts proof, settles on release, and resolves disputes & expiries', () => {
    const p2p = createP2pEscrowService({ orderTtlMs: 60_000 });
    const t0 = 1_700_000_000_000;

    // 1. Create order -> locks seller crypto in escrow
    const offerBefore = p2p.getOffer('p2p_offer_inr_1')!;
    const sellerBalBefore = p2p.getBalance(offerBefore.sellerUserId, 'USDT');
    const order = p2p.createOrder({
      offerId: 'p2p_offer_inr_1',
      buyerUserId: 'buyer_1',
      fiatAmount: 8435,
      paymentMethod: 'UPI',
      nowMs: t0,
    });
    assert.equal(order.state, 'awaiting_payment');
    assert.equal(order.escrowLocked, true);
    assert.equal(order.cryptoAmount, 100);

    const sellerBalLocked = p2p.getBalance(offerBefore.sellerUserId, 'USDT');
    assert.equal(sellerBalLocked.escrowLocked, 100);
    assert.equal(sellerBalLocked.available, sellerBalBefore.available - 100);

    // 2. Submit proof -> paid_escrow_locked
    const proved = p2p.submitPaymentProof({
      orderId: order.id,
      buyerUserId: 'buyer_1',
      utr: 'UTR429018273645',
      nowMs: t0 + 5_000,
    });
    assert.equal(proved.state, 'paid_escrow_locked');
    assert.equal(proved.paymentProof?.utr, 'UTR429018273645');

    // 3. Release -> buyer credited netBuyerCrypto & fee collected
    const released = p2p.releaseEscrow({
      orderId: order.id,
      actorUserId: offerBefore.sellerUserId,
      nowMs: t0 + 10_000,
    });
    assert.equal(released.state, 'released');
    assert.equal(released.escrowLocked, false);
    assert.equal(p2p.getBalance('buyer_1', 'USDT').available, order.netBuyerCrypto);
    assert.equal(p2p.getPlatformFeeBalance('USDT'), order.escrowFeeCrypto);

    // 4. Dispute arbitration: release_to_buyer
    const ord2 = p2p.createOrder({
      offerId: 'p2p_offer_inr_1',
      buyerUserId: 'buyer_2',
      fiatAmount: 8435,
      paymentMethod: 'UPI',
      nowMs: t0 + 20_000,
    });
    p2p.submitPaymentProof({
      orderId: ord2.id,
      buyerUserId: 'buyer_2',
      utr: 'UTR9988776655',
      nowMs: t0 + 21_000,
    });
    const dsp1 = p2p.openDispute({
      orderId: ord2.id,
      openedBy: 'buyer_2',
      reason: 'Seller unresponsive',
      nowMs: t0 + 22_000,
    });
    assert.equal(dsp1.order.state, 'disputed');
    const res1 = p2p.resolveDispute({
      disputeId: dsp1.dispute.id,
      arbiterId: 'admin_1',
      resolution: 'release_to_buyer',
      nowMs: t0 + 23_000,
    });
    assert.equal(res1.order.state, 'released');
    assert.equal(p2p.getBalance('buyer_2', 'USDT').available, ord2.netBuyerCrypto);

    // 5. Dispute arbitration: refund_seller
    const ord3 = p2p.createOrder({
      offerId: 'p2p_offer_inr_1',
      buyerUserId: 'buyer_3',
      fiatAmount: 8435,
      paymentMethod: 'UPI',
      nowMs: t0 + 30_000,
    });
    const sellerAvailDuringOrd3 = p2p.getBalance(offerBefore.sellerUserId, 'USDT').available;
    const dsp2 = p2p.openDispute({
      orderId: ord3.id,
      openedBy: offerBefore.sellerUserId,
      reason: 'Fake UTR',
      nowMs: t0 + 31_000,
    });
    const res2 = p2p.resolveDispute({
      disputeId: dsp2.dispute.id,
      arbiterId: 'admin_1',
      resolution: 'refund_seller',
      nowMs: t0 + 32_000,
    });
    assert.equal(res2.order.state, 'canceled');
    assert.equal(res2.order.escrowLocked, false);
    assert.equal(
      p2p.getBalance(offerBefore.sellerUserId, 'USDT').available,
      sellerAvailDuringOrd3 + 100,
    );

    // 6. Expired sweep
    const ord4 = p2p.createOrder({
      offerId: 'p2p_offer_inr_1',
      buyerUserId: 'buyer_4',
      fiatAmount: 8435,
      paymentMethod: 'UPI',
      nowMs: t0 + 40_000,
    });
    const expired = p2p.cancelExpiredOrders(t0 + 40_000 + 60_001);
    assert.equal(expired.length, 1);
    assert.equal(expired[0].id, ord4.id);
    assert.equal(expired[0].state, 'expired');
    assert.equal(expired[0].escrowLocked, false);
  });
});

describe('CoinanceServer HTTP integration', () => {
  let tmpDir: string;
  let server: ReturnType<typeof createCoinanceServer>;
  let baseUrl = '';

  after(async () => {
    await server?.stop();
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves health, market gateway endpoints, auth/orders/p2p JSON APIs, and static SPA fallback', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'coinance-dist-'));
    await fs.writeFile(
      path.join(tmpDir, 'index.html'),
      '<!doctype html><html><body>Coinance SPA</body></html>',
      'utf8',
    );

    server = createCoinanceServer({
      port: 0,
      host: '127.0.0.1',
      upstreamEnabled: false,
      staticDir: tmpDir,
      jwtSecret: 'integration-test-jwt-secret-key',
    });

    const started = await server.start();
    baseUrl = started.url;
    assert.ok(started.port > 0);

    // Gateway endpoints
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean; service: string };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.service, 'coinance-gateway');

    const instRes = await fetch(`${baseUrl}/api/v1/instruments`);
    assert.equal(instRes.status, 200);
    const instJson = (await instRes.json()) as {
      count: number;
      instruments: Array<{ symbol: string }>;
    };
    assert.ok(instJson.count >= 10);
    assert.ok(instJson.instruments.some((i) => i.symbol === 'BTCUSDT'));

    const depthRes = await fetch(`${baseUrl}/api/v1/depth?symbol=BTCUSDT&limit=5`);
    assert.equal(depthRes.status, 200);
    const depthJson = (await depthRes.json()) as {
      symbol: string;
      bids: unknown[];
      asks: unknown[];
    };
    assert.equal(depthJson.symbol, 'BTCUSDT');
    assert.equal(depthJson.bids.length, 5);
    assert.equal(depthJson.asks.length, 5);

    // Auth OTP + Register + Login + Refresh
    const otpRes = await fetch(`${baseUrl}/api/v1/auth/otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'email', target: 'api@coinance.io' }),
    });
    assert.equal(otpRes.status, 200);
    const otpBody = (await otpRes.json()) as { ok: boolean; code?: string };
    assert.equal(otpBody.ok, true);
    assert.ok(otpBody.code);

    const user = server.auth.registerUser({
      email: 'api@coinance.io',
      password: 'Password!2026',
      kycTier: 2,
    });
    server.engine.creditBalance(user.id, 'USDT', 25_000);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'api@coinance.io', password: 'Password!2026' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /coinance_refresh=/);
    assert.match(setCookie, /\bHttpOnly\b/);
    const loginJson = (await loginRes.json()) as {
      accessToken: string;
      refreshToken: string;
    };

    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: loginJson.refreshToken }),
    });
    assert.equal(refreshRes.status, 200);
    const refreshJson = (await refreshRes.json()) as { accessToken: string };
    assert.ok(refreshJson.accessToken);

    // Orders with Idempotency-Key + Positions
    const orderRes1 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${refreshJson.accessToken}`,
        'Idempotency-Key': 'http-idem-1',
      },
      body: JSON.stringify({
        symbol: 'BTCUSDT',
        marketType: 'spot',
        side: 'buy',
        type: 'limit',
        qty: 0.05,
        price: 95_000,
      }),
    });
    assert.equal(orderRes1.status, 201);
    const ordJson1 = (await orderRes1.json()) as { order: { id: string } };

    const orderRes2 = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${refreshJson.accessToken}`,
        'Idempotency-Key': 'http-idem-1',
      },
      body: JSON.stringify({
        symbol: 'BTCUSDT',
        marketType: 'spot',
        side: 'buy',
        type: 'limit',
        qty: 0.05,
        price: 95_000,
      }),
    });
    assert.equal(orderRes2.status, 201);
    const ordJson2 = (await orderRes2.json()) as { order: { id: string } };
    assert.equal(ordJson2.order.id, ordJson1.order.id);

    const posRes = await fetch(`${baseUrl}/api/v1/positions`, {
      headers: { Authorization: `Bearer ${refreshJson.accessToken}` },
    });
    assert.equal(posRes.status, 200);

    // P2P offers & orders
    const p2pOffersRes = await fetch(`${baseUrl}/api/v1/p2p/offers?fiat=INR`);
    assert.equal(p2pOffersRes.status, 200);
    const offersJson = (await p2pOffersRes.json()) as {
      offers: Array<{ id: string }>;
    };
    assert.ok(offersJson.offers.length >= 2);

    const p2pOrderRes = await fetch(`${baseUrl}/api/v1/p2p/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${refreshJson.accessToken}`,
      },
      body: JSON.stringify({
        offerId: offersJson.offers[0].id,
        fiatAmount: 8435,
        paymentMethod: 'UPI',
      }),
    });
    assert.equal(p2pOrderRes.status, 201);

    // SPA fallback
    const spaRes = await fetch(`${baseUrl}/trade/BTC-USDT`);
    assert.equal(spaRes.status, 200);
    const spaText = await spaRes.text();
    assert.match(spaText, /Coinance SPA/);
  });
});
