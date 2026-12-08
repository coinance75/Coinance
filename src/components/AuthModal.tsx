import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Mail,
  Lock,
  User,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  ChevronDown,
  Gift,
  Check,
  ArrowLeft,
  Fingerprint,
  Info,
  CheckCircle2,
  Smartphone,
  Search,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  DEFAULT_PHONE_COUNTRY,
  sanitizePhoneDigits,
  splitE164Phone,
  useAuth,
  validatePhoneDigits,
  type PhoneCountry,
} from '@/context/AuthContext';
import {
  OTP_MAX_REQUESTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  getLoginAntiPhishingCode,
  getOtpRateLimitState,
} from '@/utils/security';
import { supabase } from '@/lib/supabase';
import { AuthBrandPanel } from '@/components/auth/AuthBrandPanel';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { CoinanceLogo } from '@/components/CoinanceLogo';

export { ProfileDrawer } from '@/components/auth/ProfileDrawer';

export interface AuthModalPrefill {
  email?: string;
  phone?: string;
  channel?: 'email' | 'phone';
  nonce?: number;
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'signup';
  prefill?: AuthModalPrefill | null;
}

type AuthChannel = 'email' | 'phone';
type AuthMethod = 'otp' | 'password';

const REMEMBER_EMAIL_KEY = 'coinance.rememberEmail.v1';
const LEGACY_REMEMBER_EMAIL_KEY = 'novax.rememberEmail.v1';
const REMEMBER_PHONE_KEY = 'coinance.rememberPhone.v1';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RESEND_SECONDS = OTP_RESEND_COOLDOWN_SECONDS;

interface RememberedPhone {
  dialCode: string;
  digits: string;
}

function readRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? localStorage.getItem(LEGACY_REMEMBER_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

function readRememberedPhone(): RememberedPhone | null {
  try {
    const raw = localStorage.getItem(REMEMBER_PHONE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedPhone>;
    if (typeof parsed.dialCode === 'string' && typeof parsed.digits === 'string' && parsed.digits) {
      return { dialCode: parsed.dialCode, digits: sanitizePhoneDigits(parsed.digits) };
    }
    return null;
  } catch {
    return null;
  }
}

function resolveCountryByDialCode(dialCode?: string): PhoneCountry {
  if (!dialCode) return DEFAULT_PHONE_COUNTRY;
  return COUNTRY_CODES.find((c) => c.dialCode === dialCode) ?? DEFAULT_PHONE_COUNTRY;
}

export function AuthModal({ open, onClose, initialMode = 'login', prefill = null }: AuthModalProps) {
  const initialRememberedEmail = readRememberedEmail();
  const initialRememberedPhone = readRememberedPhone();

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [view, setView] = useState<'auth' | 'forgot'>('auth');
  const [authChannel, setAuthChannel] = useState<AuthChannel>(() =>
    !initialRememberedEmail && initialRememberedPhone ? 'phone' : 'email',
  );
  const [emailMethod, setEmailMethod] = useState<AuthMethod>('password');
  const [phoneMethod, setPhoneMethod] = useState<AuthMethod>('otp');

  const [email, setEmail] = useState<string>(initialRememberedEmail);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(() =>
    resolveCountryByDialCode(initialRememberedPhone?.dialCode),
  );
  const [phoneDigits, setPhoneDigits] = useState<string>(initialRememberedPhone?.digits ?? '');
  const [optionalPhoneDigits, setOptionalPhoneDigits] = useState<string>('');
  const [optionalPhoneCountry, setOptionalPhoneCountry] = useState<PhoneCountry>(DEFAULT_PHONE_COUNTRY);

  const [rememberMe, setRememberMe] = useState<boolean>(() =>
    Boolean(initialRememberedEmail || initialRememberedPhone),
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [smsFallbackNotice, setSmsFallbackNotice] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [referralOpen, setReferralOpen] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [resetFallbackNote, setResetFallbackNote] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const {
    signIn,
    signUp,
    sendEmailOtp,
    verifyEmailOtp,
    sendPhoneOtp,
    verifyPhoneOtp,
    signUpWithPhonePassword,
    signInWithPhonePassword,
    antiPhishingCode,
  } = useAuth();

  const loginAntiPhishing = useMemo(() => {
    if (!open) return null;
    return antiPhishingCode ?? getLoginAntiPhishingCode();
  }, [open, antiPhishingCode]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setView('auth');
    setError(null);
    setSmsFallbackNotice(null);
    setResetSentTo(null);
    setResetFallbackNote(null);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || !prefill) return;
    if (prefill.channel === 'phone' || (prefill.phone && !prefill.email)) {
      const rawPhone = (prefill.phone ?? '').trim();
      setAuthChannel('phone');
      if (rawPhone.startsWith('+')) {
        const parsed = splitE164Phone(rawPhone);
        setPhoneCountry(parsed.country);
        setPhoneDigits(parsed.digits);
      } else {
        setPhoneDigits(sanitizePhoneDigits(rawPhone));
      }
    } else if (prefill.email) {
      setAuthChannel('email');
      setEmail(prefill.email.trim());
    }
    setOtpSentTo(null);
    setOtpCode('');
  }, [open, prefill]);

  useEffect(() => {
    const handleOpenAuthDetail = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          mode?: 'login' | 'signup';
          channel?: 'email' | 'phone';
          email?: string;
          phone?: string;
          prefill?: string;
          identifier?: string;
          value?: string;
        } | undefined>
      ).detail;
      if (!detail) return;
      if (detail.mode === 'login' || detail.mode === 'signup') {
        setMode(detail.mode);
      }
      const raw = (detail.email ?? detail.phone ?? detail.prefill ?? detail.identifier ?? detail.value ?? '').trim();
      if (!raw) return;
      const isPhone =
        detail.channel === 'phone' ||
        Boolean(detail.phone) ||
        (!detail.email && !raw.includes('@') && /^[\d+\s()-]{4,}$/.test(raw));
      if (isPhone) {
        setAuthChannel('phone');
        if (raw.startsWith('+')) {
          const parsed = splitE164Phone(raw);
          setPhoneCountry(parsed.country);
          setPhoneDigits(parsed.digits);
        } else {
          setPhoneDigits(sanitizePhoneDigits(raw));
        }
      } else {
        setAuthChannel('email');
        setEmail(raw);
      }
      setOtpSentTo(null);
      setOtpCode('');
    };
    window.addEventListener('coinance:open-auth', handleOpenAuthDetail);
    return () => window.removeEventListener('coinance:open-auth', handleOpenAuthDetail);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = window.setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [otpCooldown]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const triggerInfoToast = (msg: string) => {
    setInfoToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setInfoToast(null);
    }, 3600);
  };

  const resetForm = (keepRemembered = false) => {
    const remEmail = keepRemembered ? readRememberedEmail() : '';
    const remPhone = keepRemembered ? readRememberedPhone() : null;
    setEmail(remEmail);
    setPhoneCountry(resolveCountryByDialCode(remPhone?.dialCode));
    setPhoneDigits(remPhone?.digits ?? '');
    setOptionalPhoneDigits('');
    setOptionalPhoneCountry(DEFAULT_PHONE_COUNTRY);
    setPassword('');
    setShowPassword(false);
    setOtpCode('');
    setOtpSentTo(null);
    setOtpCooldown(0);
    setSmsFallbackNotice(null);
    setDisplayName('');
    setReferralCode('');
    setReferralOpen(false);
    setAcceptedTerms(false);
    setError(null);
    setResetSentTo(null);
    setResetFallbackNote(null);
    setView('auth');
  };

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setView('auth');
    setError(null);
    setSmsFallbackNotice(null);
    setOtpSentTo(null);
    setOtpCode('');
    setResetSentTo(null);
    setResetFallbackNote(null);
  };

  const switchChannel = (nextChannel: AuthChannel) => {
    setAuthChannel(nextChannel);
    setError(null);
    setSmsFallbackNotice(null);
    setOtpSentTo(null);
    setOtpCode('');
  };

  const switchEmailMethod = (nextMethod: AuthMethod) => {
    setEmailMethod(nextMethod);
    setError(null);
    setSmsFallbackNotice(null);
    setOtpSentTo(null);
    setOtpCode('');
  };

  const switchPhoneMethod = (nextMethod: AuthMethod) => {
    setPhoneMethod(nextMethod);
    setError(null);
    setSmsFallbackNotice(null);
    setOtpSentTo(null);
    setOtpCode('');
  };

  const persistRememberedEmail = (targetEmail: string, shouldRemember: boolean) => {
    try {
      if (shouldRemember && targetEmail.trim()) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, targetEmail.trim());
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
        localStorage.removeItem(LEGACY_REMEMBER_EMAIL_KEY);
      }
    } catch {
      /* ignore storage errors */
    }
  };

  const persistRememberedPhone = (country: PhoneCountry, digits: string, shouldRemember: boolean) => {
    try {
      const clean = sanitizePhoneDigits(digits);
      if (shouldRemember && clean) {
        localStorage.setItem(REMEMBER_PHONE_KEY, JSON.stringify({ dialCode: country.dialCode, digits: clean }));
      } else {
        localStorage.removeItem(REMEMBER_PHONE_KEY);
      }
    } catch {
      /* ignore storage errors */
    }
  };

  const handleRememberToggle = () => {
    const next = !rememberMe;
    setRememberMe(next);
    if (!next) {
      persistRememberedEmail('', false);
      persistRememberedPhone(phoneCountry, '', false);
    } else if (authChannel === 'email' && email.trim()) {
      persistRememberedEmail(email, true);
    } else if (authChannel === 'phone' && phoneDigits.trim()) {
      persistRememberedPhone(phoneCountry, phoneDigits, true);
    }
  };

  const phoneValidation = useMemo(
    () => validatePhoneDigits(phoneCountry, phoneDigits),
    [phoneCountry, phoneDigits],
  );

  const optionalPhoneValidation = useMemo(
    () => (optionalPhoneDigits ? validatePhoneDigits(optionalPhoneCountry, optionalPhoneDigits) : null),
    [optionalPhoneCountry, optionalPhoneDigits],
  );

  const isOtpFlow =
    (authChannel === 'email' && emailMethod === 'otp') ||
    (authChannel === 'phone' && phoneMethod === 'otp');

  const activeOtpTarget = useMemo(() => {
    if (authChannel === 'email') {
      const trimmed = email.trim().toLowerCase();
      return EMAIL_REGEX.test(trimmed) ? trimmed : '';
    }
    return phoneValidation.valid ? phoneValidation.e164 : '';
  }, [authChannel, email, phoneValidation]);

  const otpRateLimit = useMemo(() => {
    void otpCooldown;
    void otpSentTo;
    void loading;
    if (!isOtpFlow || !activeOtpTarget) return null;
    return getOtpRateLimitState(authChannel, activeOtpTarget);
  }, [isOtpFlow, authChannel, activeOtpTarget, otpCooldown, otpSentTo, loading]);

  useEffect(() => {
    if (!isOtpFlow || !activeOtpTarget) {
      setOtpCooldown(0);
      return;
    }
    const state = getOtpRateLimitState(authChannel, activeOtpTarget);
    setOtpCooldown(state.remainingCooldownSeconds);
  }, [isOtpFlow, authChannel, activeOtpTarget]);

  const handleSendEmailOtp = async () => {
    setError(null);
    setSmsFallbackNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    if (mode === 'signup') {
      if (displayName.trim().length < 2) {
        setError('Display name must be at least 2 characters');
        return;
      }
      if (!acceptedTerms) {
        setError('Please accept the Terms of Service and Privacy Policy to continue');
        return;
      }
    }

    const preCheck = getOtpRateLimitState('email', trimmedEmail);
    if (!preCheck.allowed) {
      setOtpCooldown(preCheck.remainingCooldownSeconds);
      setError(preCheck.reason ?? 'Please wait before requesting another verification code');
      return;
    }

    setLoading(true);
    const res = await sendEmailOtp(
      trimmedEmail,
      mode === 'signup'
        ? {
            displayName: displayName.trim(),
            referralCode: referralCode.trim() || undefined,
          }
        : undefined,
    );
    setLoading(false);

    if (res.ok) {
      setOtpSentTo(trimmedEmail);
      setOtpCooldown(res.rateLimit?.remainingCooldownSeconds || OTP_RESEND_SECONDS);
      setOtpCode('');
      return;
    }

    if (res.rateLimit) {
      setOtpCooldown(res.rateLimit.remainingCooldownSeconds);
    }
    setError(res.error ?? 'Failed to send email verification code');
  };

  const handleSendOtp = async () => {
    setError(null);
    setSmsFallbackNotice(null);

    if (mode === 'signup') {
      if (displayName.trim().length < 2) {
        setError('Display name must be at least 2 characters');
        return;
      }
      if (!acceptedTerms) {
        setError('Please accept the Terms of Service and Privacy Policy to continue');
        return;
      }
    }

    if (!phoneValidation.valid) {
      setError(phoneValidation.error);
      return;
    }

    const preCheck = getOtpRateLimitState('phone', phoneValidation.e164);
    if (!preCheck.allowed) {
      setOtpCooldown(preCheck.remainingCooldownSeconds);
      setError(preCheck.reason ?? 'Please wait before requesting another verification code');
      return;
    }

    setLoading(true);
    const res = await sendPhoneOtp(
      phoneValidation.e164,
      mode === 'signup'
        ? {
            displayName: displayName.trim(),
            referralCode: referralCode.trim() || undefined,
          }
        : undefined,
    );
    setLoading(false);

    if (res.ok) {
      setOtpSentTo(phoneValidation.e164);
      setOtpCooldown(res.rateLimit?.remainingCooldownSeconds || OTP_RESEND_SECONDS);
      setOtpCode('');
      return;
    }

    if (res.rateLimit) {
      setOtpCooldown(res.rateLimit.remainingCooldownSeconds);
    }

    if (res.smsConfigured === false) {
      setSmsFallbackNotice(
        res.error ??
          'SMS OTP delivery is not configured in this Supabase environment. Switch to Mobile + Password or Email + Mobile Number.',
      );
    } else {
      setError(res.error ?? 'Failed to send verification code');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmsFallbackNotice(null);

    // ─── Mobile Number flows ───
    if (authChannel === 'phone') {
      if (!phoneValidation.valid) {
        setError(phoneValidation.error);
        return;
      }

      if (phoneMethod === 'otp') {
        if (!otpSentTo) {
          await handleSendOtp();
          return;
        }
        if (otpCode.trim().length !== 6) {
          setError('Please enter the 6-digit SMS verification code');
          return;
        }
        setLoading(true);
        const res = await verifyPhoneOtp(
          otpSentTo,
          otpCode,
          mode === 'signup' ? displayName.trim() : undefined,
        );
        setLoading(false);
        if (res.ok) {
          persistRememberedPhone(phoneCountry, phoneDigits, rememberMe);
          onClose();
          resetForm(rememberMe);
        } else {
          setError(res.error ?? 'Invalid or expired verification code');
        }
        return;
      }

      // Mobile + Password flow
      if (mode === 'login') {
        setLoading(true);
        const res = await signInWithPhonePassword(phoneValidation.e164, password);
        setLoading(false);
        if (res.ok) {
          persistRememberedPhone(phoneCountry, phoneDigits, rememberMe);
          onClose();
          resetForm(rememberMe);
        } else {
          setError(res.error ?? 'Mobile login failed');
        }
        return;
      }

      if (displayName.trim().length < 2) {
        setError('Display name must be at least 2 characters');
        return;
      }
      if (!acceptedTerms) {
        setError('Please accept the Terms of Service and Privacy Policy to continue');
        return;
      }

      setLoading(true);
      const res = await signUpWithPhonePassword(phoneValidation.e164, password, displayName.trim());
      setLoading(false);
      if (res.ok) {
        persistRememberedPhone(phoneCountry, phoneDigits, rememberMe);
        onClose();
        resetForm(rememberMe);
      } else {
        setError(res.error ?? 'Mobile sign-up failed');
      }
      return;
    }

    // ─── Email flows ───
    if (emailMethod === 'otp') {
      const trimmedEmail = email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(trimmedEmail)) {
        setError('Please enter a valid email address');
        return;
      }
      if (!otpSentTo) {
        await handleSendEmailOtp();
        return;
      }
      if (otpCode.trim().length !== 6) {
        setError('Please enter the 6-digit email verification code');
        return;
      }
      setLoading(true);
      const res = await verifyEmailOtp(
        otpSentTo,
        otpCode,
        mode === 'signup' ? displayName.trim() : undefined,
      );
      setLoading(false);
      if (res.ok) {
        persistRememberedEmail(trimmedEmail, rememberMe);
        onClose();
        resetForm(rememberMe);
      } else {
        setError(res.error ?? 'Invalid or expired email verification code');
      }
      return;
    }

    if (mode === 'login') {
      setLoading(true);
      const res = await signIn(email, password);
      setLoading(false);
      if (res.ok) {
        persistRememberedEmail(email, rememberMe);
        onClose();
        resetForm(rememberMe);
      } else {
        setError(res.error ?? 'Login failed');
      }
      return;
    }

    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters');
      return;
    }
    if (optionalPhoneDigits && optionalPhoneValidation && !optionalPhoneValidation.valid) {
      setError(optionalPhoneValidation.error);
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service and Privacy Policy to continue');
      return;
    }

    setLoading(true);
    const res = await signUp(email, password, displayName, {
      phone: optionalPhoneValidation?.valid ? optionalPhoneValidation.e164 : undefined,
      referralCode: referralCode.trim() || undefined,
    });
    setLoading(false);
    if (res.ok) {
      persistRememberedEmail(email, rememberMe);
      onClose();
      resetForm(rememberMe);
    } else {
      setError(res.error ?? 'Sign-up failed');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSentTo(null);
    setResetFallbackNote(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: window.location.origin,
      });
      if (resetError) {
        setResetFallbackNote(
          `${resetError.message}. If password reset email is not configured in this environment, contact support or sign in with your existing credentials.`,
        );
      } else {
        setResetSentTo(trimmedEmail);
      }
    } catch {
      setResetFallbackNote(
        'Unable to reach the reset service right now. Please check your connection or try again later.',
      );
    } finally {
      setLoading(false);
    }
  };

  const primaryButtonLabel = (() => {
    if (isOtpFlow) {
      return otpSentTo ? 'Verify & Continue' : 'Send OTP Code';
    }
    return mode === 'login' ? 'Log In' : 'Create Account';
  })();

  const isOtpSendLocked = Boolean(
    isOtpFlow && !otpSentTo && otpRateLimit && !otpRateLimit.allowed,
  );

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[65] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Coinance authentication"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/80"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-line bg-bg-card shadow-2xl dark:border-[#22252C] dark:bg-[#121316] sm:max-h-[90vh] sm:rounded-2xl md:flex-row"
          >
            {/* Left institutional brand panel (md+) */}
            <AuthBrandPanel />

            {/* Right form panel */}
            <div className="relative flex flex-1 flex-col overflow-y-auto thin-scroll ios-scroll safe-bottom">
              {/* Mobile sheet handle */}
              <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-line" />
              </div>

              <div className="flex flex-1 flex-col p-5 sm:p-7 md:p-8">
                {/* Panel header */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="mb-2 flex items-center md:hidden">
                      <CoinanceLogo size={28} wordmarkClassName="text-base" />
                    </div>
                    <h3 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                      {view === 'forgot'
                        ? 'Reset your password'
                        : mode === 'login'
                          ? 'Welcome back'
                          : 'Create your account'}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      {view === 'forgot'
                        ? 'Enter your email and we will send a secure recovery link.'
                        : mode === 'login'
                          ? 'Sign in with Email or Mobile Number to access Spot, 125x Futures & unified wallets.'
                          : 'Get started with $50,000 demo funds using Email or Mobile Number.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close authentication modal"
                    className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {view === 'forgot' ? (
                  <div className="mt-6 flex flex-1 flex-col">
                    <button
                      type="button"
                      onClick={() => {
                        setView('auth');
                        setError(null);
                        setResetSentTo(null);
                        setResetFallbackNote(null);
                      }}
                      className="mb-4 inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-brand"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back to Log In
                    </button>

                    {resetSentTo ? (
                      <div className="rounded-2xl border border-bull/30 bg-bull/10 p-4">
                        <div className="flex items-start gap-3">
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-bull" />
                          <div>
                            <div className="text-sm font-semibold text-white">Check your inbox</div>
                            <p className="mt-1 text-xs leading-relaxed text-muted">
                              If an account exists for <span className="font-semibold text-white">{resetSentTo}</span>,
                              we&apos;ve sent a password reset link.
                            </p>
                            <button
                              type="button"
                              onClick={() => switchMode('login')}
                              className="mt-3 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                            >
                              Return to Log In
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleForgotSubmit} className="flex flex-col gap-4">
                        <LabeledInput
                          id="auth-reset-email"
                          label="Email address"
                          icon={<Mail className="h-4 w-4 text-muted" />}
                          type="email"
                          placeholder="trader@coinance.in"
                          value={email}
                          onChange={setEmail}
                          autoComplete="email"
                          required
                        />

                        {error && <ErrorBanner message={error} />}

                        {resetFallbackNote && (
                          <div className="flex items-start gap-2 rounded-xl border border-line bg-bg-elevate px-3.5 py-2.5 text-xs leading-relaxed text-white dark:border-[#22252C] dark:bg-[#1E2026]">
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand dark:text-lime" />
                            <span>{resetFallbackNote}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={loading}
                          className="flex items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                        >
                          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                          Send Reset Link
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Animated Log In / Sign Up pill switcher */}
                    <div
                      className="mt-5 grid grid-cols-2 rounded-xl border border-line bg-bg-input p-1 dark:border-[#22252C] dark:bg-[#1E2026]"
                      role="tablist"
                      aria-label="Authentication mode"
                    >
                      {(['login', 'signup'] as const).map((tab) => {
                        const active = mode === tab;
                        return (
                          <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => switchMode(tab)}
                            className={`relative z-10 rounded-lg py-2 text-xs font-semibold transition-colors sm:text-sm ${
                              active ? 'text-onBrand' : 'text-muted hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="auth-mode-pill"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 -z-10 rounded-lg bg-brand"
                              />
                            )}
                            {tab === 'login' ? 'Log In' : 'Sign Up'}
                          </button>
                        );
                      })}
                    </div>

                    {/* Email | Mobile Number segmented toggle */}
                    <div
                      className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-bg-input/60 p-1 dark:border-[#22252C] dark:bg-[#0A0B0D]"
                      role="tablist"
                      aria-label="Sign-in method"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authChannel === 'email'}
                        onClick={() => switchChannel('email')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          authChannel === 'email'
                            ? 'bg-bg-card text-white shadow-sm ring-1 ring-line'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5 text-brand" />
                        Email
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authChannel === 'phone'}
                        onClick={() => switchChannel('phone')}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          authChannel === 'phone'
                            ? 'bg-bg-card text-white shadow-sm ring-1 ring-line'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5 text-brand" />
                        Mobile Number
                      </button>
                    </div>

                    <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
                      {mode === 'login' && loginAntiPhishing && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-bull/30 bg-bull/10 px-3 py-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-bull">
                            <ShieldCheck className="h-4 w-4 shrink-0" />
                            Anti-Phishing Code
                          </span>
                          <span className="rounded-md border border-bull/30 bg-bg-card px-2 py-0.5 font-mono text-xs font-bold tracking-wide text-white">
                            {loginAntiPhishing}
                          </span>
                        </div>
                      )}

                      {mode === 'signup' && (
                        <LabeledInput
                          id="auth-display-name"
                          label="Display name"
                          icon={<User className="h-4 w-4 text-muted" />}
                          type="text"
                          placeholder="Satoshi Nakamoto"
                          value={displayName}
                          onChange={setDisplayName}
                          autoComplete="name"
                        />
                      )}

                      {authChannel === 'email' ? (
                        <>
                          {/* Sub-mode toggle for Email: OTP Code vs Password */}
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg-input/50 px-2.5 py-1.5">
                            <span className="text-[11px] font-medium text-muted">Verification</span>
                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { id: 'otp', label: 'OTP Code' },
                                  { id: 'password', label: 'Password' },
                                ] as const
                              ).map((sub) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => switchEmailMethod(sub.id)}
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    emailMethod === sub.id
                                      ? 'bg-brand/15 text-brand ring-1 ring-brand/30'
                                      : 'text-muted hover:text-white'
                                  }`}
                                >
                                  {sub.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <LabeledInput
                            id="auth-email"
                            label="Email address"
                            icon={<Mail className="h-4 w-4 text-muted" />}
                            type="email"
                            placeholder="trader@coinance.in"
                            value={email}
                            onChange={(val) => {
                              setEmail(val);
                              if (otpSentTo) setOtpSentTo(null);
                            }}
                            autoComplete="email"
                            required
                          />

                          {emailMethod === 'otp' ? (
                            otpSentTo && (
                              <OtpVerificationCard
                                inputId="auth-email-otp"
                                target={otpSentTo}
                                otpCode={otpCode}
                                onOtpChange={setOtpCode}
                                otpCooldown={otpCooldown}
                                remainingAttempts={otpRateLimit?.remainingAttempts ?? OTP_MAX_REQUESTS}
                                rateLocked={Boolean(otpRateLimit && otpRateLimit.attemptsUsed >= OTP_MAX_REQUESTS)}
                                loading={loading}
                                onResend={handleSendEmailOtp}
                              />
                            )
                          ) : (
                            <>
                              {mode === 'signup' && (
                                <PhoneField
                                  id="auth-optional-phone"
                                  label="Mobile number (optional)"
                                  country={optionalPhoneCountry}
                                  onCountryChange={setOptionalPhoneCountry}
                                  digits={optionalPhoneDigits}
                                  onDigitsChange={setOptionalPhoneDigits}
                                  optional
                                />
                              )}

                              <div>
                                <LabeledInput
                                  id="auth-password"
                                  label="Password"
                                  icon={<Lock className="h-4 w-4 text-muted" />}
                                  type={showPassword ? 'text' : 'password'}
                                  placeholder={mode === 'signup' ? 'Create a strong password' : 'Enter your password'}
                                  value={password}
                                  onChange={setPassword}
                                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                  required
                                  rightSlot={
                                    <button
                                      type="button"
                                      onClick={() => setShowPassword((prev) => !prev)}
                                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                                      className="rounded-md p-1 text-muted transition-colors hover:text-white"
                                    >
                                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                  }
                                />
                                {mode === 'signup' && <PasswordStrengthMeter password={password} />}
                              </div>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          {/* Sub-mode toggle for Mobile Number: OTP Code vs Password */}
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg-input/50 px-2.5 py-1.5">
                            <span className="text-[11px] font-medium text-muted">Verification</span>
                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { id: 'otp', label: 'OTP Code' },
                                  { id: 'password', label: 'Password' },
                                ] as const
                              ).map((sub) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => switchPhoneMethod(sub.id)}
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    phoneMethod === sub.id
                                      ? 'bg-brand/15 text-brand ring-1 ring-brand/30'
                                      : 'text-muted hover:text-white'
                                  }`}
                                >
                                  {sub.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <PhoneField
                            id="auth-phone"
                            label="Mobile number"
                            country={phoneCountry}
                            onCountryChange={(c) => {
                              setPhoneCountry(c);
                              setOtpSentTo(null);
                            }}
                            digits={phoneDigits}
                            onDigitsChange={(d) => {
                              setPhoneDigits(d);
                              if (otpSentTo) setOtpSentTo(null);
                            }}
                            required
                          />

                          {phoneMethod === 'otp' ? (
                            otpSentTo && (
                              <OtpVerificationCard
                                inputId="auth-phone-otp"
                                target={otpSentTo}
                                otpCode={otpCode}
                                onOtpChange={setOtpCode}
                                otpCooldown={otpCooldown}
                                remainingAttempts={otpRateLimit?.remainingAttempts ?? OTP_MAX_REQUESTS}
                                rateLocked={Boolean(otpRateLimit && otpRateLimit.attemptsUsed >= OTP_MAX_REQUESTS)}
                                loading={loading}
                                onResend={handleSendOtp}
                              />
                            )
                          ) : (
                            <div>
                              <LabeledInput
                                id="auth-phone-password"
                                label="Password"
                                icon={<Lock className="h-4 w-4 text-muted" />}
                                type={showPassword ? 'text' : 'password'}
                                placeholder={mode === 'signup' ? 'Create a strong password' : 'Enter your password'}
                                value={password}
                                onChange={setPassword}
                                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                required
                                rightSlot={
                                  <button
                                    type="button"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    className="rounded-md p-1 text-muted transition-colors hover:text-white"
                                  >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                  </button>
                                }
                              />
                              {mode === 'signup' && <PasswordStrengthMeter password={password} />}
                            </div>
                          )}
                        </>
                      )}

                      {mode === 'login' ? (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={rememberMe}
                              onClick={handleRememberToggle}
                              className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                                rememberMe
                                  ? 'border-brand bg-brand text-onBrand'
                                  : 'border-line bg-bg-input hover:border-brand/60'
                              }`}
                            >
                              {rememberMe && <Check className="h-3 w-3 stroke-[3]" />}
                            </button>
                            <span className="font-medium text-white">Remember me</span>
                          </label>

                          <button
                            type="button"
                            onClick={() => {
                              setView('forgot');
                              setError(null);
                              setSmsFallbackNotice(null);
                              setResetSentTo(null);
                              setResetFallbackNote(null);
                            }}
                            className="text-xs font-semibold text-brand transition-colors hover:text-brand-400 hover:underline"
                          >
                            Forgot password?
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Collapsible Referral Code */}
                          <div className="rounded-xl border border-line bg-bg-input/60 px-3 py-2 dark:border-[#22252C] dark:bg-[#1E2026]">
                            <button
                              type="button"
                              onClick={() => setReferralOpen((prev) => !prev)}
                              aria-expanded={referralOpen}
                              className="flex w-full items-center justify-between text-xs font-medium text-muted transition-colors hover:text-white"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Gift className="h-3.5 w-3.5 text-brand" />
                                Referral code (optional)
                              </span>
                              <ChevronDown
                                className={`h-4 w-4 transition-transform duration-200 ${
                                  referralOpen ? 'rotate-180 text-brand' : ''
                                }`}
                              />
                            </button>
                            <AnimatePresence initial={false}>
                              {referralOpen && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.18 }}
                                  className="overflow-hidden"
                                >
                                  <input
                                    type="text"
                                    value={referralCode}
                                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                                    placeholder="e.g. COINANCE2026"
                                    aria-label="Referral code"
                                    className="mt-2 w-full rounded-lg border border-line bg-bg-card px-3 py-2 text-xs font-medium uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                                  />
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Required Terms & Privacy Checkbox */}
                          <label className="flex cursor-pointer items-start gap-2.5 pt-0.5 text-xs leading-relaxed text-muted select-none">
                            <input
                              type="checkbox"
                              checked={acceptedTerms}
                              onChange={(e) => {
                                setAcceptedTerms(e.target.checked);
                                if (e.target.checked && error?.includes('Terms of Service')) {
                                  setError(null);
                                }
                              }}
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                acceptedTerms
                                  ? 'border-brand bg-brand text-onBrand'
                                  : error?.includes('Terms of Service')
                                    ? 'border-bear bg-bear/10'
                                    : 'border-line bg-bg-input hover:border-brand/60'
                              }`}
                            >
                              {acceptedTerms && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                            <span>
                              I agree to the{' '}
                              <span className="font-medium text-white underline decoration-line underline-offset-2">
                                Terms of Service
                              </span>{' '}
                              and{' '}
                              <span className="font-medium text-white underline decoration-line underline-offset-2">
                                Privacy Policy
                              </span>
                              .
                            </span>
                          </label>
                        </>
                      )}

                      {smsFallbackNotice && (
                        <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs text-white dark:border-[#22252C] dark:bg-[#1E2026]">
                          <div className="flex items-start gap-2">
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand dark:text-lime" />
                            <span className="leading-relaxed">{smsFallbackNotice}</span>
                          </div>
                          <div className="flex flex-wrap gap-2 pl-6">
                            <button
                              type="button"
                              onClick={() => switchPhoneMethod('password')}
                              className="rounded-lg border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                            >
                              Use Mobile + Password
                            </button>
                            <button
                              type="button"
                              onClick={() => switchChannel('email')}
                              className="rounded-lg border border-line bg-bg-card px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316]"
                            >
                              Use Email + Mobile
                            </button>
                          </div>
                        </div>
                      )}

                      {isOtpFlow && otpRateLimit && !otpRateLimit.allowed && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-300">
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            {otpRateLimit.reason ??
                              'OTP request rate limit reached. Please wait before requesting another code.'}
                          </span>
                        </div>
                      )}

                      {error && <ErrorBanner message={error} />}

                      <button
                        type="submit"
                        disabled={loading || isOtpSendLocked}
                        className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400 active:scale-[0.99] disabled:opacity-60"
                      >
                        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                        {primaryButtonLabel}
                      </button>

                      {/* Divider */}
                      <div className="relative my-1 flex items-center">
                        <div className="flex-1 border-t border-line" />
                        <span className="px-3 text-[11px] font-medium text-muted">or continue with</span>
                        <div className="flex-1 border-t border-line" />
                      </div>

                      {/* Styled Google & Passkey buttons */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            triggerInfoToast(
                              'Google OAuth is not configured in this environment. Use email or mobile sign-in to continue.',
                            )
                          }
                          className="flex items-center justify-center gap-2 rounded-xl border border-line bg-bg-input px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#1E2026]"
                        >
                          <GoogleGlyph />
                          <span>Continue with Google</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerInfoToast(
                              'Passkey authentication is not configured yet. Please sign in with email or mobile number.',
                            )
                          }
                          className="flex items-center justify-center gap-2 rounded-xl border border-line bg-bg-input px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover dark:border-[#22252C] dark:bg-[#1E2026]"
                        >
                          <Fingerprint className="h-4 w-4 text-brand" />
                          <span>Passkey</span>
                        </button>
                      </div>

                      <p className="pt-1 text-center text-[11px] text-muted">
                        {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
                        <button
                          type="button"
                          onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                          className="font-semibold text-brand hover:underline"
                        >
                          {mode === 'login' ? 'Sign up' : 'Log in'}
                        </button>
                      </p>
                    </form>
                  </>
                )}
              </div>

              {/* Non-blocking info toast for OAuth / Passkey */}
              <AnimatePresence>
                {infoToast && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    role="status"
                    className="mx-5 mb-4 flex items-center gap-2.5 rounded-xl border border-brand/30 bg-bg-elevate px-3.5 py-2.5 text-xs font-medium text-white shadow-lg sm:mx-7 md:mx-8"
                  >
                    <Info className="h-4 w-4 shrink-0 text-brand" />
                    <span className="flex-1">{infoToast}</span>
                    <button
                      type="button"
                      onClick={() => setInfoToast(null)}
                      aria-label="Dismiss notice"
                      className="text-muted hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface PhoneFieldProps {
  id: string;
  label: string;
  country: PhoneCountry;
  onCountryChange: (c: PhoneCountry) => void;
  digits: string;
  onDigitsChange: (d: string) => void;
  required?: boolean;
  optional?: boolean;
}

function PhoneField({
  id,
  label,
  country,
  onCountryChange,
  digits,
  onDigitsChange,
  required,
  optional,
}: PhoneFieldProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [dropdownOpen]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRY_CODES;
    return COUNTRY_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.includes(q),
    );
  }, [search]);

  const validation = digits ? validatePhoneDigits(country, digits) : null;

  return (
    <div className="flex flex-col gap-1.5" ref={containerRef}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-white">
          {label}
        </label>
        {digits && (
          <span
            className={`tabular text-[10px] font-medium ${
              validation?.valid ? 'text-bull' : 'text-muted'
            }`}
          >
            E.164: {country.dialCode}
            {digits}
          </span>
        )}
      </div>

      <div className="relative flex items-center rounded-xl border border-line bg-bg-input transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 dark:border-[#22252C] dark:bg-[#1E2026]">
        <button
          type="button"
          onClick={() => {
            setDropdownOpen((prev) => !prev);
            setSearch('');
          }}
          aria-haspopup="listbox"
          aria-expanded={dropdownOpen}
          aria-label={`Select country code, current ${country.name} ${country.dialCode}`}
          className="flex shrink-0 items-center gap-1.5 border-r border-line px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-bg-hover/60 rounded-l-xl"
        >
          <span aria-hidden="true">{country.flag}</span>
          <span className="tabular">{country.dialCode}</span>
          <span className="text-[10px] text-muted">{country.code}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-muted transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
        </button>

        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder={country.placeholder}
          value={digits}
          onChange={(e) => onDigitsChange(sanitizePhoneDigits(e.target.value))}
          required={required}
          className="tabular w-full bg-transparent px-3 py-2.5 text-sm text-white placeholder:text-muted focus:outline-none"
        />

        {dropdownOpen && (
          <div
            role="listbox"
            aria-label="Country codes"
            className="absolute left-0 top-[calc(100%+6px)] z-30 w-64 overflow-hidden rounded-xl border border-line bg-bg-card shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
              <Search className="h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country or +code"
                autoFocus
                className="w-full bg-transparent text-xs text-white placeholder:text-muted focus:outline-none"
              />
            </div>
            <div className="thin-scroll max-h-48 overflow-y-auto py-1">
              {filteredCountries.length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted">No matching country</div>
              ) : (
                filteredCountries.map((c) => {
                  const selected = c.code === country.code && c.dialCode === country.dialCode;
                  return (
                    <button
                      key={`${c.code}-${c.dialCode}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onCountryChange(c);
                        setDropdownOpen(false);
                      }}
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                        selected ? 'bg-brand/15 text-brand' : 'text-white hover:bg-bg-hover'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span aria-hidden="true">{c.flag}</span>
                        <span className="truncate font-medium">{c.name}</span>
                        <span className="text-[10px] text-muted">{c.code}</span>
                      </span>
                      <span className="tabular ml-2 shrink-0 font-semibold">{c.dialCode}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {digits ? (
        validation && !validation.valid ? (
          <span className="text-[11px] text-amber-400">{validation.error}</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-bull">
            <Check className="h-3 w-3" />
            Ready ({country.dialCode} · {digits.length} digits)
          </span>
        )
      ) : (
        optional && (
          <span className="text-[11px] text-muted">
            Bind a mobile number now for instant alerts &amp; account recovery.
          </span>
        )
      )}
    </div>
  );
}

interface LabeledInputProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  type: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  autoComplete?: string;
  rightSlot?: React.ReactNode;
}

function LabeledInput({
  id,
  label,
  icon,
  type,
  placeholder,
  value,
  onChange,
  required,
  autoComplete,
  rightSlot,
}: LabeledInputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-white">
        {label}
      </label>
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-bg-input px-3.5 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 dark:border-[#22252C] dark:bg-[#1E2026]">
        {icon}
        <input
          id={id}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          autoComplete={autoComplete}
          className="w-full bg-transparent text-sm text-white placeholder:text-muted focus:outline-none"
        />
        {rightSlot}
      </div>
    </div>
  );
}

function OtpVerificationCard({
  inputId,
  target,
  otpCode,
  onOtpChange,
  otpCooldown,
  remainingAttempts,
  rateLocked,
  loading,
  onResend,
}: {
  inputId: string;
  target: string;
  otpCode: string;
  onOtpChange: (code: string) => void;
  otpCooldown: number;
  remainingAttempts: number;
  rateLocked: boolean;
  loading: boolean;
  onResend: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg-elevate p-3 dark:border-[#22252C] dark:bg-[#17191E]">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-white">
          <KeyRound className="h-3.5 w-3.5 shrink-0 text-brand dark:text-lime" />
          <span className="truncate">
            OTP sent to <span className="tabular font-semibold">{target}</span>
          </span>
        </span>
        <button
          type="button"
          disabled={otpCooldown > 0 || rateLocked || loading}
          onClick={onResend}
          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand transition-colors hover:text-brand-400 disabled:text-muted"
        >
          <RefreshCw className="h-3 w-3" />
          {rateLocked ? 'Limit reached' : otpCooldown > 0 ? `Resend (${otpCooldown}s)` : 'Resend OTP'}
        </button>
      </div>
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={otpCode}
        onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="000000"
        aria-label="6-digit OTP verification code"
        className="tabular w-full rounded-xl border border-line bg-bg-input px-3.5 py-2.5 text-center text-base font-semibold tracking-[0.35em] text-white placeholder:tracking-[0.35em] placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-[#22252C] dark:bg-[#1E2026]"
      />
      <div className="flex items-center justify-between text-[10px] text-muted">
        <span>Enter the 6-digit verification code</span>
        <span className="tabular">
          {remainingAttempts}/{OTP_MAX_REQUESTS} sends left (10m)
        </span>
      </div>
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-bear/30 bg-bear/15 px-3.5 py-2.5 text-xs font-medium text-bear">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.5 7.4l3.2 2.3C7.6 7.8 9.6 6.4 12 6.4c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.6c2.6 0 4.9-.9 6.5-2.4l-3-2.5c-.8.6-1.9 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2l-3.2 2.5C4.7 19.3 8.1 21.6 12 21.6z"
      />
      <path
        fill="#4285F4"
        d="M21.1 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.5c-.3 1.2-1 2.2-2 2.9l3 2.5c1.8-1.6 2.6-4.1 2.6-8z"
      />
    </svg>
  );
}
