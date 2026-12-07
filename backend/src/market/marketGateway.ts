import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import type http from 'node:http';
import type net from 'node:net';
import process from 'node:process';
import { URL } from 'node:url';
import type {
  DepthDelta,
  InstrumentSpec,
  KlineTick,
  MarketTick,
  PubSubAdapter,
} from '../types.ts';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export const GATEWAY_INSTRUMENTS: InstrumentSpec[] = [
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
    maintenanceMarginRate: 0.005,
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
    maintenanceMarginRate: 0.005,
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
    maintenanceMarginRate: 0.005,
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
    maintenanceMarginRate: 0.005,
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
    maintenanceMarginRate: 0.005,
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
    maintenanceMarginRate: 0.005,
    referencePrice: 0.3821,
    fundingRate: 0.00011,
  },
  {
    symbol: 'SUIUSDT',
    base: 'SUI',
    quote: 'USDT',
    name: 'Sui',
    category: 'Crypto Minor',
    assetClass: 'crypto',
    tickSize: 0.001,
    lotSize: 1,
    minNotional: 10,
    maxLeverage: 75,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: 0.005,
    referencePrice: 3.42,
    fundingRate: 0.00012,
  },
  {
    symbol: 'PEPEUSDT',
    base: 'PEPE',
    quote: 'USDT',
    name: 'Pepe',
    category: 'Crypto Minor',
    assetClass: 'crypto',
    tickSize: 0.00000001,
    lotSize: 10000,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0008,
    takerFee: 0.001,
    maintenanceMarginRate: 0.005,
    referencePrice: 0.00002184,
    fundingRate: 0.00014,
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
    maintenanceMarginRate: 0.005,
    referencePrice: 2654.8,
    fundingRate: 0.00008,
  },
  {
    symbol: 'XAGUSD',
    base: 'XAG',
    quote: 'USD',
    name: 'Silver / US Dollar',
    category: 'Metals & Commodities',
    assetClass: 'commodity',
    tickSize: 0.001,
    lotSize: 1,
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0003,
    takerFee: 0.0005,
    maintenanceMarginRate: 0.005,
    referencePrice: 31.45,
    fundingRate: 0.00008,
  },
  {
    symbol: 'WTIUSD',
    base: 'WTI',
    quote: 'USD',
    name: 'WTI Crude Oil',
    category: 'Metals & Commodities',
    assetClass: 'commodity',
    tickSize: 0.01,
    lotSize: 1,
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0003,
    takerFee: 0.0005,
    maintenanceMarginRate: 0.005,
    referencePrice: 70.85,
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
    maintenanceMarginRate: 0.005,
    referencePrice: 1.0842,
    fundingRate: 0.00004,
  },
  {
    symbol: 'GBPUSD',
    base: 'GBP',
    quote: 'USD',
    name: 'British Pound / US Dollar',
    category: 'Forex',
    assetClass: 'forex',
    tickSize: 0.0001,
    lotSize: 1000,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0001,
    takerFee: 0.0002,
    maintenanceMarginRate: 0.005,
    referencePrice: 1.2735,
    fundingRate: 0.00004,
  },
  {
    symbol: 'USDJPY',
    base: 'USD',
    quote: 'JPY',
    name: 'US Dollar / Japanese Yen',
    category: 'Forex',
    assetClass: 'forex',
    tickSize: 0.01,
    lotSize: 1000,
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0001,
    takerFee: 0.0002,
    maintenanceMarginRate: 0.005,
    referencePrice: 149.85,
    fundingRate: 0.00005,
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
    maintenanceMarginRate: 0.005,
    referencePrice: 84.42,
    fundingRate: 0.00005,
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
    maintenanceMarginRate: 0.005,
    referencePrice: 2656.2,
    fundingRate: 0.0001,
  },
];

export interface DecodedWsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

export function computeWebSocketAccept(key: string): string {
  return crypto
    .createHash('sha1')
    .update(`${key.trim()}${WS_MAGIC_GUID}`)
    .digest('base64');
}

export function encodeWsFrame(opcode: number, payloadInput: Buffer | string): Buffer {
  const payload =
    typeof payloadInput === 'string'
      ? Buffer.from(payloadInput, 'utf8')
      : payloadInput;
  const len = payload.length;
  const firstByte = 0x80 | (opcode & 0x0f);

  let header: Buffer;
  if (len <= 125) {
    header = Buffer.allocUnsafe(2);
    header[0] = firstByte;
    header[1] = len;
  } else if (len <= 65535) {
    header = Buffer.allocUnsafe(4);
    header[0] = firstByte;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = firstByte;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

export function encodeWsCloseFrame(code = 1000, reason = ''): Buffer {
  const reasonBuf = Buffer.from(reason, 'utf8');
  const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  return encodeWsFrame(0x08, payload);
}

export function decodeWsFrames(buffer: Buffer): {
  frames: DecodedWsFrame[];
  remaining: Buffer;
} {
  const frames: DecodedWsFrame[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerSize = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerSize = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(offset + 2);
      if (bigLen > BigInt(16 * 1024 * 1024)) {
        throw new Error('WebSocket frame exceeds 16MB limit');
      }
      payloadLen = Number(bigLen);
      headerSize = 10;
    }

    const maskSize = masked ? 4 : 0;
    const totalLen = headerSize + maskSize + payloadLen;
    if (offset + totalLen > buffer.length) break;

    const payloadStart = offset + headerSize + maskSize;
    const payload = Buffer.allocUnsafe(payloadLen);
    if (masked) {
      const maskOffset = offset + headerSize;
      for (let i = 0; i < payloadLen; i += 1) {
        payload[i] = buffer[payloadStart + i] ^ buffer[maskOffset + (i & 3)];
      }
    } else {
      buffer.copy(payload, 0, payloadStart, payloadStart + payloadLen);
    }

    frames.push({ fin, opcode, payload });
    offset += totalLen;
  }

  return {
    frames,
    remaining: offset === 0 ? buffer : buffer.subarray(offset),
  };
}

interface ParsedStreamRef {
  raw: string;
  channel: string;
  symbol: string;
  kind: 'ticker' | 'depth' | 'trade' | 'kline';
  interval?: string;
}

export function parseStreamParam(raw: string): ParsedStreamRef | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed === '!ticker@arr') {
    return {
      raw: trimmed,
      channel: 'md:ticker:ALL',
      symbol: 'ALL',
      kind: 'ticker',
    };
  }

  // Format 1: btcusdt@ticker | btcusdt@depth@100ms | btcusdt@trade | btcusdt@kline_1m
  if (trimmed.includes('@')) {
    const atParts = trimmed.split('@');
    const symbol = atParts[0].toUpperCase();
    const kindPart = (atParts[1] ?? '').toLowerCase();
    if (!symbol) return null;

    if (kindPart === 'ticker') {
      return {
        raw: trimmed,
        channel: `md:ticker:${symbol}`,
        symbol,
        kind: 'ticker',
      };
    }
    if (kindPart === 'depth' || kindPart === 'depth20') {
      return {
        raw: trimmed,
        channel: `md:depth:${symbol}`,
        symbol,
        kind: 'depth',
      };
    }
    if (kindPart === 'trade') {
      return {
        raw: trimmed,
        channel: `md:trade:${symbol}`,
        symbol,
        kind: 'trade',
      };
    }
    if (kindPart.startsWith('kline_')) {
      const interval = kindPart.slice('kline_'.length) || '1m';
      return {
        raw: trimmed,
        channel: `md:kline:${symbol}:${interval}`,
        symbol,
        kind: 'kline',
        interval,
      };
    }
  }

  // Format 2: ticker:BTCUSDT | depth@100ms:BTCUSDT | trade:BTCUSDT | kline_1m:BTCUSDT
  if (trimmed.includes(':')) {
    const [prefix, symPart] = trimmed.split(':');
    const symbol = (symPart ?? '').toUpperCase();
    const lowerPrefix = prefix.toLowerCase();
    if (!symbol) return null;
    if (lowerPrefix === 'ticker') {
      return { raw: trimmed, channel: `md:ticker:${symbol}`, symbol, kind: 'ticker' };
    }
    if (lowerPrefix.startsWith('depth')) {
      return { raw: trimmed, channel: `md:depth:${symbol}`, symbol, kind: 'depth' };
    }
    if (lowerPrefix === 'trade') {
      return { raw: trimmed, channel: `md:trade:${symbol}`, symbol, kind: 'trade' };
    }
    if (lowerPrefix.startsWith('kline')) {
      const interval = lowerPrefix.split('_')[1] ?? '1m';
      return {
        raw: trimmed,
        channel: `md:kline:${symbol}:${interval}`,
        symbol,
        kind: 'kline',
        interval,
      };
    }
  }

  return null;
}

interface WsClient {
  id: string;
  socket: net.Socket;
  buffer: Buffer;
  fragmentOpcode: number | null;
  fragmentChunks: Buffer[];
  subscriptions: Map<string, string>; // channel -> client-requested stream name
  lastPongAt: number;
  closed: boolean;
}

interface SymbolMarketState {
  spec: InstrumentSpec;
  price: number;
  prevPrice: number;
  open24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  seqId: number;
  bids: Array<[string, string]>;
  asks: Array<[string, string]>;
  stepCounter: number;
}

export interface MarketGatewayOptions {
  pubsub: PubSubAdapter;
  upstreamEnabled?: boolean;
  tickIntervalMs?: number;
  pingIntervalMs?: number;
  instruments?: InstrumentSpec[];
}

export interface MarketGateway {
  handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean>;
  handleUpgrade(req: http.IncomingMessage, socket: net.Socket, head: Buffer): void;
  start(): void;
  stop(): Promise<void>;
  stepSyntheticMarket(symbols?: string[]): Promise<void>;
  getDepthSnapshot(
    symbol: string,
    limit?: number,
  ): {
    symbol: string;
    lastUpdateId: number;
    bids: Array<[string, string]>;
    asks: Array<[string, string]>;
    timestamp: number;
  } | null;
  getClientCount(): number;
  getSubscriptionCount(): number;
}

function priceDecimals(tickSize: number): number {
  if (tickSize >= 1) return 0;
  const str = tickSize.toString();
  if (str.includes('e-')) {
    return Number(str.split('e-')[1]) || 8;
  }
  const parts = str.split('.');
  return parts[1] ? parts[1].length : 2;
}

function qtyDecimals(lotSize: number): number {
  if (lotSize >= 1) return 0;
  const str = lotSize.toString();
  if (str.includes('e-')) {
    return Number(str.split('e-')[1]) || 4;
  }
  const parts = str.split('.');
  return parts[1] ? parts[1].length : 2;
}

function deterministicStep(seed: number, step: number): number {
  const x = Math.sin(seed * 173.13 + step * 31.7) * 43758.5453;
  return x - Math.floor(x);
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export function createMarketGateway(options: MarketGatewayOptions): MarketGateway {
  const { pubsub } = options;
  const upstreamEnabled = options.upstreamEnabled ?? false;
  const tickIntervalMs = options.tickIntervalMs ?? 100;
  const pingIntervalMs = options.pingIntervalMs ?? 20_000;
  const startedAt = Date.now();

  const instruments = options.instruments ?? GATEWAY_INSTRUMENTS;
  const stateBySymbol = new Map<string, SymbolMarketState>();
  const clients = new Set<WsClient>();
  const channelSubs = new Map<
    string,
    { clients: Set<WsClient>; unsubscribe: () => Promise<void> }
  >();
  const subscribingChannels = new Map<string, Promise<void>>();

  let syntheticTimer: ReturnType<typeof setInterval> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let forexTimer: ReturnType<typeof setInterval> | null = null;
  let binanceWs: WebSocket | null = null;
  let okxWs: WebSocket | null = null;
  let stopped = false;

  for (let i = 0; i < instruments.length; i += 1) {
    const spec = instruments[i];
    const pDec = priceDecimals(spec.tickSize);
    const qDec = qtyDecimals(spec.lotSize);
    const mid = spec.referencePrice;
    const bids: Array<[string, string]> = [];
    const asks: Array<[string, string]> = [];
    for (let lvl = 1; lvl <= 20; lvl += 1) {
      const spreadOffset = spec.tickSize * lvl * 2;
      const bidPx = Math.max(spec.tickSize, mid - spreadOffset);
      const askPx = mid + spreadOffset;
      const baseQty = Math.max(spec.lotSize, spec.lotSize * (10 + ((lvl * 7) % 19)));
      bids.push([bidPx.toFixed(pDec), baseQty.toFixed(qDec)]);
      asks.push([askPx.toFixed(pDec), (baseQty * 1.05).toFixed(qDec)]);
    }

    stateBySymbol.set(spec.symbol.toUpperCase(), {
      spec,
      price: mid,
      prevPrice: mid,
      open24h: mid * 0.99,
      high24h: mid * 1.015,
      low24h: mid * 0.985,
      volume24h: 1_000_000 * (i + 1),
      seqId: 1000,
      bids,
      asks,
      stepCounter: i * 17,
    });
  }

  function broadcastToChannelClients(channel: string, rawPayload: string): void {
    const entry = channelSubs.get(channel);
    if (!entry || entry.clients.size === 0) return;

    for (const client of entry.clients) {
      if (client.closed || client.socket.destroyed) continue;
      const streamName = client.subscriptions.get(channel) ?? channel;
      const envelope = JSON.stringify({
        stream: streamName,
        data: JSON.parse(rawPayload) as unknown,
      });
      try {
        client.socket.write(encodeWsFrame(0x01, envelope));
      } catch {
        closeClient(client, 1011, 'Write error');
      }
    }
  }

  async function ensureChannelSubscription(
    channel: string,
    client: WsClient,
    streamName: string,
  ): Promise<void> {
    client.subscriptions.set(channel, streamName);
    const existing = channelSubs.get(channel);
    if (existing) {
      existing.clients.add(client);
      return;
    }

    const pending = subscribingChannels.get(channel);
    if (pending) {
      await pending;
      channelSubs.get(channel)?.clients.add(client);
      return;
    }

    const setupPromise = (async () => {
      const clientSet = new Set<WsClient>([client]);
      const unsub = await pubsub.subscribe(channel, (ch, msg) => {
        broadcastToChannelClients(ch, msg);
      });
      channelSubs.set(channel, { clients: clientSet, unsubscribe: unsub });
    })();

    subscribingChannels.set(channel, setupPromise);
    try {
      await setupPromise;
    } finally {
      subscribingChannels.delete(channel);
    }
  }

  async function removeClientChannel(client: WsClient, channel: string): Promise<void> {
    client.subscriptions.delete(channel);
    const entry = channelSubs.get(channel);
    if (!entry) return;
    entry.clients.delete(client);
    if (entry.clients.size === 0) {
      channelSubs.delete(channel);
      await entry.unsubscribe().catch(() => undefined);
    }
  }

  function closeClient(client: WsClient, code = 1000, reason = 'Normal closure'): void {
    if (client.closed) return;
    client.closed = true;
    clients.delete(client);
    for (const ch of Array.from(client.subscriptions.keys())) {
      void removeClientChannel(client, ch);
    }
    if (!client.socket.destroyed) {
      try {
        client.socket.write(encodeWsCloseFrame(code, reason));
      } catch {
        // ignore write errors during close
      }
      client.socket.end();
      client.socket.destroy();
    }
  }

  async function handleClientTextMessage(client: WsClient, text: string): Promise<void> {
    let msg: {
      method?: string;
      op?: string;
      params?: string[];
      args?: Array<string | { channel?: string; instId?: string }>;
      id?: string | number | null;
    };
    try {
      msg = JSON.parse(text) as typeof msg;
    } catch {
      if (!client.closed && !client.socket.destroyed) {
        client.socket.write(
          encodeWsFrame(0x01, JSON.stringify({ error: 'Invalid JSON payload' })),
        );
      }
      return;
    }

    const method = (msg.method ?? msg.op ?? '').toUpperCase();
    const rawParams: string[] = Array.isArray(msg.params)
      ? msg.params.filter((p): p is string => typeof p === 'string')
      : Array.isArray(msg.args)
        ? msg.args
            .map((a) =>
              typeof a === 'string'
                ? a
                : a.channel && a.instId
                  ? `${a.instId.toLowerCase()}@${a.channel}`
                  : '',
            )
            .filter(Boolean)
        : [];

    if (method === 'PING') {
      client.socket.write(
        encodeWsFrame(
          0x01,
          JSON.stringify({ result: 'pong', id: msg.id ?? null, serverTime: Date.now() }),
        ),
      );
      return;
    }

    if (method === 'SUBSCRIBE') {
      const subscribed: string[] = [];
      for (const p of rawParams) {
        const parsed = parseStreamParam(p);
        if (!parsed) continue;
        await ensureChannelSubscription(parsed.channel, client, parsed.raw);
        subscribed.push(parsed.raw);
      }
      if (!client.closed && !client.socket.destroyed) {
        client.socket.write(
          encodeWsFrame(
            0x01,
            JSON.stringify({ result: null, id: msg.id ?? null, subscribed }),
          ),
        );
      }
      return;
    }

    if (method === 'UNSUBSCRIBE') {
      const unsubscribed: string[] = [];
      for (const p of rawParams) {
        const parsed = parseStreamParam(p);
        if (!parsed) continue;
        await removeClientChannel(client, parsed.channel);
        unsubscribed.push(parsed.raw);
      }
      if (!client.closed && !client.socket.destroyed) {
        client.socket.write(
          encodeWsFrame(
            0x01,
            JSON.stringify({ result: null, id: msg.id ?? null, unsubscribed }),
          ),
        );
      }
    }
  }

  function processClientChunk(client: WsClient, chunk: Buffer): void {
    client.buffer =
      client.buffer.length === 0 ? chunk : Buffer.concat([client.buffer, chunk]);

    let decoded: { frames: DecodedWsFrame[]; remaining: Buffer };
    try {
      decoded = decodeWsFrames(client.buffer);
    } catch {
      closeClient(client, 1009, 'Frame too large');
      return;
    }
    client.buffer = decoded.remaining;

    for (const frame of decoded.frames) {
      if (frame.opcode === 0x08) {
        closeClient(client, 1000, 'Client closed');
        return;
      }
      if (frame.opcode === 0x09) {
        if (!client.closed && !client.socket.destroyed) {
          client.socket.write(encodeWsFrame(0x0a, frame.payload));
        }
        continue;
      }
      if (frame.opcode === 0x0a) {
        client.lastPongAt = Date.now();
        continue;
      }
      if (frame.opcode === 0x01 || frame.opcode === 0x02) {
        if (frame.fin) {
          void handleClientTextMessage(client, frame.payload.toString('utf8'));
        } else {
          client.fragmentOpcode = frame.opcode;
          client.fragmentChunks = [frame.payload];
        }
        continue;
      }
      if (frame.opcode === 0x00 && client.fragmentOpcode !== null) {
        client.fragmentChunks.push(frame.payload);
        if (frame.fin) {
          const full = Buffer.concat(client.fragmentChunks).toString('utf8');
          client.fragmentOpcode = null;
          client.fragmentChunks = [];
          void handleClientTextMessage(client, full);
        }
      }
    }
  }

  function handleUpgrade(
    req: http.IncomingMessage,
    socket: net.Socket,
    head: Buffer,
  ): void {
    const upgradeHeader = String(req.headers.upgrade ?? '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];
    if (upgradeHeader !== 'websocket' || typeof wsKey !== 'string' || !wsKey.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = computeWebSocketAccept(wsKey);
    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n');

    socket.setNoDelay(true);
    socket.write(responseHeaders);

    const client: WsClient = {
      id: `ws_${crypto.randomUUID()}`,
      socket,
      buffer: Buffer.alloc(0),
      fragmentOpcode: null,
      fragmentChunks: [],
      subscriptions: new Map(),
      lastPongAt: Date.now(),
      closed: false,
    };
    clients.add(client);

    socket.on('data', (data) => {
      processClientChunk(client, data);
    });
    socket.on('close', () => {
      closeClient(client, 1000, 'Socket closed');
    });
    socket.on('error', () => {
      closeClient(client, 1011, 'Socket error');
    });

    if (head && head.length > 0) {
      processClientChunk(client, head);
    }
  }

  async function publishMarketSnapshot(
    st: SymbolMarketState,
    source: MarketTick['source'],
  ): Promise<void> {
    const sym = st.spec.symbol.toUpperCase();
    const now = Date.now();
    const pDec = priceDecimals(st.spec.tickSize);
    const qDec = qtyDecimals(st.spec.lotSize);
    const bestBid = Number(st.bids[0]?.[0] ?? st.price);
    const bestAsk = Number(st.asks[0]?.[0] ?? st.price);
    const change24h = st.price - st.open24h;
    const changePct24h = st.open24h > 0 ? (change24h / st.open24h) * 100 : 0;

    const tick: MarketTick = {
      symbol: sym,
      price: Number(st.price.toFixed(pDec)),
      prevPrice: Number(st.prevPrice.toFixed(pDec)),
      bid: bestBid,
      ask: bestAsk,
      change24h: Number(change24h.toFixed(pDec)),
      changePct24h: Number(changePct24h.toFixed(4)),
      high24h: Number(st.high24h.toFixed(pDec)),
      low24h: Number(st.low24h.toFixed(pDec)),
      volume24h: Number(st.volume24h.toFixed(2)),
      source,
      timestamp: now,
    };

    const U = st.seqId + 1;
    const u = U;
    st.seqId = u;

    const delta: DepthDelta = {
      symbol: sym,
      eventTime: now,
      U,
      u,
      bids: st.bids.slice(0, 5),
      asks: st.asks.slice(0, 5),
      source: source === 'binance' || source === 'okx' ? source : 'synthetic',
    };

    const tradeSide = st.price >= st.prevPrice ? 'buy' : 'sell';
    const tradeQty = Number(
      Math.max(st.spec.lotSize, st.spec.lotSize * (1 + (st.stepCounter % 5))).toFixed(qDec),
    );
    const tradePayload = {
      e: 'trade',
      E: now,
      s: sym,
      t: u,
      p: st.price.toFixed(pDec),
      q: tradeQty.toFixed(qDec),
      m: tradeSide === 'sell',
      side: tradeSide,
    };

    const openTime = Math.floor(now / 60_000) * 60_000;
    const klinePayload: KlineTick = {
      symbol: sym,
      interval: '1m',
      openTime,
      closeTime: openTime + 60_000 - 1,
      open: Number(st.prevPrice.toFixed(pDec)),
      high: Number(Math.max(st.prevPrice, st.price).toFixed(pDec)),
      low: Number(Math.min(st.prevPrice, st.price).toFixed(pDec)),
      close: Number(st.price.toFixed(pDec)),
      volume: tradeQty,
      closed: false,
    };

    await pubsub.publish(`md:ticker:${sym}`, tick);
    await pubsub.publish(`md:ticker:ALL`, tick);
    await pubsub.publish(`md:depth:${sym}`, {
      e: 'depthUpdate',
      E: delta.eventTime,
      s: delta.symbol,
      U: delta.U,
      u: delta.u,
      b: delta.bids,
      a: delta.asks,
      source: delta.source,
    });
    await pubsub.publish(`md:trade:${sym}`, tradePayload);
    await pubsub.publish(`md:kline:${sym}:1m`, klinePayload);
  }

  async function stepSyntheticMarket(filterSymbols?: string[]): Promise<void> {
    if (stopped) return;
    const activeTargetSet = new Set<string>(filterSymbols ?? []);
    if (!filterSymbols) {
      for (const channel of channelSubs.keys()) {
        const parts = channel.split(':');
        if (parts[2] && parts[2] !== 'ALL') {
          activeTargetSet.add(parts[2]);
        }
      }
      if (activeTargetSet.size === 0 || channelSubs.has('md:ticker:ALL')) {
        activeTargetSet.add('BTCUSDT');
        activeTargetSet.add('ETHUSDT');
        activeTargetSet.add('SOLUSDT');
        activeTargetSet.add('XAUUSD');
        activeTargetSet.add('EURUSD');
      }
    }

    for (const sym of activeTargetSet) {
      const st = stateBySymbol.get(sym.toUpperCase());
      if (!st) continue;
      st.stepCounter += 1;
      const rnd = deterministicStep(st.spec.referencePrice, st.stepCounter);
      const pctMove = (rnd - 0.5) * 0.0016; // +/- 0.08%
      st.prevPrice = st.price;
      const pDec = priceDecimals(st.spec.tickSize);
      const qDec = qtyDecimals(st.spec.lotSize);
      st.price = Math.max(
        st.spec.tickSize,
        Number((st.price * (1 + pctMove)).toFixed(pDec)),
      );
      st.high24h = Math.max(st.high24h, st.price);
      st.low24h = Math.min(st.low24h, st.price);
      st.volume24h += st.price * st.spec.lotSize * 10;

      for (let lvl = 0; lvl < 20; lvl += 1) {
        const offset = st.spec.tickSize * (lvl + 1) * 2;
        const bidPx = Math.max(st.spec.tickSize, st.price - offset);
        const askPx = st.price + offset;
        const qtyBase =
          st.spec.lotSize *
          (8 + Math.floor(deterministicStep(st.stepCounter, lvl + 1) * 25));
        st.bids[lvl] = [bidPx.toFixed(pDec), qtyBase.toFixed(qDec)];
        st.asks[lvl] = [askPx.toFixed(pDec), (qtyBase * 1.03).toFixed(qDec)];
      }

      await publishMarketSnapshot(st, 'synthetic');
    }
  }

  function startUpstreamConnectors(): void {
    // 1. Binance Spot combined WS stream (with silent fallback if offline)
    if (typeof WebSocket === 'function') {
      try {
        const streams = ['btcusdt@ticker', 'ethusdt@ticker', 'solusdt@ticker'].join('/');
        const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
        binanceWs = ws;
        ws.addEventListener('message', (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as {
              data?: { s?: string; c?: string; h?: string; l?: string; q?: string };
            };
            const s = payload.data?.s?.toUpperCase();
            const c = Number(payload.data?.c);
            if (s && Number.isFinite(c) && c > 0) {
              const st = stateBySymbol.get(s);
              if (st) {
                st.prevPrice = st.price;
                st.price = c;
                st.high24h = Math.max(st.high24h, Number(payload.data?.h) || c);
                st.low24h = Math.min(st.low24h, Number(payload.data?.l) || c);
                void publishMarketSnapshot(st, 'binance');
              }
            }
          } catch {
            // ignore malformed upstream tick
          }
        });
        ws.addEventListener('error', () => {
          // graceful offline fallback handled by synthetic broadcaster
        });
      } catch {
        binanceWs = null;
      }

      // 2. OKX public WS connector for perpetual/swap feed
      try {
        const ws = new WebSocket('wss://ws.okx.com:8443/ws/v5/public');
        okxWs = ws;
        ws.addEventListener('open', () => {
          ws.send(
            JSON.stringify({
              op: 'subscribe',
              args: [{ channel: 'tickers', instId: 'BTC-USDT-SWAP' }],
            }),
          );
        });
        ws.addEventListener('message', (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as {
              data?: Array<{ instId?: string; last?: string }>;
            };
            const first = payload.data?.[0];
            if (first?.instId === 'BTC-USDT-SWAP' && first.last) {
              const px = Number(first.last);
              const st = stateBySymbol.get('BTCUSDT');
              if (st && Number.isFinite(px) && px > 0) {
                st.prevPrice = st.price;
                st.price = px;
                void publishMarketSnapshot(st, 'okx');
              }
            }
          } catch {
            // ignore malformed OKX tick
          }
        });
        ws.addEventListener('error', () => {
          // graceful offline fallback
        });
      } catch {
        okxWs = null;
      }
    }

    // 3. Forex / Metals provider adapter (Polygon / TwelveData / OANDA env hooks)
    const polygonKey = process.env.POLYGON_API_KEY;
    const twelveKey = process.env.TWELVEDATA_API_KEY;
    const oandaKey = process.env.OANDA_API_KEY;
    const oandaAccount = process.env.OANDA_ACCOUNT_ID;

    if (polygonKey || twelveKey || (oandaKey && oandaAccount)) {
      forexTimer = setInterval(() => {
        void pollForexMetalsProvider({ polygonKey, twelveKey, oandaKey, oandaAccount });
      }, 5000);
      forexTimer.unref?.();
    }
  }

  async function pollForexMetalsProvider(cfg: {
    polygonKey?: string;
    twelveKey?: string;
    oandaKey?: string;
    oandaAccount?: string;
  }): Promise<void> {
    try {
      if (cfg.twelveKey) {
        const res = await fetch(
          `https://api.twelvedata.com/price?symbol=XAU/USD,EUR/USD,USD/INR&apikey=${encodeURIComponent(cfg.twelveKey)}`,
        );
        if (res.ok) {
          const data = (await res.json()) as Record<string, { price?: string }>;
          const map: Array<[string, string]> = [
            ['XAU/USD', 'XAUUSD'],
            ['EUR/USD', 'EURUSD'],
            ['USD/INR', 'USDINR'],
          ];
          for (const [remote, local] of map) {
            const px = Number(data[remote]?.price);
            const st = stateBySymbol.get(local);
            if (st && Number.isFinite(px) && px > 0) {
              st.prevPrice = st.price;
              st.price = px;
              await publishMarketSnapshot(st, local === 'XAUUSD' ? 'metals' : 'forex');
            }
          }
        }
      } else if (cfg.oandaKey && cfg.oandaAccount) {
        const res = await fetch(
          `https://api-fxpractice.oanda.com/v3/accounts/${encodeURIComponent(cfg.oandaAccount)}/pricing?instruments=EUR_USD,XAU_USD`,
          { headers: { Authorization: `Bearer ${cfg.oandaKey}` } },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            prices?: Array<{
              instrument?: string;
              bids?: Array<{ price?: string }>;
              asks?: Array<{ price?: string }>;
            }>;
          };
          for (const item of data.prices ?? []) {
            const local =
              item.instrument === 'XAU_USD'
                ? 'XAUUSD'
                : item.instrument === 'EUR_USD'
                  ? 'EURUSD'
                  : null;
            if (!local) continue;
            const bid = Number(item.bids?.[0]?.price);
            const ask = Number(item.asks?.[0]?.price);
            const st = stateBySymbol.get(local);
            if (st && Number.isFinite(bid) && Number.isFinite(ask)) {
              st.prevPrice = st.price;
              st.price = (bid + ask) / 2;
              await publishMarketSnapshot(st, local === 'XAUUSD' ? 'metals' : 'forex');
            }
          }
        }
      } else if (cfg.polygonKey) {
        const res = await fetch(
          `https://api.polygon.io/v2/last/nbbo/C:XAUUSD?apiKey=${encodeURIComponent(cfg.polygonKey)}`,
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: { p?: number } };
          const px = data.results?.p;
          const st = stateBySymbol.get('XAUUSD');
          if (st && typeof px === 'number' && px > 0) {
            st.prevPrice = st.price;
            st.price = px;
            await publishMarketSnapshot(st, 'metals');
          }
        }
      }
    } catch {
      // ignore transient provider failures; synthetic broadcaster remains active
    }
  }

  function start(): void {
    stopped = false;
    if (upstreamEnabled) {
      startUpstreamConnectors();
    }

    if (!syntheticTimer) {
      syntheticTimer = setInterval(() => {
        void stepSyntheticMarket();
      }, tickIntervalMs);
      syntheticTimer.unref?.();
    }

    if (!heartbeatTimer) {
      heartbeatTimer = setInterval(() => {
        const now = Date.now();
        for (const client of Array.from(clients)) {
          if (now - client.lastPongAt > pingIntervalMs * 2.5) {
            closeClient(client, 1001, 'Heartbeat timeout');
            continue;
          }
          if (!client.closed && !client.socket.destroyed) {
            try {
              client.socket.write(encodeWsFrame(0x09, Buffer.from('hb', 'utf8')));
            } catch {
              closeClient(client, 1011, 'Ping failed');
            }
          }
        }
      }, pingIntervalMs);
      heartbeatTimer.unref?.();
    }
  }

  async function stop(): Promise<void> {
    stopped = true;
    if (syntheticTimer) {
      clearInterval(syntheticTimer);
      syntheticTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (forexTimer) {
      clearInterval(forexTimer);
      forexTimer = null;
    }
    if (binanceWs) {
      try {
        binanceWs.close();
      } catch {
        // ignore
      }
      binanceWs = null;
    }
    if (okxWs) {
      try {
        okxWs.close();
      } catch {
        // ignore
      }
      okxWs = null;
    }

    for (const client of Array.from(clients)) {
      closeClient(client, 1001, 'Server shutting down');
    }
    for (const entry of channelSubs.values()) {
      await entry.unsubscribe().catch(() => undefined);
    }
    channelSubs.clear();
  }

  function getDepthSnapshot(symbol: string, limit = 20) {
    const st = stateBySymbol.get(symbol.toUpperCase());
    if (!st) return null;
    const clamped = Math.max(1, Math.min(100, limit));
    return {
      symbol: st.spec.symbol,
      lastUpdateId: st.seqId,
      bids: st.bids.slice(0, clamped),
      asks: st.asks.slice(0, clamped),
      timestamp: Date.now(),
    };
  }

  async function handleHttp(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<boolean> {
    const method = (req.method ?? 'GET').toUpperCase();
    const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = urlObj.pathname;

    if (method === 'GET' && path === '/healthz') {
      sendJson(res, 200, {
        ok: true,
        service: 'coinance-gateway',
        pubsubMode: pubsub.mode,
        pubsubConnected: pubsub.isConnected(),
        upstreamEnabled,
        clients: clients.size,
        activeChannels: channelSubs.size,
        instruments: stateBySymbol.size,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        timestamp: Date.now(),
      });
      return true;
    }

    if (method === 'GET' && path === '/api/v1/time') {
      const now = Date.now();
      sendJson(res, 200, {
        serverTime: now,
        iso: new Date(now).toISOString(),
      });
      return true;
    }

    if (method === 'GET' && path === '/api/v1/instruments') {
      const list = Array.from(stateBySymbol.values()).map((st) => ({
        ...st.spec,
        price: st.price,
        high24h: st.high24h,
        low24h: st.low24h,
        volume24h: st.volume24h,
      }));
      sendJson(res, 200, {
        count: list.length,
        instruments: list,
      });
      return true;
    }

    if (method === 'GET' && path === '/api/v1/depth') {
      const symbol = urlObj.searchParams.get('symbol') ?? 'BTCUSDT';
      const limit = Number(urlObj.searchParams.get('limit') ?? '20');
      const snapshot = getDepthSnapshot(symbol, Number.isFinite(limit) ? limit : 20);
      if (!snapshot) {
        sendJson(res, 404, { error: `Unknown symbol ${symbol}` });
        return true;
      }
      sendJson(res, 200, snapshot);
      return true;
    }

    return false;
  }

  return {
    handleHttp,
    handleUpgrade,
    start,
    stop,
    stepSyntheticMarket,
    getDepthSnapshot,
    getClientCount: () => clients.size,
    getSubscriptionCount: () => channelSubs.size,
  };
}
