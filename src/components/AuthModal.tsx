import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { AuthBrandPanel } from '@/components/auth/AuthBrandPanel';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { CoinanceLogo } from '@/components/CoinanceLogo';

export { ProfileDrawer } from '@/components/auth/ProfileDrawer';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'signup';
}

const REMEMBER_EMAIL_KEY = 'coinance.rememberEmail.v1';
const LEGACY_REMEMBER_EMAIL_KEY = 'novax.rememberEmail.v1';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? localStorage.getItem(LEGACY_REMEMBER_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function AuthModal({ open, onClose, initialMode = 'login' }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [view, setView] = useState<'auth' | 'forgot'>('auth');

  const [email, setEmail] = useState<string>(() => readRememberedEmail());
  const [rememberMe, setRememberMe] = useState<boolean>(() => Boolean(readRememberedEmail()));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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
  const { signIn, signUp } = useAuth();

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setView('auth');
    setError(null);
    setResetSentTo(null);
    setResetFallbackNote(null);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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

  const resetForm = (keepRememberedEmail = false) => {
    setEmail(keepRememberedEmail ? readRememberedEmail() : '');
    setPassword('');
    setShowPassword(false);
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
    setResetSentTo(null);
    setResetFallbackNote(null);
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

  const handleRememberToggle = () => {
    const next = !rememberMe;
    setRememberMe(next);
    if (!next) {
      persistRememberedEmail('', false);
    } else if (email.trim()) {
      persistRememberedEmail(email, true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service and Privacy Policy to continue');
      return;
    }

    setLoading(true);
    const res = await signUp(email, password, displayName);
    setLoading(false);
    if (res.ok) {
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
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-line bg-bg-card shadow-2xl sm:max-h-[90vh] sm:rounded-2xl md:flex-row"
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
                      <CoinanceLogo size={28} markClassName="shadow-glow" wordmarkClassName="text-base" />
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
                          ? 'Sign in to access Spot, 125x Futures & unified wallets.'
                          : 'Get started with $50,000 demo funds and instant market access.'}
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
                          <div className="flex items-start gap-2 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs leading-relaxed text-white">
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                            <span>{resetFallbackNote}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={loading}
                          className="flex items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-onBrand shadow-glow transition-colors hover:bg-brand-400 disabled:opacity-60"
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
                      className="mt-5 grid grid-cols-2 rounded-xl border border-line bg-bg-input p-1"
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
                                className="absolute inset-0 -z-10 rounded-lg bg-brand shadow-glow"
                              />
                            )}
                            {tab === 'login' ? 'Log In' : 'Sign Up'}
                          </button>
                        );
                      })}
                    </div>

                    <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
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

                      <LabeledInput
                        id="auth-email"
                        label="Email address"
                        icon={<Mail className="h-4 w-4 text-muted" />}
                        type="email"
                        placeholder="trader@coinance.in"
                        value={email}
                        onChange={setEmail}
                        autoComplete="email"
                        required
                      />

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
                          <div className="rounded-xl border border-line/80 bg-bg-input/60 px-3 py-2">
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

                      {error && <ErrorBanner message={error} />}

                      <button
                        type="submit"
                        disabled={loading}
                        className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:bg-brand-400 active:scale-[0.99] disabled:opacity-60"
                      >
                        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                        {mode === 'login' ? 'Log In' : 'Create Account'}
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
                              'Google OAuth is not configured in this environment. Use email & password to continue.',
                            )
                          }
                          className="flex items-center justify-center gap-2 rounded-xl border border-line bg-bg-input px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
                        >
                          <GoogleGlyph />
                          <span>Continue with Google</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerInfoToast(
                              'Passkey authentication is not configured yet. Please sign in with email & password.',
                            )
                          }
                          className="flex items-center justify-center gap-2 rounded-xl border border-line bg-bg-input px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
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
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-bg-input px-3.5 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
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
