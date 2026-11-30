import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Shield,
  ShieldCheck,
  KeyRound,
  Mail,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Zap,
  Lock,
  Activity,
  AlertCircle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import Glass3DTilt from '@/components/ui/Glass3DTilt';

interface AdminLoginPageProps {
  onSuccess: (adminEmail?: string) => void;
  onBack: () => void;
}

const VALID_DEMO_PASSKEYS = new Set([
  'COINANCE-ADMIN-2026',
  'COINANCE-DEMO-2026',
  'ADMIN-2026',
  'COINANCE-ADMIN',
  'NOVAX-ADMIN-2026',
  'NOVAX-DEMO-2026',
  'NOVAX-ADMIN',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CONSOLE_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Double-Entry Ledger & Reconciliation',
    subtitle: 'Real-time hot wallet reserve & user liability audit trail',
  },
  {
    icon: Activity,
    title: 'KYC, Custody & Order Risk Controls',
    subtitle: 'Approve withdrawals, manage KYC tiers, and pause trading pairs',
  },
  {
    icon: Lock,
    title: 'Standalone Local Demo Sandbox',
    subtitle: 'Full interactive console without requiring Supabase auth',
  },
] as const;

export function AdminLoginPage({ onSuccess, onBack }: AdminLoginPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [email, setEmail] = useState('admin@coinance.in');
  const [passkey, setPasskey] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFillDemo = () => {
    setEmail('admin@coinance.in');
    setPasskey('COINANCE-ADMIN-2026');
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedKey = passkey.trim();

    if (!trimmedEmail) {
      setError('Please enter an admin email address.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid admin email address (e.g. admin@coinance.in).');
      return;
    }
    if (!trimmedKey) {
      setError('Please enter your admin passkey (demo: COINANCE-ADMIN-2026).');
      return;
    }
    if (!VALID_DEMO_PASSKEYS.has(trimmedKey.toUpperCase())) {
      setError('Invalid admin passkey. Use demo passkey COINANCE-ADMIN-2026 or Instant Demo Admin Access.');
      return;
    }

    onSuccess(trimmedEmail);
  };

  return (
    <div className="glass-mesh-bg relative flex min-h-screen flex-col overflow-x-hidden bg-bg-base text-white safe-top safe-bottom safe-left safe-right">
      {/* Ambient Coral/Pink + Cyan background glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden"
      >
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brand/15 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-cyan/12 blur-3xl" />
      </div>

      {/* Top utility bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-4 sm:px-6 sm:pt-6">
        <button
          type="button"
          onClick={onBack}
          className="glass-panel inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-muted transition-all hover:border-brand/40 hover:text-brand active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Coinance Exchange</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="glass-panel flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-all hover:border-brand/40 hover:text-brand"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      {/* Main centered glassmorphic card */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className="glass-panel-elevated relative flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl md:flex-row"
        >
          {/* Top coral-to-cyan hairline accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-brand/60 to-cyan/45"
          />

          {/* Left institutional dark glass panel */}
          <div
            data-force-white="true"
            className="glass-card-dark relative hidden shrink-0 flex-col justify-between overflow-hidden border-0 border-r border-white/10 p-7 text-white md:flex md:w-[45%]"
          >
            {/* Subtle architectural grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.06]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
                backgroundSize: '26px 26px',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-brand/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 -left-12 h-48 w-48 rounded-full bg-cyan/15 blur-3xl"
            />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2.5" data-force-white="true">
                <CoinanceLogo size="md" />
                <span className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-brand/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">
                  <Shield className="h-3 w-3" />
                  Admin
                </span>
              </div>

              <h1 className="font-display mt-6 text-2xl font-bold leading-snug tracking-tight text-white lg:text-[26px]">
                Institutional <span className="text-brand">Operations</span> Portal
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-white/65">
                Standalone command center for treasury oversight, KYC verification, order risk, and general ledger reconciliation.
              </p>

              <ul className="mt-6 space-y-3.5">
                {CONSOLE_PILLARS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.title} className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-brand">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="mt-0.5 text-[11px] leading-snug text-white/60">
                          {item.subtitle}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="relative z-10 mt-6">
              <Glass3DTilt maxTilt={6} scaleOnHover={1.015} glare className="rounded-2xl">
                <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-3.5 backdrop-blur-md">
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    <span>Local Sandbox Telemetry</span>
                    <span className="inline-flex items-center gap-1 text-bull">
                      <CheckCircle2 className="h-3 w-3" />
                      Ready
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">
                      <div className="text-[10px] text-white/55">Demo Passkey</div>
                      <div className="tabular mt-0.5 font-semibold text-white">COINANCE-ADMIN-2026</div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">
                      <div className="text-[10px] text-white/55">Auth Mode</div>
                      <div className="mt-0.5 font-semibold text-cyan">Standalone Local</div>
                    </div>
                  </div>
                </div>
              </Glass3DTilt>
            </div>
          </div>

          {/* Right login form panel */}
          <div className="flex flex-1 flex-col justify-center p-6 sm:p-8 lg:p-10">
            {/* Mobile brand badge */}
            <div className="mb-4 flex items-center gap-2 md:hidden">
              <CoinanceLogo size="sm" />
              <span className="inline-flex items-center gap-1 rounded-full border border-brand/35 bg-brand/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand">
                <Shield className="h-3 w-3" />
                Admin
              </span>
            </div>

            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Admin Console Login
              </h2>
              <p className="mt-1 text-xs text-muted">
                Enter your administrator passkey or launch Instant Demo Admin Access without Supabase.
              </p>
            </div>

            {/* 1-Click Instant Demo Admin Access */}
            <div className="mt-5">
              <button
                type="button"
                onClick={() => onSuccess('admin@coinance.in')}
                className="glass-shimmer group relative flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-brand to-brand-400 px-4 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.99]"
              >
                <Zap className="h-4 w-4 transition-transform group-hover:scale-110" />
                <span>Instant Demo Admin Access</span>
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  1-Click
                </span>
              </button>
            </div>

            {/* Divider */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-line/70" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
                or sign in with passkey
              </span>
              <div className="h-px flex-1 bg-line/70" />
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="admin-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="admin@coinance.in"
                    className="h-11 w-full rounded-xl border border-line/80 bg-bg-input/80 pl-10 pr-3 text-sm text-white placeholder:text-muted focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/15"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="admin-passkey"
                    className="text-xs font-medium text-muted"
                  >
                    Admin Passkey
                  </label>
                  <button
                    type="button"
                    onClick={handleFillDemo}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                  >
                    <Sparkles className="h-3 w-3" />
                    Use demo passkey
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="admin-passkey"
                    type={showPasskey ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passkey}
                    onChange={(e) => {
                      setPasskey(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="COINANCE-ADMIN-2026"
                    className="tabular h-11 w-full rounded-xl border border-line/80 bg-bg-input/80 pl-10 pr-10 text-sm text-white placeholder:text-muted focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasskey((v) => !v)}
                    aria-label={showPasskey ? 'Hide passkey' : 'Show passkey'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand"
                  >
                    {showPasskey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-muted">
                  Local demo passkey:{' '}
                  <button
                    type="button"
                    onClick={handleFillDemo}
                    className="tabular font-semibold text-brand hover:underline"
                  >
                    COINANCE-ADMIN-2026
                  </button>
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-bear/30 bg-bear/12 px-3 py-2.5 text-xs font-medium text-bear"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand/40 bg-brand/15 text-sm font-semibold text-brand transition-all hover:bg-brand hover:text-onBrand hover:shadow-glow active:scale-[0.99]"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Sign In to Admin Console</span>
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-4 text-[11px] text-muted">
              <span>Protected Standalone Route · /admin/login</span>
              <button
                type="button"
                onClick={onBack}
                className="font-medium text-muted transition-colors hover:text-brand"
              >
                Return to Exchange
              </button>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
