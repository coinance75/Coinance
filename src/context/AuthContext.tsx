import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { KycStatus, UserProfile, UserRole } from '@/types';
import { supabase } from '@/lib/supabase';
import {
  addWhitelistAddress as storeAddWhitelistAddress,
  getAntiPhishingCode,
  getEffectiveKycTier,
  getOtpRateLimitState,
  getWhitelistAddresses,
  isWhitelistEnabled as storeIsWhitelistEnabled,
  recordOtpSend,
  registerCurrentSession,
  revokeSession as storeRevokeSession,
  setAntiPhishingCode as storeSetAntiPhishingCode,
  setLocalKycVerifiedOverride,
  setWhitelistEnabled as storeSetWhitelistEnabled,
  removeWhitelistAddress as storeRemoveWhitelistAddress,
  type DeviceSession,
  type KycTier,
  type OtpRateLimitState,
  type WhitelistedAddress,
} from '@/utils/security';

export interface PhoneCountry {
  code: string;
  name: string;
  dialCode: string;
  flag: string;
  exactDigits?: number;
  placeholder: string;
}

export const COUNTRY_CODES: readonly PhoneCountry[] = [
  { code: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳', exactDigits: 10, placeholder: '98765 43210' },
  { code: 'US', name: 'United States', dialCode: '+1', flag: '🇺🇸', exactDigits: 10, placeholder: '415 555 0199' },
  { code: 'UK', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧', placeholder: '7700 900123' },
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪', exactDigits: 9, placeholder: '50 123 4567' },
  { code: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬', exactDigits: 8, placeholder: '8123 4567' },
  { code: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺', exactDigits: 9, placeholder: '412 345 678' },
  { code: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵', placeholder: '90 1234 5678' },
  { code: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪', placeholder: '1512 3456789' },
  { code: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷', exactDigits: 9, placeholder: '6 12 34 56 78' },
  { code: 'KR', name: 'South Korea', dialCode: '+82', flag: '🇰🇷', placeholder: '10 1234 5678' },
] as const;

export const DEFAULT_PHONE_COUNTRY = COUNTRY_CODES[0];

export function sanitizePhoneDigits(input: string): string {
  return input.replace(/\D/g, '').slice(0, 15);
}

export function validatePhoneDigits(
  country: PhoneCountry,
  rawDigits: string,
): { valid: true; digits: string; e164: string } | { valid: false; digits: string; error: string } {
  const digits = sanitizePhoneDigits(rawDigits);
  if (!digits) {
    return { valid: false, digits, error: 'Please enter a mobile number' };
  }
  if (country.dialCode === '+91' && digits.length !== 10) {
    return { valid: false, digits, error: 'Indian mobile numbers (+91) must be 10 digits' };
  }
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, digits, error: 'Mobile number must be between 7 and 15 digits' };
  }
  return { valid: true, digits, e164: `${country.dialCode}${digits}` };
}

export function splitE164Phone(phone: string | null | undefined): {
  country: PhoneCountry;
  digits: string;
} {
  if (!phone) {
    return { country: DEFAULT_PHONE_COUNTRY, digits: '' };
  }
  const normalized = phone.trim().replace(/\s+/g, '');
  // Match longest dial code first (e.g. +971 before +91 / +1).
  const sorted = [...COUNTRY_CODES].sort((a, b) => b.dialCode.length - a.dialCode.length);
  for (const c of sorted) {
    if (normalized.startsWith(c.dialCode)) {
      return {
        country: c,
        digits: sanitizePhoneDigits(normalized.slice(c.dialCode.length)),
      };
    }
  }
  return {
    country: DEFAULT_PHONE_COUNTRY,
    digits: sanitizePhoneDigits(normalized),
  };
}

interface AuthResult {
  ok: boolean;
  error?: string;
}

interface SendPhoneOtpResult extends AuthResult {
  smsConfigured?: boolean;
  rateLimit?: OtpRateLimitState;
}

interface SendEmailOtpResult extends AuthResult {
  rateLimit?: OtpRateLimitState;
}

interface SignUpOptions {
  phone?: string;
  referralCode?: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  loading: boolean;
  effectiveKycTier: KycTier;
  sessions: DeviceSession[];
  antiPhishingCode: string | null;
  whitelistEnabled: boolean;
  whitelistAddresses: WhitelistedAddress[];
  signUp: (
    email: string,
    password: string,
    displayName: string,
    options?: SignUpOptions,
  ) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  sendEmailOtp: (
    email: string,
    metadata?: { displayName?: string; referralCode?: string },
  ) => Promise<SendEmailOtpResult>;
  verifyEmailOtp: (email: string, token: string, displayName?: string) => Promise<AuthResult>;
  sendPhoneOtp: (
    phoneE164: string,
    metadata?: { displayName?: string; referralCode?: string },
  ) => Promise<SendPhoneOtpResult>;
  verifyPhoneOtp: (phoneE164: string, token: string, displayName?: string) => Promise<AuthResult>;
  signUpWithPhonePassword: (
    phoneE164: string,
    password: string,
    displayName: string,
    emailOptional?: string,
  ) => Promise<AuthResult>;
  signInWithPhonePassword: (phoneE164: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<AuthResult>;
  startKyc: () => Promise<AuthResult>;
  completeVerifiedKyc: (details?: {
    country?: string;
    fullName?: string;
    idNumber?: string;
  }) => Promise<AuthResult>;
  enable2FA: (secret: string) => Promise<AuthResult>;
  disable2FA: () => Promise<AuthResult>;
  revokeSession: (sessionId: string) => Promise<void>;
  updateAntiPhishingCode: (code: string | null) => void;
  setWhitelistEnabled: (enabled: boolean) => void;
  addWhitelistAddress: (entry: {
    coin: string;
    network: string;
    address: string;
    label?: string;
  }) => { ok: boolean; error?: string };
  removeWhitelistAddress: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STARTING_WALLETS: { asset: string; walletType: string; balance: number }[] = [
  { asset: 'USDT', walletType: 'funding', balance: 50_000 },
  { asset: 'USDT', walletType: 'spot', balance: 10_000 },
  { asset: 'USDT', walletType: 'futures', balance: 10_000 },
];

const PROFILE_SELECT_WITH_PHONE =
  'id, email, display_name, phone, role, kyc_status, kyc_tier, two_factor_enabled, two_factor_secret, country, frozen';
const PROFILE_SELECT_LEGACY =
  'id, email, display_name, role, kyc_status, kyc_tier, two_factor_enabled, two_factor_secret, country, frozen';

function isMissingPhoneColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42703' || err.code === 'PGRST204') return true;
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('phone') && (msg.includes('column') || msg.includes('schema cache'));
}

function isSmsProviderUnavailableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toLowerCase();
  if (code === 'sms_send_failed' || code === 'phone_provider_disabled' || code === 'otp_disabled') {
    return true;
  }
  const msg = (err.message ?? '').toLowerCase();
  return (
    msg.includes('unsupported phone provider') ||
    msg.includes('phone logins are disabled') ||
    msg.includes('phone signups are disabled') ||
    /phone.*provider.*disabled|phone.*auth.*disabled|sms.*(provider|not configured|disabled|failed)|twilio|messagebird|vonage|textlocal/.test(
      msg,
    )
  );
}

async function seedWallets(userId: string) {
  // Create initial wallets for a new user.
  const rows = STARTING_WALLETS.map((w) => ({
    user_id: userId,
    asset: w.asset,
    wallet_type: w.walletType,
    balance: w.balance,
  }));
  await supabase.from('wallets').upsert(rows, { onConflict: 'user_id,asset,wallet_type' });
}

async function ensureProfileAndWallets(
  authUser: User,
  overrides?: { email?: string | null; displayName?: string; phone?: string | null },
) {
  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', authUser.id)
    .maybeSingle();

  const resolvedPhone =
    overrides?.phone !== undefined
      ? overrides.phone
      : authUser.phone || (typeof authUser.user_metadata?.phone === 'string' ? authUser.user_metadata.phone : null);
  const resolvedDisplayName =
    overrides?.displayName?.trim() ||
    (typeof authUser.user_metadata?.display_name === 'string' ? authUser.user_metadata.display_name : '') ||
    'Trader';

  if (!existingProfile) {
    const baseRow = {
      id: authUser.id,
      email: overrides?.email !== undefined ? overrides.email : (authUser.email ?? null),
      display_name: resolvedDisplayName,
      role: 'user',
      kyc_status: 'unverified',
      kyc_tier: 0,
      two_factor_enabled: false,
      frozen: false,
    };

    const { error: insertWithPhoneErr } = await supabase.from('profiles').insert({
      ...baseRow,
      ...(resolvedPhone ? { phone: resolvedPhone } : {}),
    });

    if (insertWithPhoneErr && isMissingPhoneColumnError(insertWithPhoneErr)) {
      await supabase.from('profiles').insert(baseRow);
    }

    await seedWallets(authUser.id);
    return;
  }

  // Trigger on_auth_user_created may have created the row without `phone`; sync if provided.
  if (resolvedPhone || overrides?.displayName?.trim()) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (resolvedPhone) patch.phone = resolvedPhone;
    if (overrides?.displayName?.trim()) patch.display_name = overrides.displayName.trim();
    const { error: syncErr } = await supabase.from('profiles').update(patch).eq('id', authUser.id);
    if (syncErr && isMissingPhoneColumnError(syncErr) && patch.display_name) {
      await supabase
        .from('profiles')
        .update({ display_name: patch.display_name, updated_at: patch.updated_at })
        .eq('id', authUser.id);
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<DeviceSession[]>(() => registerCurrentSession('guest'));
  const [antiPhishingCode, setAntiPhishingCodeState] = useState<string | null>(() =>
    getAntiPhishingCode('guest'),
  );
  const [whitelistEnabled, setWhitelistEnabledState] = useState<boolean>(() =>
    storeIsWhitelistEnabled('guest'),
  );
  const [whitelistAddresses, setWhitelistAddressesState] = useState<WhitelistedAddress[]>(() =>
    getWhitelistAddresses('guest'),
  );
  const [kycTick, setKycTick] = useState(0);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const activeScopeId = session?.user?.id ?? 'guest';

  const syncSecurityForScope = useCallback((scopeId: string, registerDevice = false) => {
    const nextSessions = registerDevice ? registerCurrentSession(scopeId) : registerCurrentSession(scopeId);
    setSessions(nextSessions);
    setAntiPhishingCodeState(getAntiPhishingCode(scopeId));
    setWhitelistEnabledState(storeIsWhitelistEnabled(scopeId));
    setWhitelistAddressesState(getWhitelistAddresses(scopeId));
    setKycTick((t) => t + 1);
  }, []);

  const fetchProfile = useCallback(async (uid: string, authUser?: User | null) => {
    let row: Record<string, unknown> | null = null;
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT_WITH_PHONE)
      .eq('id', uid)
      .maybeSingle();

    if (error && isMissingPhoneColumnError(error)) {
      const legacyRes = await supabase
        .from('profiles')
        .select(PROFILE_SELECT_LEGACY)
        .eq('id', uid)
        .maybeSingle();
      if (legacyRes.error) return;
      row = legacyRes.data as Record<string, unknown> | null;
    } else if (error) {
      return;
    } else {
      row = data as Record<string, unknown> | null;
    }

    if (row) {
      const fallbackUser = authUser ?? sessionRef.current?.user ?? null;
      const metaPhone =
        typeof fallbackUser?.user_metadata?.phone === 'string' && fallbackUser.user_metadata.phone.trim()
          ? fallbackUser.user_metadata.phone.trim()
          : null;
      const dbPhone =
        typeof row.phone === 'string' && row.phone.trim() ? row.phone.trim() : null;
      const resolvedPhone = dbPhone ?? (fallbackUser?.phone || null) ?? metaPhone;

      setProfile({
        id: row.id as string,
        email: (row.email as string | null) ?? fallbackUser?.email ?? null,
        phone: resolvedPhone,
        displayName: (row.display_name as string | null) ?? null,
        role: row.role as UserRole,
        kycStatus: row.kyc_status as KycStatus,
        kycTier: row.kyc_tier as number,
        twoFactorEnabled: Boolean(row.two_factor_enabled),
        twoFactorSecret: (row.two_factor_secret as string | null) ?? null,
        country: (row.country as string | null) ?? null,
        frozen: Boolean(row.frozen ?? false),
      });
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      sessionRef.current = data.session;
      setSession(data.session);
      if (data.session?.user) {
        syncSecurityForScope(data.session.user.id, true);
        fetchProfile(data.session.user.id, data.session.user).finally(() => setLoading(false));
      } else {
        syncSecurityForScope('guest', true);
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      sessionRef.current = sess;
      setSession(sess);
      if (sess?.user) {
        syncSecurityForScope(sess.user.id, true);
        (async () => {
          await fetchProfile(sess.user.id, sess.user);
        })();
      } else {
        setProfile(null);
        syncSecurityForScope('guest', true);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [fetchProfile, syncSecurityForScope]);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      options?: SignUpOptions,
    ): Promise<AuthResult> => {
      const metadata: Record<string, string> = { display_name: displayName.trim() };
      if (options?.phone?.trim()) metadata.phone = options.phone.trim();
      if (options?.referralCode?.trim()) metadata.referral_code = options.referralCode.trim();

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: metadata },
      });
      if (error) return { ok: false, error: error.message };
      if (!data.user) return { ok: false, error: 'Sign-up failed' };

      if (data.session) {
        await ensureProfileAndWallets(data.user, {
          email,
          displayName: displayName.trim(),
          phone: options?.phone?.trim() || null,
        });
      }
      await fetchProfile(data.user.id, data.user);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };
      if (data.user) await fetchProfile(data.user.id, data.user);
      return { ok: true };
    },
    [fetchProfile],
  );

  const sendEmailOtp = useCallback(
    async (
      email: string,
      metadata?: { displayName?: string; referralCode?: string },
    ): Promise<SendEmailOtpResult> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) {
        return { ok: false, error: 'Please enter a valid email address' };
      }

      const limit = getOtpRateLimitState('email', normalizedEmail);
      if (!limit.allowed) {
        return { ok: false, error: limit.reason ?? 'Please wait before requesting another OTP', rateLimit: limit };
      }

      const userData: Record<string, string> = {};
      if (metadata?.displayName?.trim()) userData.display_name = metadata.displayName.trim();
      if (metadata?.referralCode?.trim()) userData.referral_code = metadata.referralCode.trim();

      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          data: Object.keys(userData).length > 0 ? userData : undefined,
        },
      });

      if (error) {
        return { ok: false, error: error.message, rateLimit: getOtpRateLimitState('email', normalizedEmail) };
      }
      const updatedLimit = recordOtpSend('email', normalizedEmail);
      return { ok: true, rateLimit: updatedLimit };
    },
    [],
  );

  const verifyEmailOtp = useCallback(
    async (email: string, token: string, displayName?: string): Promise<AuthResult> => {
      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: token.trim(),
        type: 'email',
      });
      if (error) return { ok: false, error: error.message };
      if (!data.user) return { ok: false, error: 'Email OTP verification failed' };

      let resolvedUser = data.user;
      if (data.session) {
        if (displayName?.trim()) {
          const { data: updatedMeta } = await supabase.auth.updateUser({
            data: { display_name: displayName.trim() },
          });
          if (updatedMeta.user) resolvedUser = updatedMeta.user;
        }
        await ensureProfileAndWallets(resolvedUser, {
          email: normalizedEmail,
          displayName: displayName?.trim() || undefined,
        });
        syncSecurityForScope(resolvedUser.id, true);
      }

      await fetchProfile(resolvedUser.id, resolvedUser);
      return { ok: true };
    },
    [fetchProfile, syncSecurityForScope],
  );

  const sendPhoneOtp = useCallback(
    async (
      phoneE164: string,
      metadata?: { displayName?: string; referralCode?: string },
    ): Promise<SendPhoneOtpResult> => {
      const limit = getOtpRateLimitState('phone', phoneE164);
      if (!limit.allowed) {
        return {
          ok: false,
          error: limit.reason ?? 'Please wait before requesting another OTP',
          rateLimit: limit,
        };
      }

      const userData: Record<string, string> = { phone: phoneE164 };
      if (metadata?.displayName?.trim()) userData.display_name = metadata.displayName.trim();
      if (metadata?.referralCode?.trim()) userData.referral_code = metadata.referralCode.trim();

      const { error } = await supabase.auth.signInWithOtp({
        phone: phoneE164,
        options: { data: userData },
      });

      if (error) {
        if (isSmsProviderUnavailableError(error)) {
          return {
            ok: false,
            smsConfigured: false,
            rateLimit: getOtpRateLimitState('phone', phoneE164),
            error:
              'SMS OTP delivery is not configured in this Supabase project. Switch to Mobile + Password or sign up with Email + Mobile Number.',
          };
        }
        return { ok: false, error: error.message, rateLimit: getOtpRateLimitState('phone', phoneE164) };
      }
      const updatedLimit = recordOtpSend('phone', phoneE164);
      return { ok: true, smsConfigured: true, rateLimit: updatedLimit };
    },
    [],
  );

  const verifyPhoneOtp = useCallback(
    async (phoneE164: string, token: string, displayName?: string): Promise<AuthResult> => {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: phoneE164,
        token: token.trim(),
        type: 'sms',
      });
      if (error) return { ok: false, error: error.message };
      if (!data.user) return { ok: false, error: 'OTP verification failed' };

      let resolvedUser = data.user;
      if (data.session) {
        if (displayName?.trim()) {
          const { data: updatedMeta } = await supabase.auth.updateUser({
            data: { display_name: displayName.trim(), phone: phoneE164 },
          });
          if (updatedMeta.user) resolvedUser = updatedMeta.user;
        }
        await ensureProfileAndWallets(resolvedUser, {
          displayName: displayName?.trim() || undefined,
          phone: phoneE164,
        });
      }

      await fetchProfile(resolvedUser.id, resolvedUser);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signUpWithPhonePassword = useCallback(
    async (
      phoneE164: string,
      password: string,
      displayName: string,
      emailOptional?: string,
    ): Promise<AuthResult> => {
      const metadata: Record<string, string> = {
        display_name: displayName.trim(),
        phone: phoneE164,
      };
      if (emailOptional?.trim()) {
        metadata.contact_email = emailOptional.trim();
      }

      const { data, error } = await supabase.auth.signUp({
        phone: phoneE164,
        password,
        options: { data: metadata },
      });

      if (error) {
        if (isSmsProviderUnavailableError(error)) {
          return {
            ok: false,
            error:
              'Phone auth / SMS provider must be enabled in Supabase Auth settings, or sign up with Email + optional Mobile Number.',
          };
        }
        return { ok: false, error: error.message };
      }
      if (!data.user) return { ok: false, error: 'Mobile sign-up failed' };

      if (data.session) {
        await ensureProfileAndWallets(data.user, {
          email: emailOptional?.trim() || null,
          displayName: displayName.trim(),
          phone: phoneE164,
        });
      }
      await fetchProfile(data.user.id, data.user);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signInWithPhonePassword = useCallback(
    async (phoneE164: string, password: string): Promise<AuthResult> => {
      const { data, error } = await supabase.auth.signInWithPassword({
        phone: phoneE164,
        password,
      });
      if (error) {
        if (isSmsProviderUnavailableError(error)) {
          return {
            ok: false,
            error:
              'Phone authentication is not enabled in Supabase Auth settings. Sign in with Email or enable the Phone provider in Supabase.',
          };
        }
        return { ok: false, error: error.message };
      }
      if (data.user) await fetchProfile(data.user.id, data.user);
      return { ok: true };
    },
    [fetchProfile],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
    syncSecurityForScope('guest', true);
  }, [syncSecurityForScope]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>): Promise<AuthResult> => {
      if (!session?.user) return { ok: false, error: 'Not authenticated' };
      const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.displayName !== undefined) dbPatch.display_name = patch.displayName;
      if (patch.country !== undefined) dbPatch.country = patch.country;
      if (patch.twoFactorEnabled !== undefined) dbPatch.two_factor_enabled = patch.twoFactorEnabled;
      if (patch.twoFactorSecret !== undefined) dbPatch.two_factor_secret = patch.twoFactorSecret;

      const hasPhonePatch = patch.phone !== undefined;
      const normalizedPhone = hasPhonePatch ? (patch.phone ? patch.phone.trim() : null) : undefined;
      if (hasPhonePatch) {
        dbPatch.phone = normalizedPhone;
      }

      const { error } = await supabase.from('profiles').update(dbPatch).eq('id', session.user.id);
      let resolvedUser: User = session.user;

      if (error && hasPhonePatch && isMissingPhoneColumnError(error)) {
        const restPatch = { ...dbPatch };
        delete restPatch.phone;
        if (Object.keys(restPatch).length > 1) {
          const retry = await supabase.from('profiles').update(restPatch).eq('id', session.user.id);
          if (retry.error) return { ok: false, error: retry.error.message };
        }
        const { data: metaRes, error: metaErr } = await supabase.auth.updateUser({
          data: { phone: normalizedPhone },
        });
        if (metaErr) return { ok: false, error: metaErr.message };
        if (metaRes.user) resolvedUser = metaRes.user;
      } else if (error) {
        return { ok: false, error: error.message };
      } else if (hasPhonePatch) {
        const { data: metaRes } = await supabase.auth.updateUser({
          data: { phone: normalizedPhone },
        });
        if (metaRes.user) resolvedUser = metaRes.user;
      }

      await fetchProfile(session.user.id, resolvedUser);
      return { ok: true };
    },
    [session, fetchProfile],
  );

  const startKyc = useCallback(async (): Promise<AuthResult> => {
    if (!session?.user) return { ok: false, error: 'Not authenticated' };
    const { error } = await supabase.rpc('submit_kyc', { p_country: profile?.country ?? null });
    if (error) return { ok: false, error: error.message };
    await fetchProfile(session.user.id, session.user);
    return { ok: true };
  }, [session, profile?.country, fetchProfile]);

  const completeVerifiedKyc = useCallback(
    async (details?: { country?: string; fullName?: string; idNumber?: string }): Promise<AuthResult> => {
      const targetCountry = details?.country?.trim() || profile?.country || null;
      const scopeId = session?.user?.id ?? 'guest';

      if (session?.user) {
        try {
          if (profile?.kycStatus === 'unverified') {
            await supabase.rpc('submit_kyc', { p_country: targetCountry });
          }
          const profilePatch: Record<string, unknown> = {
            kyc_status: 'verified',
            kyc_tier: 2,
            updated_at: new Date().toISOString(),
          };
          if (targetCountry) profilePatch.country = targetCountry;
          await supabase.from('profiles').update(profilePatch).eq('id', session.user.id);
        } catch {
          /* offline/RLS fallback handled cleanly below */
        }
        setLocalKycVerifiedOverride(true, session.user.id);
        setKycTick((t) => t + 1);
        await fetchProfile(session.user.id, session.user);
        return { ok: true };
      }

      setLocalKycVerifiedOverride(true, scopeId);
      setKycTick((t) => t + 1);
      return { ok: true };
    },
    [session, profile?.country, profile?.kycStatus, fetchProfile],
  );

  const enable2FA = useCallback(
    async (secret: string): Promise<AuthResult> => {
      return updateProfile({ twoFactorEnabled: true, twoFactorSecret: secret });
    },
    [updateProfile],
  );

  const disable2FA = useCallback(async (): Promise<AuthResult> => {
    return updateProfile({ twoFactorEnabled: false, twoFactorSecret: null });
  }, [updateProfile]);

  const revokeSession = useCallback(
    async (sessionId: string): Promise<void> => {
      const target = sessions.find((s) => s.id === sessionId);
      const next = storeRevokeSession(sessionId, activeScopeId);
      setSessions(next);
      if (target?.isCurrent && sessionRef.current?.user) {
        await signOut();
      }
    },
    [sessions, activeScopeId, signOut],
  );

  const updateAntiPhishingCode = useCallback(
    (code: string | null) => {
      const saved = storeSetAntiPhishingCode(code, activeScopeId);
      setAntiPhishingCodeState(saved);
    },
    [activeScopeId],
  );

  const setWhitelistEnabled = useCallback(
    (enabled: boolean) => {
      const next = storeSetWhitelistEnabled(enabled, activeScopeId);
      setWhitelistEnabledState(next);
    },
    [activeScopeId],
  );

  const addWhitelistAddress = useCallback(
    (entry: { coin: string; network: string; address: string; label?: string }) => {
      const res = storeAddWhitelistAddress(entry, activeScopeId);
      setWhitelistAddressesState(res.addresses);
      return { ok: res.ok, error: res.error };
    },
    [activeScopeId],
  );

  const removeWhitelistAddress = useCallback(
    (id: string) => {
      const next = storeRemoveWhitelistAddress(id, activeScopeId);
      setWhitelistAddressesState(next);
    },
    [activeScopeId],
  );

  const isAdmin = profile?.role === 'admin';

  const effectiveKycTier = useMemo<KycTier>(() => {
    void kycTick;
    return getEffectiveKycTier(profile);
  }, [profile, kycTick]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isAdmin,
      loading,
      effectiveKycTier,
      sessions,
      antiPhishingCode,
      whitelistEnabled,
      whitelistAddresses,
      signUp,
      signIn,
      sendEmailOtp,
      verifyEmailOtp,
      sendPhoneOtp,
      verifyPhoneOtp,
      signUpWithPhonePassword,
      signInWithPhonePassword,
      signOut,
      updateProfile,
      startKyc,
      completeVerifiedKyc,
      enable2FA,
      disable2FA,
      revokeSession,
      updateAntiPhishingCode,
      setWhitelistEnabled,
      addWhitelistAddress,
      removeWhitelistAddress,
    }),
    [
      session,
      profile,
      isAdmin,
      loading,
      effectiveKycTier,
      sessions,
      antiPhishingCode,
      whitelistEnabled,
      whitelistAddresses,
      signUp,
      signIn,
      sendEmailOtp,
      verifyEmailOtp,
      sendPhoneOtp,
      verifyPhoneOtp,
      signUpWithPhonePassword,
      signInWithPhonePassword,
      signOut,
      updateProfile,
      startKyc,
      completeVerifiedKyc,
      enable2FA,
      disable2FA,
      revokeSession,
      updateAntiPhishingCode,
      setWhitelistEnabled,
      addWhitelistAddress,
      removeWhitelistAddress,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
