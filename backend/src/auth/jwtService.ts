import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import process from 'node:process';
import type {
  JwtPayload,
  OtpChannel,
  OtpRateLimitState,
  SessionRecord,
  TokenPair,
  UserRecord,
  UserRole,
} from '../types.ts';

export const DEFAULT_ACCESS_TTL_SEC = 15 * 60;
export const DEFAULT_REFRESH_TTL_SEC = 7 * 24 * 60 * 60;
export const OTP_MAX_REQUESTS = 3;
export const OTP_WINDOW_MS = 10 * 60 * 1000;
export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_VERIFY_ATTEMPTS = 5;

export interface CookieOptions {
  maxAgeSec?: number;
  path?: string;
  domain?: string;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  httpOnly?: boolean;
}

export interface SignJwtOptions {
  nowMs?: number;
}

export interface VerifyJwtOptions {
  nowMs?: number;
  expectedType?: 'access' | 'refresh';
}

export interface VerifyJwtResult {
  valid: boolean;
  payload?: JwtPayload;
  error?: string;
}

export interface OtpEntry {
  targetKey: string;
  channel: OtpChannel;
  target: string;
  codeHash: string;
  expiresAt: number;
  attemptsRemaining: number;
  createdAt: number;
}

export interface GenerateOtpResult {
  ok: boolean;
  code?: string;
  expiresAt?: number;
  rateLimit: OtpRateLimitState;
  error?: string;
}

export interface VerifyOtpResult {
  ok: boolean;
  error?: string;
  attemptsRemaining?: number;
}

export interface RotateTokenResult {
  ok: boolean;
  tokenPair?: TokenPair;
  user?: UserRecord;
  error?: string;
  reuseDetected?: boolean;
}

export interface AuthServiceConfig {
  jwtSecret?: string;
  accessTtlSec?: number;
  refreshTtlSec?: number;
  otpCooldownMs?: number;
  otpWindowMs?: number;
  otpMaxRequests?: number;
  otpTtlMs?: number;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp' | 'jti'> & {
    iat?: number;
    exp?: number;
    jti?: string;
  },
  secret: string,
  ttlSec = DEFAULT_ACCESS_TTL_SEC,
  options: SignJwtOptions = {},
): string {
  if (!secret || secret.length < 8) {
    throw new Error('JWT secret must be at least 8 characters');
  }
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const fullPayload: JwtPayload = {
    sub: payload.sub,
    email: payload.email,
    role: payload.role,
    kycTier: payload.kycTier,
    sessionId: payload.sessionId,
    type: payload.type,
    jti: payload.jti ?? crypto.randomUUID(),
    iat: payload.iat ?? nowSec,
    exp: payload.exp ?? nowSec + ttlSec,
  };

  const headerEncoded = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadEncoded = toBase64Url(JSON.stringify(fullPayload));
  const signingInput = `${headerEncoded}.${payloadEncoded}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${signature}`;
}

export function verifyJwt(
  token: string,
  secret: string,
  options: VerifyJwtOptions = {},
): VerifyJwtResult {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Missing token' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, error: 'Malformed JWT' };
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) {
    return { valid: false, error: 'Malformed JWT segments' };
  }

  let header: { alg?: string; typ?: string };
  let payload: JwtPayload;
  try {
    header = JSON.parse(fromBase64Url(headerPart).toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    payload = JSON.parse(fromBase64Url(payloadPart).toString('utf8')) as JwtPayload;
  } catch {
    return { valid: false, error: 'Invalid JWT encoding' };
  }

  if (header.alg !== 'HS256' || (header.typ && header.typ !== 'JWT')) {
    return { valid: false, error: 'Unsupported JWT algorithm' };
  }

  const signingInput = `${headerPart}.${payloadPart}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  let actualSig: Buffer;
  try {
    actualSig = fromBase64Url(signaturePart);
  } catch {
    return { valid: false, error: 'Invalid signature encoding' };
  }

  if (
    expectedSig.length !== actualSig.length ||
    !crypto.timingSafeEqual(expectedSig, actualSig)
  ) {
    return { valid: false, error: 'Invalid JWT signature' };
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (typeof payload.exp !== 'number' || nowSec >= payload.exp) {
    return { valid: false, error: 'JWT expired' };
  }

  if (options.expectedType && payload.type !== options.expectedType) {
    return { valid: false, error: `Expected ${options.expectedType} token` };
  }

  return { valid: true, payload };
}

export function hashPassword(password: string): string {
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `scrypt$16384$8$1$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, expectedBuf.length, { N: n, r, p });
    return (
      derivedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(derivedBuf, expectedBuf)
    );
  } catch {
    return false;
  }
}

export function formatHttpOnlyCookie(
  name: string,
  value: string,
  options: CookieOptions = {},
): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    throw new Error(`Invalid cookie name: ${name}`);
  }
  const encodedValue = encodeURIComponent(value);
  const parts = [`${name}=${encodedValue}`];
  parts.push(`Path=${options.path ?? '/'}`);
  if (options.domain) {
    parts.push(`Domain=${options.domain}`);
  }
  if (typeof options.maxAgeSec === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`);
  }
  if (options.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  if (options.secure !== false) {
    parts.push('Secure');
  }
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  return parts.join('; ');
}

export function clearHttpOnlyCookie(name: string, options: CookieOptions = {}): string {
  return formatHttpOnlyCookie(name, '', {
    ...options,
    maxAgeSec: 0,
  });
}

function normalizeOtpTarget(channel: OtpChannel, target: string): string {
  const trimmed = target.trim();
  return channel === 'email' ? trimmed.toLowerCase() : trimmed.replace(/\s+/g, '');
}

export class AuthService {
  private readonly jwtSecret: string;
  private readonly accessTtlSec: number;
  private readonly refreshTtlSec: number;
  private readonly otpCooldownMs: number;
  private readonly otpWindowMs: number;
  private readonly otpMaxRequests: number;
  private readonly otpTtlMs: number;

  private readonly usersById = new Map<string, UserRecord>();
  private readonly userIdByEmail = new Map<string, string>();
  private readonly userIdByPhone = new Map<string, string>();
  private readonly sessionsById = new Map<string, SessionRecord>();
  private readonly sessionIdByRefreshJti = new Map<string, string>();
  private readonly otpHistoryByKey = new Map<string, number[]>();
  private readonly activeOtpByKey = new Map<string, OtpEntry>();

  constructor(config: AuthServiceConfig = {}) {
    this.jwtSecret =
      config.jwtSecret ??
      process.env.JWT_SECRET ??
      crypto.randomBytes(32).toString('hex');
    this.accessTtlSec = config.accessTtlSec ?? DEFAULT_ACCESS_TTL_SEC;
    this.refreshTtlSec = config.refreshTtlSec ?? DEFAULT_REFRESH_TTL_SEC;
    this.otpCooldownMs = config.otpCooldownMs ?? OTP_COOLDOWN_MS;
    this.otpWindowMs = config.otpWindowMs ?? OTP_WINDOW_MS;
    this.otpMaxRequests = config.otpMaxRequests ?? OTP_MAX_REQUESTS;
    this.otpTtlMs = config.otpTtlMs ?? OTP_TTL_MS;
  }

  registerUser(input: {
    id?: string;
    email?: string | null;
    phone?: string | null;
    password: string;
    role?: UserRole;
    kycTier?: number;
  }): UserRecord {
    const email = input.email ? input.email.trim().toLowerCase() : null;
    const phone = input.phone ? input.phone.trim().replace(/\s+/g, '') : null;

    if (!email && !phone) {
      throw new Error('Either email or phone is required');
    }
    if (email && this.userIdByEmail.has(email)) {
      throw new Error('Email already registered');
    }
    if (phone && this.userIdByPhone.has(phone)) {
      throw new Error('Phone already registered');
    }

    const now = Date.now();
    const kycTier = input.kycTier ?? 1;
    const user: UserRecord = {
      id: input.id ?? `usr_${crypto.randomUUID()}`,
      email,
      phone,
      passwordHash: hashPassword(input.password),
      role: input.role ?? 'user',
      kycTier,
      kycStatus: kycTier > 0 ? 'verified' : 'unverified',
      frozen: false,
      twoFactorEnabled: false,
      createdAt: now,
      updatedAt: now,
    };

    this.usersById.set(user.id, user);
    if (email) this.userIdByEmail.set(email, user.id);
    if (phone) this.userIdByPhone.set(phone, user.id);
    return user;
  }

  authenticateUser(identifier: string, password: string): UserRecord | null {
    const trimmed = identifier.trim();
    const byEmail = this.userIdByEmail.get(trimmed.toLowerCase());
    const byPhone = this.userIdByPhone.get(trimmed.replace(/\s+/g, ''));
    const userId = byEmail ?? byPhone;
    if (!userId) return null;
    const user = this.usersById.get(userId);
    if (!user || user.frozen) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    return user;
  }

  getUserById(userId: string): UserRecord | null {
    return this.usersById.get(userId) ?? null;
  }

  upsertUser(user: UserRecord): void {
    this.usersById.set(user.id, user);
    if (user.email) this.userIdByEmail.set(user.email.toLowerCase(), user.id);
    if (user.phone) this.userIdByPhone.set(user.phone.replace(/\s+/g, ''), user.id);
  }

  setUserKycTier(userId: string, kycTier: number): UserRecord | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    user.kycTier = kycTier;
    user.kycStatus = kycTier > 0 ? 'verified' : 'unverified';
    user.updatedAt = Date.now();
    return user;
  }

  issueTokenPair(
    user: UserRecord,
    meta: {
      deviceName?: string;
      ip?: string;
      userAgent?: string;
      familyId?: string;
      nowMs?: number;
    } = {},
  ): TokenPair {
    this.upsertUser(user);
    const nowMs = meta.nowMs ?? Date.now();
    const sessionId = `ses_${crypto.randomUUID()}`;
    const refreshJti = `rft_${crypto.randomUUID()}`;
    const accessJti = `act_${crypto.randomUUID()}`;
    const familyId = meta.familyId ?? `fam_${crypto.randomUUID()}`;

    const accessToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        kycTier: user.kycTier,
        sessionId,
        type: 'access',
        jti: accessJti,
      },
      this.jwtSecret,
      this.accessTtlSec,
      { nowMs },
    );

    const refreshToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        kycTier: user.kycTier,
        sessionId,
        type: 'refresh',
        jti: refreshJti,
      },
      this.jwtSecret,
      this.refreshTtlSec,
      { nowMs },
    );

    const session: SessionRecord = {
      id: sessionId,
      userId: user.id,
      refreshTokenId: refreshJti,
      refreshTokenHash: sha256Hex(refreshToken),
      familyId,
      deviceName: meta.deviceName,
      ip: meta.ip,
      userAgent: meta.userAgent,
      createdAt: nowMs,
      lastActiveAt: nowMs,
      expiresAt: nowMs + this.refreshTtlSec * 1000,
      revokedAt: null,
      replacedBySessionId: null,
    };

    this.sessionsById.set(sessionId, session);
    this.sessionIdByRefreshJti.set(refreshJti, sessionId);

    return {
      accessToken,
      refreshToken,
      expiresInSec: this.accessTtlSec,
      refreshExpiresInSec: this.refreshTtlSec,
      tokenType: 'Bearer',
      sessionId,
    };
  }

  verifyAccessToken(token: string, nowMs = Date.now()): VerifyJwtResult {
    const res = verifyJwt(token, this.jwtSecret, { nowMs, expectedType: 'access' });
    if (!res.valid || !res.payload) return res;
    const session = this.sessionsById.get(res.payload.sessionId);
    if (!session || session.revokedAt !== null || nowMs >= session.expiresAt) {
      return { valid: false, error: 'Session revoked or expired' };
    }
    session.lastActiveAt = nowMs;
    return res;
  }

  rotateRefreshToken(
    refreshToken: string,
    meta: {
      deviceName?: string;
      ip?: string;
      userAgent?: string;
      nowMs?: number;
    } = {},
  ): RotateTokenResult {
    const nowMs = meta.nowMs ?? Date.now();
    const verified = verifyJwt(refreshToken, this.jwtSecret, {
      nowMs,
      expectedType: 'refresh',
    });
    if (!verified.valid || !verified.payload) {
      return { ok: false, error: verified.error ?? 'Invalid refresh token' };
    }

    const { jti, sessionId, sub } = verified.payload;
    const session =
      this.sessionsById.get(sessionId) ??
      this.sessionsById.get(this.sessionIdByRefreshJti.get(jti) ?? '');

    if (!session) {
      return { ok: false, error: 'Unknown session' };
    }

    if (session.revokedAt !== null) {
      // Token reuse detected: revoke the entire session family immediately.
      this.revokeFamily(session.familyId, nowMs);
      return {
        ok: false,
        reuseDetected: true,
        error: 'Refresh token reuse detected; session family revoked',
      };
    }

    const tokenHash = sha256Hex(refreshToken);
    if (
      tokenHash.length !== session.refreshTokenHash.length ||
      !crypto.timingSafeEqual(
        Buffer.from(tokenHash, 'utf8'),
        Buffer.from(session.refreshTokenHash, 'utf8'),
      )
    ) {
      this.revokeFamily(session.familyId, nowMs);
      return {
        ok: false,
        reuseDetected: true,
        error: 'Refresh token mismatch',
      };
    }

    const user = this.usersById.get(sub);
    if (!user || user.frozen) {
      return { ok: false, error: 'User not found or frozen' };
    }

    const nextPair = this.issueTokenPair(user, {
      deviceName: meta.deviceName ?? session.deviceName,
      ip: meta.ip ?? session.ip,
      userAgent: meta.userAgent ?? session.userAgent,
      familyId: session.familyId,
      nowMs,
    });

    session.revokedAt = nowMs;
    session.replacedBySessionId = nextPair.sessionId;

    return { ok: true, tokenPair: nextPair, user };
  }

  revokeRefreshToken(tokenOrSessionId: string, nowMs = Date.now()): boolean {
    let session = this.sessionsById.get(tokenOrSessionId);
    if (!session) {
      const verified = verifyJwt(tokenOrSessionId, this.jwtSecret, {
        nowMs,
        expectedType: 'refresh',
      });
      if (verified.valid && verified.payload) {
        session = this.sessionsById.get(verified.payload.sessionId);
      }
    }
    if (!session) return false;
    session.revokedAt = nowMs;
    return true;
  }

  private revokeFamily(familyId: string, nowMs: number): void {
    for (const session of this.sessionsById.values()) {
      if (session.familyId === familyId && session.revokedAt === null) {
        session.revokedAt = nowMs;
      }
    }
  }

  listUserSessions(userId: string): SessionRecord[] {
    const list: SessionRecord[] = [];
    for (const session of this.sessionsById.values()) {
      if (session.userId === userId) {
        list.push(session);
      }
    }
    return list.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  getOtpRateLimitState(
    channel: OtpChannel,
    target: string,
    nowMs = Date.now(),
  ): OtpRateLimitState {
    const key = `${channel}:${normalizeOtpTarget(channel, target)}`;
    const cutoff = nowMs - this.otpWindowMs;
    const recent = (this.otpHistoryByKey.get(key) ?? [])
      .filter((ts) => ts > cutoff && ts <= nowMs + 5000)
      .sort((a, b) => a - b);
    this.otpHistoryByKey.set(key, recent);

    const attemptsUsed = recent.length;
    const remainingAttempts = Math.max(0, this.otpMaxRequests - attemptsUsed);
    const lastTs = recent.length > 0 ? recent[recent.length - 1] : null;
    const cooldownMs =
      lastTs !== null ? Math.max(0, this.otpCooldownMs - (nowMs - lastTs)) : 0;
    const remainingCooldownSeconds = Math.ceil(cooldownMs / 1000);
    const windowResetSeconds =
      recent.length > 0
        ? Math.max(0, Math.ceil((recent[0] + this.otpWindowMs - nowMs) / 1000))
        : 0;

    if (attemptsUsed >= this.otpMaxRequests) {
      return {
        allowed: false,
        remainingCooldownSeconds,
        attemptsUsed,
        remainingAttempts: 0,
        windowResetSeconds,
        reason: `Too many OTP requests (max ${this.otpMaxRequests} per 10m). Try again in ${windowResetSeconds}s.`,
      };
    }

    if (remainingCooldownSeconds > 0) {
      return {
        allowed: false,
        remainingCooldownSeconds,
        attemptsUsed,
        remainingAttempts,
        windowResetSeconds,
        reason: `Please wait ${remainingCooldownSeconds}s before requesting another OTP.`,
      };
    }

    return {
      allowed: true,
      remainingCooldownSeconds: 0,
      attemptsUsed,
      remainingAttempts,
      windowResetSeconds,
    };
  }

  generateOtp(
    channel: OtpChannel,
    target: string,
    nowMs = Date.now(),
  ): GenerateOtpResult {
    const normalized = normalizeOtpTarget(channel, target);
    if (!normalized) {
      return {
        ok: false,
        error: 'Invalid OTP target',
        rateLimit: {
          allowed: false,
          remainingCooldownSeconds: 0,
          attemptsUsed: 0,
          remainingAttempts: 0,
          windowResetSeconds: 0,
          reason: 'Invalid OTP target',
        },
      };
    }

    const state = this.getOtpRateLimitState(channel, normalized, nowMs);
    if (!state.allowed) {
      return {
        ok: false,
        rateLimit: state,
        error: state.reason,
      };
    }

    const key = `${channel}:${normalized}`;
    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = nowMs + this.otpTtlMs;

    const history = this.otpHistoryByKey.get(key) ?? [];
    history.push(nowMs);
    this.otpHistoryByKey.set(key, history);

    this.activeOtpByKey.set(key, {
      targetKey: key,
      channel,
      target: normalized,
      codeHash: sha256Hex(`${key}:${code}`),
      expiresAt,
      attemptsRemaining: OTP_MAX_VERIFY_ATTEMPTS,
      createdAt: nowMs,
    });

    const nextState = this.getOtpRateLimitState(channel, normalized, nowMs);
    return {
      ok: true,
      code,
      expiresAt,
      rateLimit: nextState,
    };
  }

  verifyOtp(
    channel: OtpChannel,
    target: string,
    code: string,
    nowMs = Date.now(),
  ): VerifyOtpResult {
    const normalized = normalizeOtpTarget(channel, target);
    const key = `${channel}:${normalized}`;
    const entry = this.activeOtpByKey.get(key);
    if (!entry) {
      return { ok: false, error: 'No active OTP found for target' };
    }
    if (nowMs > entry.expiresAt) {
      this.activeOtpByKey.delete(key);
      return { ok: false, error: 'OTP expired' };
    }
    if (entry.attemptsRemaining <= 0) {
      this.activeOtpByKey.delete(key);
      return { ok: false, error: 'Maximum OTP verification attempts exceeded', attemptsRemaining: 0 };
    }

    const candidateHash = sha256Hex(`${key}:${code.trim()}`);
    const expectedBuf = Buffer.from(entry.codeHash, 'utf8');
    const actualBuf = Buffer.from(candidateHash, 'utf8');

    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      entry.attemptsRemaining -= 1;
      if (entry.attemptsRemaining <= 0) {
        this.activeOtpByKey.delete(key);
      }
      return {
        ok: false,
        error: 'Invalid OTP code',
        attemptsRemaining: entry.attemptsRemaining,
      };
    }

    this.activeOtpByKey.delete(key);
    return { ok: true };
  }
}

export function createAuthService(config: AuthServiceConfig = {}): AuthService {
  return new AuthService(config);
}
