import fs from 'node:fs/promises';
import http from 'node:http';
import type net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { URL, pathToFileURL } from 'node:url';
import {
  AuthService,
  clearHttpOnlyCookie,
  createAuthService,
  formatHttpOnlyCookie,
} from './auth/jwtService.ts';
import {
  createMarketGateway,
  type MarketGateway,
} from './market/marketGateway.ts';
import { LocalPubSub, createPubSub } from './market/redisPubSub.ts';
import {
  P2pEscrowService,
  createP2pEscrowService,
} from './p2p/p2pEscrowService.ts';
import {
  ExchangeEngine,
  createExchangeEngine,
} from './trading/matchingRiskEngine.ts';
import type {
  MarginMode,
  MarketKind,
  OrderInput,
  OrderSide,
  OrderType,
  OtpChannel,
  P2pAsset,
  P2pFiat,
  P2pPaymentMethod,
  PubSubAdapter,
  PubSubHandler,
  TimeInForce,
  UserRecord,
} from './types.ts';

export interface CoinanceServerOptions {
  port?: number;
  host?: string;
  redisUrl?: string;
  upstreamEnabled?: boolean;
  staticDir?: string;
  tickIntervalMs?: number;
  jwtSecret?: string;
  corsOrigin?: string;
}

export interface ServerStartInfo {
  port: number;
  host: string;
  url: string;
  wsUrl: string;
}

export interface CoinanceServer {
  auth: AuthService;
  engine: ExchangeEngine;
  p2p: P2pEscrowService;
  gateway: MarketGateway;
  pubsub: PubSubAdapter;
  httpServer: http.Server;
  start(): Promise<ServerStartInfo>;
  stop(): Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.wasm': 'application/wasm',
  '.apk': 'application/vnd.android.package-archive',
  '.ipa': 'application/octet-stream',
};

const MAX_JSON_BODY_BYTES = 1024 * 1024;

class DelegatingPubSub implements PubSubAdapter {
  private inner: PubSubAdapter = new LocalPubSub();

  get mode(): 'redis' | 'memory' {
    return this.inner.mode;
  }

  async swap(next: PubSubAdapter): Promise<void> {
    if (this.inner !== next) {
      await this.inner.close().catch(() => undefined);
      this.inner = next;
    }
  }

  isConnected(): boolean {
    return this.inner.isConnected();
  }

  publish(channel: string, payload: unknown): Promise<number> {
    return this.inner.publish(channel, payload);
  }

  subscribe(channel: string, handler: PubSubHandler): Promise<() => Promise<void>> {
    return this.inner.subscribe(channel, handler);
  }

  unsubscribe(channel: string, handler?: PubSubHandler): Promise<void> {
    return this.inner.unsubscribe(channel, handler);
  }

  close(): Promise<void> {
    return this.inner.close();
  }
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: unknown,
  cookies?: string[],
): void {
  const body = JSON.stringify(payload);
  const headers: http.OutgoingHttpHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (cookies && cookies.length > 0) {
    headers['Set-Cookie'] = cookies;
  }
  res.writeHead(status, headers);
  res.end(body);
}

async function readJsonBody(
  req: http.IncomingMessage,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Request body exceeds 1MB limit' };
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return { ok: true, data: {} };
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return { ok: true, data: {} };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'JSON body must be an object' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body' };
  }
}

function parseCookies(req: http.IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role,
    kycTier: user.kycTier,
    kycStatus: user.kycStatus,
    frozen: user.frozen,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isSecureRequest(req: http.IncomingMessage): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
  return process.env.NODE_ENV === 'production' || proto === 'https';
}

function headerString(val: string | string[] | undefined): string | undefined {
  if (typeof val === 'string') return val.trim() || undefined;
  if (Array.isArray(val) && val.length > 0) return val[0]?.trim() || undefined;
  return undefined;
}

async function tryServeStatic(
  staticDir: string,
  pathname: string,
  method: string,
  res: http.ServerResponse,
): Promise<boolean> {
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Malformed URL path' });
    return true;
  }

  const rootDir = path.resolve(staticDir);
  const relativePath = decodedPath.replace(/^\/+/, '');
  let candidate = path.resolve(rootDir, relativePath);

  if (candidate !== rootDir && !candidate.startsWith(`${rootDir}${path.sep}`)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return true;
  }

  const serveFile = async (filePath: string): Promise<boolean> => {
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) return false;
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] ?? 'application/octet-stream';
      const cacheControl =
        ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Cache-Control': cacheControl,
      });
      if (method === 'HEAD') {
        res.end();
        return true;
      }
      const data = await fs.readFile(filePath);
      res.end(data);
      return true;
    } catch {
      return false;
    }
  };

  try {
    const stat = await fs.stat(candidate);
    if (stat.isDirectory()) {
      candidate = path.join(candidate, 'index.html');
    }
  } catch {
    // Missing direct file; fall through to SPA index.html fallback below
  }

  if (await serveFile(candidate)) {
    return true;
  }

  const spaIndex = path.join(rootDir, 'index.html');
  return serveFile(spaIndex);
}

export function createCoinanceServer(
  options: CoinanceServerOptions = {},
): CoinanceServer {
  const configuredHost = options.host ?? process.env.HOST ?? '0.0.0.0';
  const configuredPort = options.port ?? Number(process.env.PORT ?? 8080);
  const port = Number.isFinite(configuredPort) ? configuredPort : 8080;
  const redisUrl = options.redisUrl ?? process.env.REDIS_URL;
  const staticDir = options.staticDir ?? (process.env.STATIC_DIR || undefined);
  const corsOrigin = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';

  const pubsubDelegate = new DelegatingPubSub();
  const auth = createAuthService({ jwtSecret: options.jwtSecret });
  const engine = createExchangeEngine();
  const p2p = createP2pEscrowService();
  const gateway = createMarketGateway({
    pubsub: pubsubDelegate,
    upstreamEnabled: options.upstreamEnabled ?? false,
    tickIntervalMs: options.tickIntervalMs,
  });

  function requireAuth(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): { userId: string } | null {
    const authHeader = headerString(req.headers.authorization);
    const bearer =
      authHeader && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const cookies = parseCookies(req);
    const token = bearer ?? cookies.coinance_access;
    if (!token) {
      sendJson(res, 401, { ok: false, error: 'Missing access token' });
      return null;
    }
    const verified = auth.verifyAccessToken(token);
    if (!verified.valid || !verified.payload) {
      sendJson(res, 401, {
        ok: false,
        error: verified.error ?? 'Invalid or expired access token',
      });
      return null;
    }
    return { userId: verified.payload.sub };
  }

  function applyCorsHeaders(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): void {
    const origin = headerString(req.headers.origin);
    if (corsOrigin === '*') {
      res.setHeader('Access-Control-Allow-Origin', origin ?? '*');
    } else {
      res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    }
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, DELETE, OPTIONS',
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Idempotency-Key',
    );
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  async function handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    applyCorsHeaders(req, res);

    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (await gateway.handleHttp(req, res)) {
      return;
    }

    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    // -------------------------------------------------------------------------
    // Auth Routes
    // -------------------------------------------------------------------------
    if (method === 'POST' && pathname === '/api/v1/auth/otp') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { ok: false, error: parsed.error });
        return;
      }
      const target =
        typeof parsed.data.target === 'string' ? parsed.data.target : '';
      const channel: OtpChannel =
        parsed.data.channel === 'phone' || parsed.data.channel === 'email'
          ? parsed.data.channel
          : target.includes('@')
            ? 'email'
            : 'phone';
      const code =
        typeof parsed.data.code === 'string' ? parsed.data.code : undefined;

      if (code !== undefined || parsed.data.action === 'verify') {
        const verified = auth.verifyOtp(channel, target, code ?? '');
        sendJson(res, verified.ok ? 200 : 400, verified);
        return;
      }

      const generated = auth.generateOtp(channel, target);
      if (!generated.ok) {
        const status = generated.rateLimit.reason ? 429 : 400;
        sendJson(res, status, generated);
        return;
      }

      sendJson(res, 200, {
        ok: true,
        channel,
        expiresAt: generated.expiresAt,
        rateLimit: generated.rateLimit,
        ...(process.env.NODE_ENV !== 'production' ? { code: generated.code } : {}),
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/v1/auth/register') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { ok: false, error: parsed.error });
        return;
      }
      try {
        const user = auth.registerUser({
          email: typeof parsed.data.email === 'string' ? parsed.data.email : null,
          phone: typeof parsed.data.phone === 'string' ? parsed.data.phone : null,
          password:
            typeof parsed.data.password === 'string' ? parsed.data.password : '',
          kycTier:
            typeof parsed.data.kycTier === 'number' ? parsed.data.kycTier : 1,
        });
        const tokenPair = auth.issueTokenPair(user, {
          ip: req.socket.remoteAddress,
          userAgent: headerString(req.headers['user-agent']),
        });
        const secure = isSecureRequest(req);
        const cookies = [
          formatHttpOnlyCookie('coinance_refresh', tokenPair.refreshToken, {
            maxAgeSec: tokenPair.refreshExpiresInSec,
            secure,
            sameSite: 'Lax',
          }),
        ];
        sendJson(res, 201, { ok: true, user: sanitizeUser(user), ...tokenPair }, cookies);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : 'Registration failed',
        });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/v1/auth/login') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { ok: false, error: parsed.error });
        return;
      }
      const identifier =
        (typeof parsed.data.identifier === 'string' && parsed.data.identifier) ||
        (typeof parsed.data.email === 'string' && parsed.data.email) ||
        (typeof parsed.data.phone === 'string' && parsed.data.phone) ||
        '';
      const password =
        typeof parsed.data.password === 'string' ? parsed.data.password : '';

      if (!identifier || !password) {
        sendJson(res, 400, {
          ok: false,
          error: 'Identifier and password are required',
        });
        return;
      }

      const user = auth.authenticateUser(identifier, password);
      if (!user) {
        sendJson(res, 401, { ok: false, error: 'Invalid credentials' });
        return;
      }

      const tokenPair = auth.issueTokenPair(user, {
        deviceName:
          typeof parsed.data.deviceName === 'string'
            ? parsed.data.deviceName
            : undefined,
        ip: req.socket.remoteAddress,
        userAgent: headerString(req.headers['user-agent']),
      });

      const secure = isSecureRequest(req);
      const cookies = [
        formatHttpOnlyCookie('coinance_refresh', tokenPair.refreshToken, {
          maxAgeSec: tokenPair.refreshExpiresInSec,
          secure,
          sameSite: 'Lax',
        }),
      ];

      sendJson(
        res,
        200,
        { ok: true, user: sanitizeUser(user), ...tokenPair },
        cookies,
      );
      return;
    }

    if (method === 'POST' && pathname === '/api/v1/auth/refresh') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { ok: false, error: parsed.error });
        return;
      }
      const cookies = parseCookies(req);
      const refreshToken =
        (typeof parsed.data.refreshToken === 'string'
          ? parsed.data.refreshToken
          : undefined) ?? cookies.coinance_refresh;

      if (!refreshToken) {
        sendJson(res, 401, { ok: false, error: 'Missing refresh token' });
        return;
      }

      const rotated = auth.rotateRefreshToken(refreshToken, {
        ip: req.socket.remoteAddress,
        userAgent: headerString(req.headers['user-agent']),
      });
      const secure = isSecureRequest(req);

      if (!rotated.ok || !rotated.tokenPair) {
        const clearCookies = rotated.reuseDetected
          ? [clearHttpOnlyCookie('coinance_refresh', { secure, sameSite: 'Lax' })]
          : undefined;
        sendJson(
          res,
          401,
          {
            ok: false,
            error: rotated.error ?? 'Refresh failed',
            reuseDetected: Boolean(rotated.reuseDetected),
          },
          clearCookies,
        );
        return;
      }

      const nextCookies = [
        formatHttpOnlyCookie(
          'coinance_refresh',
          rotated.tokenPair.refreshToken,
          {
            maxAgeSec: rotated.tokenPair.refreshExpiresInSec,
            secure,
            sameSite: 'Lax',
          },
        ),
      ];

      sendJson(
        res,
        200,
        {
          ok: true,
          user: rotated.user ? sanitizeUser(rotated.user) : undefined,
          ...rotated.tokenPair,
        },
        nextCookies,
      );
      return;
    }

    // -------------------------------------------------------------------------
    // Orders & Positions Routes
    // -------------------------------------------------------------------------
    if (pathname === '/api/v1/orders') {
      const identity = requireAuth(req, res);
      if (!identity) return;

      if (method === 'GET') {
        const orders = engine.listUserOrders(identity.userId);
        sendJson(res, 200, { ok: true, count: orders.length, orders });
        return;
      }

      if (method === 'POST') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendJson(res, parsed.status, { ok: false, error: parsed.error });
          return;
        }

        const headerIdemKey = headerString(req.headers['idempotency-key']);
        const bodyIdemKey =
          typeof parsed.data.idempotencyKey === 'string'
            ? parsed.data.idempotencyKey.trim() || undefined
            : undefined;
        const idempotencyKey = headerIdemKey ?? bodyIdemKey;

        const symbol =
          typeof parsed.data.symbol === 'string' ? parsed.data.symbol : '';
        const marketType = (
          parsed.data.marketType === 'futures' ? 'futures' : 'spot'
        ) as MarketKind;
        const side = parsed.data.side as OrderSide;
        const type = parsed.data.type as OrderType;
        const qty = Number(parsed.data.qty);

        if (
          !symbol ||
          (side !== 'buy' && side !== 'sell') ||
          !['market', 'limit', 'stop-limit', 'oco'].includes(type) ||
          !Number.isFinite(qty)
        ) {
          sendJson(res, 400, {
            ok: false,
            error: 'Invalid order payload (symbol, side, type, qty required)',
          });
          return;
        }

        const orderInput: OrderInput = {
          idempotencyKey,
          userId: identity.userId,
          symbol,
          marketType,
          side,
          type,
          qty,
          price:
            parsed.data.price !== undefined
              ? Number(parsed.data.price)
              : undefined,
          stopPrice:
            parsed.data.stopPrice !== undefined
              ? Number(parsed.data.stopPrice)
              : undefined,
          ocoStopPrice:
            parsed.data.ocoStopPrice !== undefined
              ? Number(parsed.data.ocoStopPrice)
              : undefined,
          timeInForce:
            typeof parsed.data.timeInForce === 'string'
              ? (parsed.data.timeInForce as TimeInForce)
              : undefined,
          postOnly: Boolean(parsed.data.postOnly),
          reduceOnly: Boolean(parsed.data.reduceOnly),
          marginMode:
            parsed.data.marginMode === 'isolated' ||
            parsed.data.marginMode === 'cross'
              ? (parsed.data.marginMode as MarginMode)
              : undefined,
          leverage:
            parsed.data.leverage !== undefined
              ? Number(parsed.data.leverage)
              : undefined,
          tp: parsed.data.tp !== undefined ? Number(parsed.data.tp) : undefined,
          sl: parsed.data.sl !== undefined ? Number(parsed.data.sl) : undefined,
        };

        const result = engine.placeOrder(orderInput);
        sendJson(res, result.accepted ? 201 : 422, {
          ok: result.accepted,
          ...result,
        });
        return;
      }

      if (method === 'DELETE') {
        const orderId = urlObj.searchParams.get('id') ?? '';
        if (!orderId) {
          sendJson(res, 400, { ok: false, error: 'Order id query param required' });
          return;
        }
        const cancelled = engine.cancelOrder(orderId, identity.userId);
        sendJson(res, cancelled.ok ? 200 : 400, cancelled);
        return;
      }
    }

    if (method === 'DELETE' && pathname.startsWith('/api/v1/orders/')) {
      const identity = requireAuth(req, res);
      if (!identity) return;
      const orderId = pathname.slice('/api/v1/orders/'.length);
      const cancelled = engine.cancelOrder(orderId, identity.userId);
      sendJson(res, cancelled.ok ? 200 : 400, cancelled);
      return;
    }

    if (method === 'GET' && pathname === '/api/v1/positions') {
      const identity = requireAuth(req, res);
      if (!identity) return;
      const symbolFilter = urlObj.searchParams.get('symbol')?.toUpperCase();
      const all = engine.listUserPositions(identity.userId);
      const positions = symbolFilter
        ? all.filter((p) => p.symbol === symbolFilter)
        : all;
      sendJson(res, 200, { ok: true, count: positions.length, positions });
      return;
    }

    // -------------------------------------------------------------------------
    // P2P Offers & Orders Routes
    // -------------------------------------------------------------------------
    if (pathname === '/api/v1/p2p/offers') {
      if (method === 'GET') {
        const asset = urlObj.searchParams.get('asset')?.toUpperCase() as
          | P2pAsset
          | undefined;
        const fiat = urlObj.searchParams.get('fiat')?.toUpperCase() as
          | P2pFiat
          | undefined;
        const paymentMethod = urlObj.searchParams.get('paymentMethod') as
          | P2pPaymentMethod
          | undefined;
        const offers = p2p.listOffers({
          ...(asset ? { asset } : {}),
          ...(fiat ? { fiat } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
        });
        sendJson(res, 200, { ok: true, count: offers.length, offers });
        return;
      }

      if (method === 'POST') {
        const identity = requireAuth(req, res);
        if (!identity) return;
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendJson(res, parsed.status, { ok: false, error: parsed.error });
          return;
        }
        try {
          const offer = p2p.createOffer({
            sellerUserId: identity.userId,
            merchantName:
              typeof parsed.data.merchantName === 'string'
                ? parsed.data.merchantName
                : 'Merchant',
            side: parsed.data.side === 'buy' ? 'buy' : 'sell',
            asset: (typeof parsed.data.asset === 'string'
              ? parsed.data.asset.toUpperCase()
              : 'USDT') as P2pAsset,
            fiat: (typeof parsed.data.fiat === 'string'
              ? parsed.data.fiat.toUpperCase()
              : 'INR') as P2pFiat,
            unitPrice: Number(parsed.data.unitPrice),
            availableAmount: Number(parsed.data.availableAmount),
            minFiat: Number(parsed.data.minFiat),
            maxFiat: Number(parsed.data.maxFiat),
            paymentMethods: Array.isArray(parsed.data.paymentMethods)
              ? (parsed.data.paymentMethods as P2pPaymentMethod[])
              : ['UPI'],
            handle:
              typeof parsed.data.handle === 'string' ? parsed.data.handle : '',
            terms:
              typeof parsed.data.terms === 'string' ? parsed.data.terms : '',
          });
          sendJson(res, 201, { ok: true, offer });
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to create offer',
          });
        }
        return;
      }
    }

    if (pathname === '/api/v1/p2p/orders') {
      const identity = requireAuth(req, res);
      if (!identity) return;

      if (method === 'GET') {
        const orders = p2p.listUserOrders(identity.userId);
        sendJson(res, 200, { ok: true, count: orders.length, orders });
        return;
      }

      if (method === 'POST') {
        const parsed = await readJsonBody(req);
        if (!parsed.ok) {
          sendJson(res, parsed.status, { ok: false, error: parsed.error });
          return;
        }
        try {
          const order = p2p.createOrder({
            offerId:
              typeof parsed.data.offerId === 'string' ? parsed.data.offerId : '',
            buyerUserId: identity.userId,
            fiatAmount: Number(parsed.data.fiatAmount),
            paymentMethod: (typeof parsed.data.paymentMethod === 'string'
              ? parsed.data.paymentMethod
              : 'UPI') as P2pPaymentMethod,
          });
          sendJson(res, 201, { ok: true, order });
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to create P2P order',
          });
        }
        return;
      }
    }

    if (method === 'POST' && pathname.startsWith('/api/v1/p2p/orders/')) {
      const identity = requireAuth(req, res);
      if (!identity) return;
      const sub = pathname.slice('/api/v1/p2p/orders/'.length);
      const [orderId, action] = sub.split('/');
      if (!orderId || !action) {
        sendJson(res, 404, { ok: false, error: 'Not found' });
        return;
      }
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { ok: false, error: parsed.error });
        return;
      }
      try {
        if (action === 'proof') {
          const order = p2p.submitPaymentProof({
            orderId,
            buyerUserId: identity.userId,
            utr: typeof parsed.data.utr === 'string' ? parsed.data.utr : '',
            method:
              typeof parsed.data.method === 'string'
                ? (parsed.data.method as P2pPaymentMethod)
                : undefined,
          });
          sendJson(res, 200, { ok: true, order });
          return;
        }
        if (action === 'release') {
          const order = p2p.releaseEscrow({
            orderId,
            actorUserId: identity.userId,
          });
          sendJson(res, 200, { ok: true, order });
          return;
        }
        if (action === 'cancel') {
          const order = p2p.cancelOrder(orderId, identity.userId);
          sendJson(res, 200, { ok: true, order });
          return;
        }
        if (action === 'dispute') {
          const result = p2p.openDispute({
            orderId,
            openedBy: identity.userId,
            reason:
              typeof parsed.data.reason === 'string' ? parsed.data.reason : '',
            notes:
              typeof parsed.data.notes === 'string' ? parsed.data.notes : undefined,
          });
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : 'P2P order action failed',
        });
        return;
      }
    }

    // -------------------------------------------------------------------------
    // API 404 vs Static SPA Fallback
    // -------------------------------------------------------------------------
    if (pathname.startsWith('/api/') || pathname === '/healthz') {
      sendJson(res, 404, { ok: false, error: `Route not found: ${method} ${pathname}` });
      return;
    }

    if (staticDir) {
      const served = await tryServeStatic(staticDir, pathname, method, res);
      if (served) return;
    }

    sendJson(res, 404, { ok: false, error: `Not found: ${method} ${pathname}` });
  }

  const httpServer = http.createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        });
      } else {
        res.end();
      }
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    gateway.handleUpgrade(req, socket as net.Socket, head);
  });

  let started = false;

  async function start(): Promise<ServerStartInfo> {
    if (!started) {
      const resolvedPubSub = await createPubSub(redisUrl);
      await pubsubDelegate.swap(resolvedPubSub);
      gateway.start();
      started = true;
    }

    if (!httpServer.listening) {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: Error) => {
          httpServer.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          httpServer.off('error', onError);
          resolve();
        };
        httpServer.once('error', onError);
        httpServer.once('listening', onListening);
        httpServer.listen(port, configuredHost);
      });
    }

    const addr = httpServer.address();
    const actualPort =
      addr && typeof addr === 'object' ? addr.port : port;
    const connectHost =
      configuredHost === '0.0.0.0' || configuredHost === '::'
        ? '127.0.0.1'
        : configuredHost;

    return {
      port: actualPort,
      host: configuredHost,
      url: `http://${connectHost}:${actualPort}`,
      wsUrl: `ws://${connectHost}:${actualPort}/ws`,
    };
  }

  async function stop(): Promise<void> {
    started = false;
    await gateway.stop();

    if (httpServer.listening) {
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }

    await pubsubDelegate.close();
  }

  return {
    auth,
    engine,
    p2p,
    gateway,
    pubsub: pubsubDelegate,
    httpServer,
    start,
    stop,
  };
}

const entryArg = process.argv[1];
const isMain =
  typeof entryArg === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(entryArg)).href;

if (isMain) {
  const server = createCoinanceServer();
  const info = await server.start();
  console.log(
    `Coinance server listening on ${info.url} (ws: ${info.wsUrl}, pubsub: ${server.pubsub.mode})`,
  );

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}; shutting down Coinance server...`);
    await server.stop();
    process.exit(0);
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}
