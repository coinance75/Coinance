import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import process from 'node:process';
import { URL } from 'node:url';
import type { PubSubAdapter, PubSubHandler } from '../types.ts';

type RespPrimitive = string | number | null | Error;
type RespValue = RespPrimitive | RespValue[];

export function encodeRespCommand(args: string[]): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const buf = Buffer.from(arg, 'utf8');
    parts.push(Buffer.from(`$${buf.length}\r\n`, 'utf8'));
    parts.push(buf);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(parts);
}

interface ParseOutcome {
  value: RespValue;
  bytesRead: number;
}

export class RespDecoder {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): RespValue[] {
    this.buffer =
      this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const frames: RespValue[] = [];

    while (this.buffer.length > 0) {
      const outcome = this.tryParseAt(0);
      if (!outcome) break;
      frames.push(outcome.value);
      this.buffer = this.buffer.subarray(outcome.bytesRead);
    }

    return frames;
  }

  private findCrlf(offset: number): number {
    for (let i = offset; i < this.buffer.length - 1; i += 1) {
      if (this.buffer[i] === 0x0d && this.buffer[i + 1] === 0x0a) {
        return i;
      }
    }
    return -1;
  }

  private tryParseAt(offset: number): ParseOutcome | null {
    if (offset >= this.buffer.length) return null;
    const prefix = String.fromCharCode(this.buffer[offset]);

    if (prefix === '+' || prefix === '-' || prefix === ':') {
      const end = this.findCrlf(offset + 1);
      if (end === -1) return null;
      const line = this.buffer.toString('utf8', offset + 1, end);
      if (prefix === '+') {
        return { value: line, bytesRead: end + 2 - offset };
      }
      if (prefix === '-') {
        return { value: new Error(line), bytesRead: end + 2 - offset };
      }
      return { value: Number(line), bytesRead: end + 2 - offset };
    }

    if (prefix === '$') {
      const headerEnd = this.findCrlf(offset + 1);
      if (headerEnd === -1) return null;
      const len = Number(this.buffer.toString('utf8', offset + 1, headerEnd));
      if (!Number.isFinite(len)) {
        return { value: new Error('Invalid RESP bulk length'), bytesRead: headerEnd + 2 - offset };
      }
      if (len < 0) {
        return { value: null, bytesRead: headerEnd + 2 - offset };
      }
      const bodyStart = headerEnd + 2;
      const bodyEnd = bodyStart + len;
      if (this.buffer.length < bodyEnd + 2) return null;
      const value = this.buffer.toString('utf8', bodyStart, bodyEnd);
      return { value, bytesRead: bodyEnd + 2 - offset };
    }

    if (prefix === '*') {
      const headerEnd = this.findCrlf(offset + 1);
      if (headerEnd === -1) return null;
      const count = Number(this.buffer.toString('utf8', offset + 1, headerEnd));
      if (!Number.isFinite(count)) {
        return { value: new Error('Invalid RESP array length'), bytesRead: headerEnd + 2 - offset };
      }
      if (count < 0) {
        return { value: null, bytesRead: headerEnd + 2 - offset };
      }
      let cursor = headerEnd + 2;
      const items: RespValue[] = [];
      for (let i = 0; i < count; i += 1) {
        const item = this.tryParseAt(cursor);
        if (!item) return null;
        items.push(item.value);
        cursor += item.bytesRead;
      }
      return { value: items, bytesRead: cursor - offset };
    }

    // Fallback line-based skip for unexpected bytes
    const end = this.findCrlf(offset);
    if (end === -1) return null;
    return {
      value: this.buffer.toString('utf8', offset, end),
      bytesRead: end + 2 - offset,
    };
  }
}

export class LocalPubSub implements PubSubAdapter {
  readonly mode = 'memory' as const;
  private readonly emitter = new EventEmitter();
  private readonly handlersByChannel = new Map<string, Set<PubSubHandler>>();
  private closed = false;

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  isConnected(): boolean {
    return !this.closed;
  }

  async publish(channel: string, payload: unknown): Promise<number> {
    if (this.closed) return 0;
    const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const listeners = this.handlersByChannel.get(channel);
    const count = listeners ? listeners.size : 0;
    if (count > 0) {
      this.emitter.emit(channel, message);
    }
    return count;
  }

  async subscribe(
    channel: string,
    handler: PubSubHandler,
  ): Promise<() => Promise<void>> {
    if (this.closed) {
      throw new Error('LocalPubSub is closed');
    }
    let set = this.handlersByChannel.get(channel);
    if (!set) {
      set = new Set<PubSubHandler>();
      this.handlersByChannel.set(channel, set);
    }
    if (!set.has(handler)) {
      set.add(handler);
      const wrapped = (msg: string) => handler(channel, msg);
      (handler as PubSubHandler & { __wrapped?: Map<string, (msg: string) => void> }).__wrapped ??=
        new Map();
      (
        handler as PubSubHandler & { __wrapped: Map<string, (msg: string) => void> }
      ).__wrapped.set(channel, wrapped);
      this.emitter.on(channel, wrapped);
    }
    return async () => {
      await this.unsubscribe(channel, handler);
    };
  }

  async unsubscribe(channel: string, handler?: PubSubHandler): Promise<void> {
    const set = this.handlersByChannel.get(channel);
    if (!set) return;

    if (!handler) {
      this.emitter.removeAllListeners(channel);
      this.handlersByChannel.delete(channel);
      return;
    }

    if (set.delete(handler)) {
      const holder = handler as PubSubHandler & {
        __wrapped?: Map<string, (msg: string) => void>;
      };
      const wrapped = holder.__wrapped?.get(channel);
      if (wrapped) {
        this.emitter.off(channel, wrapped);
        holder.__wrapped?.delete(channel);
      }
    }
    if (set.size === 0) {
      this.handlersByChannel.delete(channel);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.emitter.removeAllListeners();
    this.handlersByChannel.clear();
  }
}

interface ParsedRedisUrl {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
}

export function parseRedisUrl(redisUrl: string): ParsedRedisUrl {
  const parsed = new URL(redisUrl);
  const host = parsed.hostname || '127.0.0.1';
  const port = parsed.port ? Number(parsed.port) : 6379;
  const password = parsed.password ? decodeURIComponent(parsed.password) : undefined;
  const username = parsed.username ? decodeURIComponent(parsed.username) : undefined;
  const dbPath = parsed.pathname.replace('/', '').trim();
  const db = dbPath ? Number(dbPath) : undefined;
  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 6379,
    username,
    password,
    db: db !== undefined && Number.isFinite(db) ? db : undefined,
  };
}

interface PendingCmd {
  resolve: (value: RespValue) => void;
  reject: (err: Error) => void;
}

export class RedisPubSubClient implements PubSubAdapter {
  readonly mode = 'redis' as const;
  private readonly target: ParsedRedisUrl;
  private pubSocket: net.Socket | null = null;
  private subSocket: net.Socket | null = null;
  private readonly pubDecoder = new RespDecoder();
  private readonly subDecoder = new RespDecoder();
  private readonly pubQueue: PendingCmd[] = [];
  private readonly handlersByChannel = new Map<string, Set<PubSubHandler>>();
  private connected = false;
  private closed = false;

  constructor(redisUrl: string) {
    this.target = parseRedisUrl(redisUrl);
  }

  isConnected(): boolean {
    return this.connected && !this.closed;
  }

  async connect(timeoutMs = 1500): Promise<void> {
    this.pubSocket = await this.openSocket(timeoutMs);
    this.subSocket = await this.openSocket(timeoutMs);

    this.pubSocket.on('data', (chunk) => {
      const frames = this.pubDecoder.push(chunk);
      for (const frame of frames) {
        const pending = this.pubQueue.shift();
        if (!pending) continue;
        if (frame instanceof Error) {
          pending.reject(frame);
        } else {
          pending.resolve(frame);
        }
      }
    });

    this.pubSocket.on('close', () => {
      this.connected = false;
      while (this.pubQueue.length > 0) {
        this.pubQueue.shift()?.reject(new Error('Redis connection closed'));
      }
    });

    this.pubSocket.on('error', () => {
      this.connected = false;
    });

    this.subSocket.on('data', (chunk) => {
      const frames = this.subDecoder.push(chunk);
      for (const frame of frames) {
        if (!Array.isArray(frame) || frame.length < 3) continue;
        const kind = frame[0];
        if (kind === 'message' && typeof frame[1] === 'string' && typeof frame[2] === 'string') {
          const channel = frame[1];
          const msg = frame[2];
          const listeners = this.handlersByChannel.get(channel);
          if (listeners) {
            for (const fn of listeners) {
              fn(channel, msg);
            }
          }
        }
      }
    });

    this.subSocket.on('close', () => {
      this.connected = false;
    });

    this.subSocket.on('error', () => {
      this.connected = false;
    });

    if (this.target.password) {
      const authArgs = this.target.username
        ? ['AUTH', this.target.username, this.target.password]
        : ['AUTH', this.target.password];
      await this.sendPubCommand(authArgs);
      this.subSocket.write(encodeRespCommand(authArgs));
    }

    if (this.target.db !== undefined && this.target.db > 0) {
      await this.sendPubCommand(['SELECT', String(this.target.db)]);
      this.subSocket.write(encodeRespCommand(['SELECT', String(this.target.db)]));
    }

    const pong = await this.sendPubCommand(['PING']);
    if (pong !== 'PONG') {
      throw new Error(`Unexpected Redis PING response: ${String(pong)}`);
    }

    this.connected = true;
  }

  private openSocket(timeoutMs: number): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({
        host: this.target.host,
        port: this.target.port,
      });

      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error(`Redis connect timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      socket.once('connect', () => {
        clearTimeout(timer);
        socket.setNoDelay(true);
        resolve(socket);
      });

      socket.once('error', (err) => {
        clearTimeout(timer);
        socket.destroy();
        reject(err);
      });
    });
  }

  private sendPubCommand(args: string[]): Promise<RespValue> {
    if (!this.pubSocket || this.closed) {
      return Promise.reject(new Error('Redis publish socket is not open'));
    }
    return new Promise((resolve, reject) => {
      this.pubQueue.push({ resolve, reject });
      this.pubSocket?.write(encodeRespCommand(args));
    });
  }

  async publish(channel: string, payload: unknown): Promise<number> {
    const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const res = await this.sendPubCommand(['PUBLISH', channel, message]);
    return typeof res === 'number' ? res : 0;
  }

  async subscribe(
    channel: string,
    handler: PubSubHandler,
  ): Promise<() => Promise<void>> {
    if (!this.subSocket || this.closed) {
      throw new Error('Redis subscriber socket is not open');
    }
    let set = this.handlersByChannel.get(channel);
    const needsSubscribe = !set || set.size === 0;
    if (!set) {
      set = new Set<PubSubHandler>();
      this.handlersByChannel.set(channel, set);
    }
    set.add(handler);
    if (needsSubscribe) {
      this.subSocket.write(encodeRespCommand(['SUBSCRIBE', channel]));
    }
    return async () => {
      await this.unsubscribe(channel, handler);
    };
  }

  async unsubscribe(channel: string, handler?: PubSubHandler): Promise<void> {
    const set = this.handlersByChannel.get(channel);
    if (!set) return;

    if (!handler) {
      this.handlersByChannel.delete(channel);
      if (this.subSocket && !this.closed) {
        this.subSocket.write(encodeRespCommand(['UNSUBSCRIBE', channel]));
      }
      return;
    }

    set.delete(handler);
    if (set.size === 0) {
      this.handlersByChannel.delete(channel);
      if (this.subSocket && !this.closed) {
        this.subSocket.write(encodeRespCommand(['UNSUBSCRIBE', channel]));
      }
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.connected = false;
    this.handlersByChannel.clear();
    this.pubSocket?.destroy();
    this.subSocket?.destroy();
    this.pubSocket = null;
    this.subSocket = null;
  }
}

export async function createPubSub(redisUrl?: string): Promise<PubSubAdapter> {
  const url = (redisUrl ?? process.env.REDIS_URL ?? '').trim();
  if (!url) {
    return new LocalPubSub();
  }

  const client = new RedisPubSubClient(url);
  try {
    await client.connect(1500);
    return client;
  } catch {
    await client.close();
    return new LocalPubSub();
  }
}
