import type { UserProfile } from '@/types';

/* ───────────── Storage Helpers ───────────── */

const PREFIX = 'coinance.sec.v1';

export function resolveSecurityScope(userId?: string | null): string {
  const trimmed = userId?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'guest';
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    /* ignore storage errors */
  }
}

/* ───────────── (a) OTP Rate-Limiter ───────────── */

export type OtpChannel = 'email' | 'phone';

export const OTP_MAX_REQUESTS = 3;
export const OTP_WINDOW_MS = 10 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export interface OtpRateLimitState {
  allowed: boolean;
  remainingCooldownSeconds: number;
  attemptsUsed: number;
  remainingAttempts: number;
  windowResetSeconds: number;
  reason?: string;
}

function normalizeOtpTarget(channel: OtpChannel, target: string): string {
  const trimmed = target.trim();
  return channel === 'email' ? trimmed.toLowerCase() : trimmed.replace(/\s+/g, '');
}

function otpLimiterKey(channel: OtpChannel, target: string): string {
  return `${PREFIX}.otp.${channel}:${normalizeOtpTarget(channel, target)}`;
}

function formatWaitDuration(totalSeconds: number): string {
  const secs = Math.max(1, Math.ceil(totalSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins <= 0) return `${rem}s`;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

function evaluateOtpTimestamps(timestamps: number[], now: number): {
  recent: number[];
  state: OtpRateLimitState;
} {
  const cutoff = now - OTP_WINDOW_MS;
  const recent = timestamps
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= now + 5_000)
    .sort((a, b) => a - b);

  const attemptsUsed = recent.length;
  const remainingAttempts = Math.max(0, OTP_MAX_REQUESTS - attemptsUsed);
  const lastTs = recent.length > 0 ? recent[recent.length - 1] : null;
  const cooldownMs = lastTs !== null ? Math.max(0, OTP_RESEND_COOLDOWN_SECONDS * 1000 - (now - lastTs)) : 0;
  const remainingCooldownSeconds = Math.ceil(cooldownMs / 1000);
  const windowResetSeconds =
    recent.length > 0 ? Math.max(0, Math.ceil((recent[0] + OTP_WINDOW_MS - now) / 1000)) : 0;

  if (attemptsUsed >= OTP_MAX_REQUESTS) {
    return {
      recent,
      state: {
        allowed: false,
        remainingCooldownSeconds,
        attemptsUsed,
        remainingAttempts: 0,
        windowResetSeconds,
        reason: `Too many OTP requests (max ${OTP_MAX_REQUESTS} per 10 mins). Try again in ${formatWaitDuration(windowResetSeconds)}.`,
      },
    };
  }

  if (remainingCooldownSeconds > 0) {
    return {
      recent,
      state: {
        allowed: false,
        remainingCooldownSeconds,
        attemptsUsed,
        remainingAttempts,
        windowResetSeconds,
        reason: `Please wait ${remainingCooldownSeconds}s before requesting another verification code.`,
      },
    };
  }

  return {
    recent,
    state: {
      allowed: true,
      remainingCooldownSeconds: 0,
      attemptsUsed,
      remainingAttempts,
      windowResetSeconds,
    },
  };
}

export function getOtpRateLimitState(
  channel: OtpChannel,
  target: string,
  now = Date.now(),
): OtpRateLimitState {
  const normalized = normalizeOtpTarget(channel, target);
  if (!normalized) {
    return {
      allowed: true,
      remainingCooldownSeconds: 0,
      attemptsUsed: 0,
      remainingAttempts: OTP_MAX_REQUESTS,
      windowResetSeconds: 0,
    };
  }
  const key = otpLimiterKey(channel, normalized);
  const raw = readStorage<number[]>(key, []);
  const { recent, state } = evaluateOtpTimestamps(Array.isArray(raw) ? raw : [], now);
  if (Array.isArray(raw) && recent.length !== raw.length) {
    if (recent.length === 0) removeStorage(key);
    else writeStorage(key, recent);
  }
  return state;
}

export function recordOtpSend(
  channel: OtpChannel,
  target: string,
  now = Date.now(),
): OtpRateLimitState {
  const normalized = normalizeOtpTarget(channel, target);
  const key = otpLimiterKey(channel, normalized);
  const raw = readStorage<number[]>(key, []);
  const { recent } = evaluateOtpTimestamps(Array.isArray(raw) ? raw : [], now);
  const next = [...recent, now];
  writeStorage(key, next);
  return evaluateOtpTimestamps(next, now).state;
}

/* ───────────── (b) Device & Session Registry ───────────── */

export interface DeviceSession {
  id: string;
  deviceName: string;
  browser: string;
  os: string;
  platform: string;
  userAgent: string;
  location: string;
  isCurrent: boolean;
  createdAt: number;
  lastActiveAt: number;
}

const CURRENT_SESSION_ID_KEY = `${PREFIX}.currentSessionId`;

function sessionsKey(userId?: string | null): string {
  return `${PREFIX}.sessions.${resolveSecurityScope(userId)}`;
}

function getOrCreateCurrentSessionId(): string {
  const existing = readStorage<string | null>(CURRENT_SESSION_ID_KEY, null);
  if (existing && typeof existing === 'string') return existing;
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `sess_${crypto.randomUUID().slice(0, 12)}`
      : `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  writeStorage(CURRENT_SESSION_ID_KEY, generated);
  return generated;
}

function detectClientEnvironment(): {
  browser: string;
  os: string;
  platform: string;
  userAgent: string;
  deviceName: string;
  location: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      browser: 'Web Client',
      os: 'Unknown OS',
      platform: 'web',
      userAgent: 'unknown',
      deviceName: 'Web Client',
      location: 'Local Session',
    };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || 'Web';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = platform || 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua) || /Mac/i.test(platform)) os = 'macOS';
  else if (/Windows/i.test(ua) || /Win/i.test(platform)) os = 'Windows';
  else if (/Linux/i.test(ua) || /Linux/i.test(platform)) os = 'Linux';

  let location = 'Current Browser';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) location = tz.replace(/_/g, ' ');
  } catch {
    /* ignore Intl timezone error */
  }

  return {
    browser,
    os,
    platform,
    userAgent: ua,
    deviceName: `${browser} on ${os}`,
    location,
  };
}

export function listSessions(userId?: string | null): DeviceSession[] {
  const currentId = getOrCreateCurrentSessionId();
  const rows = readStorage<DeviceSession[]>(sessionsKey(userId), []);
  if (!Array.isArray(rows)) return [];
  return rows
    .map((s) => ({ ...s, isCurrent: s.id === currentId }))
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      return b.lastActiveAt - a.lastActiveAt;
    });
}

export function registerCurrentSession(userId?: string | null): DeviceSession[] {
  const scope = resolveSecurityScope(userId);
  const currentId = getOrCreateCurrentSessionId();
  const env = detectClientEnvironment();
  const now = Date.now();
  const existing = readStorage<DeviceSession[]>(sessionsKey(scope), []);
  const list = Array.isArray(existing) ? existing : [];

  const idx = list.findIndex((s) => s.id === currentId);
  const nextEntry: DeviceSession = {
    id: currentId,
    deviceName: env.deviceName,
    browser: env.browser,
    os: env.os,
    platform: env.platform,
    userAgent: env.userAgent,
    location: env.location,
    isCurrent: true,
    createdAt: idx >= 0 ? list[idx].createdAt : now,
    lastActiveAt: now,
  };

  const updated = [nextEntry, ...list.filter((s) => s.id !== currentId)].slice(0, 12);
  writeStorage(sessionsKey(scope), updated);
  return listSessions(scope);
}

export function revokeSession(sessionId: string, userId?: string | null): DeviceSession[] {
  const scope = resolveSecurityScope(userId);
  const existing = readStorage<DeviceSession[]>(sessionsKey(scope), []);
  const filtered = (Array.isArray(existing) ? existing : []).filter((s) => s.id !== sessionId);
  writeStorage(sessionsKey(scope), filtered);
  return listSessions(scope);
}

/* ───────────── (c) Anti-Phishing Code Store ───────────── */

const ANTI_PHISHING_HINT_KEY = `${PREFIX}.antiPhishingHint`;

function antiPhishingKey(userId?: string | null): string {
  return `${PREFIX}.antiPhishing.${resolveSecurityScope(userId)}`;
}

interface AntiPhishingHint {
  code: string;
  scope: string;
}

export function getAntiPhishingCode(userId?: string | null): string | null {
  const val = readStorage<string | null>(antiPhishingKey(userId), null);
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

export function getLoginAntiPhishingCode(): string | null {
  const hint = readStorage<AntiPhishingHint | null>(ANTI_PHISHING_HINT_KEY, null);
  if (hint && typeof hint.code === 'string' && hint.code.trim().length > 0) {
    return hint.code.trim();
  }
  return getAntiPhishingCode('guest');
}

export function setAntiPhishingCode(code: string | null, userId?: string | null): string | null {
  const scope = resolveSecurityScope(userId);
  const cleaned = code ? code.trim().slice(0, 24) : '';
  if (!cleaned) {
    removeStorage(antiPhishingKey(scope));
    const hint = readStorage<AntiPhishingHint | null>(ANTI_PHISHING_HINT_KEY, null);
    if (hint && hint.scope === scope) {
      removeStorage(ANTI_PHISHING_HINT_KEY);
    }
    return null;
  }
  writeStorage(antiPhishingKey(scope), cleaned);
  writeStorage(ANTI_PHISHING_HINT_KEY, { code: cleaned, scope } satisfies AntiPhishingHint);
  return cleaned;
}

/* ───────────── (d) Withdrawal Whitelist Store ───────────── */

export interface WhitelistedAddress {
  id: string;
  coin: string;
  network: string;
  address: string;
  label: string;
  createdAt: number;
}

function whitelistEnabledKey(userId?: string | null): string {
  return `${PREFIX}.whitelistEnabled.${resolveSecurityScope(userId)}`;
}

function whitelistAddressesKey(userId?: string | null): string {
  return `${PREFIX}.whitelistAddresses.${resolveSecurityScope(userId)}`;
}

function normalizeChainAddress(address: string): string {
  const trimmed = address.trim();
  return trimmed.startsWith('0x') ? trimmed.toLowerCase() : trimmed;
}

export function isWhitelistEnabled(userId?: string | null): boolean {
  return Boolean(readStorage<boolean>(whitelistEnabledKey(userId), false));
}

export function setWhitelistEnabled(enabled: boolean, userId?: string | null): boolean {
  const next = Boolean(enabled);
  writeStorage(whitelistEnabledKey(userId), next);
  return next;
}

export function getWhitelistAddresses(userId?: string | null): WhitelistedAddress[] {
  const raw = readStorage<WhitelistedAddress[]>(whitelistAddressesKey(userId), []);
  return Array.isArray(raw) ? raw : [];
}

export function addWhitelistAddress(
  entry: { coin: string; network: string; address: string; label?: string },
  userId?: string | null,
): { ok: boolean; error?: string; addresses: WhitelistedAddress[] } {
  const scope = resolveSecurityScope(userId);
  const coin = entry.coin.trim().toUpperCase();
  const network = entry.network.trim().toUpperCase();
  const address = entry.address.trim();
  const label = (entry.label ?? '').trim() || `${coin} ${network} Wallet`;

  const existing = getWhitelistAddresses(scope);
  if (!coin || !network) {
    return { ok: false, error: 'Select both coin and network', addresses: existing };
  }
  if (address.length < 8) {
    return { ok: false, error: 'Enter a valid wallet address (min 8 characters)', addresses: existing };
  }

  const normAddr = normalizeChainAddress(address);
  const duplicate = existing.some(
    (item) =>
      item.coin.toUpperCase() === coin &&
      item.network.toUpperCase() === network &&
      normalizeChainAddress(item.address) === normAddr,
  );
  if (duplicate) {
    return {
      ok: false,
      error: `This ${coin} (${network}) address is already whitelisted`,
      addresses: existing,
    };
  }

  const next: WhitelistedAddress[] = [
    {
      id: `wl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      coin,
      network,
      address,
      label,
      createdAt: Date.now(),
    },
    ...existing,
  ];
  writeStorage(whitelistAddressesKey(scope), next);
  return { ok: true, addresses: next };
}

export function removeWhitelistAddress(id: string, userId?: string | null): WhitelistedAddress[] {
  const scope = resolveSecurityScope(userId);
  const next = getWhitelistAddresses(scope).filter((item) => item.id !== id);
  writeStorage(whitelistAddressesKey(scope), next);
  return next;
}

export function isAddressAllowed(
  coin: string,
  network: string,
  address: string,
  userId?: string | null,
): boolean {
  const scope = resolveSecurityScope(userId);
  if (!isWhitelistEnabled(scope)) return true;
  const trimmed = address.trim();
  if (!trimmed) return false;
  const normCoin = coin.trim().toUpperCase();
  const normNet = network.trim().toUpperCase();
  const normAddr = normalizeChainAddress(trimmed);
  return getWhitelistAddresses(scope).some(
    (item) =>
      item.coin.toUpperCase() === normCoin &&
      item.network.toUpperCase() === normNet &&
      normalizeChainAddress(item.address) === normAddr,
  );
}

/* ───────────── (e) TOTP Secret & Demo 6-Digit Verifier ───────────── */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(length = 16): string {
  const chars: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      chars.push(BASE32_ALPHABET[bytes[i] % BASE32_ALPHABET.length]);
    }
    return chars.join('');
  }
  for (let i = 0; i < length; i++) {
    chars.push(BASE32_ALPHABET[(i * 7 + 3) % BASE32_ALPHABET.length]);
  }
  return chars.join('');
}

function decodeBase32(secret: string): Uint8Array {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes: number[] = [];
  let buffer = 0;
  let bitsLeft = 0;
  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_ALPHABET.indexOf(clean[i]);
    if (val === -1) continue;
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      bytes.push((buffer >> bitsLeft) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function sha1(message: Uint8Array): Uint8Array {
  const ml = message.length;
  const withOneLen = ml + 1;
  const padLen = (64 - ((withOneLen + 8) % 64)) % 64;
  const padded = new Uint8Array(withOneLen + padLen + 8);
  padded.set(message);
  padded[ml] = 0x80;
  const bitLenHi = Math.floor((ml * 8) / 0x100000000);
  const bitLenLo = (ml * 8) >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLenHi, false);
  view.setUint32(padded.length - 4, bitLenLo, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      const t = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = ((t << 1) | (t >>> 31)) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = ((((a << 5) | (a >>> 27)) >>> 0) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function hmacSha1(keyBytes: Uint8Array, msg: Uint8Array): Uint8Array {
  const blockSize = 64;
  const normalizedKey = keyBytes.length > blockSize ? sha1(keyBytes) : keyBytes;
  const keyBlock = new Uint8Array(blockSize);
  keyBlock.set(normalizedKey);

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = keyBlock[i] ^ 0x5c;
    iKeyPad[i] = keyBlock[i] ^ 0x36;
  }

  const inner = new Uint8Array(blockSize + msg.length);
  inner.set(iKeyPad);
  inner.set(msg, blockSize);
  const innerHash = sha1(inner);

  const outer = new Uint8Array(blockSize + innerHash.length);
  outer.set(oKeyPad);
  outer.set(innerHash, blockSize);
  return sha1(outer);
}

/** RFC 6238 6-digit TOTP code for a Base32 secret. */
export function computeTotpCode(secret: string, stepOffset = 0, now = Date.now()): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(now / 30_000) + stepOffset;
  const counterBuf = new Uint8Array(8);
  const view = new DataView(counterBuf.buffer);
  const hi = Math.floor(counter / 0x100000000);
  const lo = counter >>> 0;
  view.setUint32(0, hi, false);
  view.setUint32(4, lo, false);

  const hmac = hmacSha1(key, counterBuf);
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function getTotpSecondsRemaining(now = Date.now()): number {
  return 30 - (Math.floor(now / 1000) % 30);
}

export function verifyTotpCode(secret: string, code: string, now = Date.now()): boolean {
  const cleaned = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;
  if (!secret || secret.trim().length < 8) return false;
  return (
    computeTotpCode(secret, 0, now) === cleaned ||
    computeTotpCode(secret, -1, now) === cleaned ||
    computeTotpCode(secret, 1, now) === cleaned
  );
}

/* ───────────── (f) Effective KYC Tier Helper ───────────── */

export type KycTier = 1 | 2;

function kycOverrideKey(userId?: string | null): string {
  return `${PREFIX}.kycVerifiedOverride.${resolveSecurityScope(userId)}`;
}

export function getLocalKycVerifiedOverride(userId?: string | null): boolean {
  return Boolean(readStorage<boolean>(kycOverrideKey(userId), false));
}

export function setLocalKycVerifiedOverride(verified: boolean, userId?: string | null): void {
  const key = kycOverrideKey(userId);
  if (verified) writeStorage(key, true);
  else removeStorage(key);
}

export function getEffectiveKycTier(
  profile: Pick<UserProfile, 'id' | 'kycStatus' | 'kycTier'> | null | undefined,
): KycTier {
  if (!profile) {
    return getLocalKycVerifiedOverride('guest') ? 2 : 1;
  }
  if (
    profile.kycStatus === 'verified' ||
    profile.kycTier >= 2 ||
    getLocalKycVerifiedOverride(profile.id)
  ) {
    return 2;
  }
  return 1;
}
