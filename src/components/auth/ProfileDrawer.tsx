import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  KeyRound,
  Check,
  AlertCircle,
  Copy,
  LogOut,
  SlidersHorizontal,
  Smartphone,
  Pencil,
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
import { CoinanceLogo } from '@/components/CoinanceLogo';
import type { KycStatus } from '@/types';

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  onEnterAdmin?: () => void;
}

export function ProfileDrawer({ open, onClose, onEnterAdmin }: ProfileDrawerProps) {
  const { user, profile, signOut, updateProfile, startKyc, enable2FA, disable2FA, isAdmin } = useAuth();
  const [twoFASetup, setTwoFASetup] = useState(false);
  const [kycLoading, setKycLoading] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(DEFAULT_PHONE_COUNTRY);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const currentPhone = profile?.phone ?? user?.phone ?? null;

  useEffect(() => {
    if (!open) {
      setEditingPhone(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!profile) return null;

  const showToast = (kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const openPhoneEditor = () => {
    const parsed = splitE164Phone(currentPhone);
    setPhoneCountry(parsed.country);
    setPhoneDigits(parsed.digits);
    setEditingPhone(true);
  };

  const handleSavePhone = async () => {
    const resCheck = validatePhoneDigits(phoneCountry, phoneDigits);
    if (!resCheck.valid) {
      showToast('err', resCheck.error);
      return;
    }
    setPhoneSaving(true);
    const res = await updateProfile({ phone: resCheck.e164 });
    setPhoneSaving(false);
    if (res.ok) {
      setEditingPhone(false);
      showToast('ok', currentPhone ? 'Mobile number updated' : 'Mobile number linked');
    } else {
      showToast('err', res.error ?? 'Failed to update mobile number');
    }
  };

  const handleRemovePhone = async () => {
    setPhoneSaving(true);
    const res = await updateProfile({ phone: null });
    setPhoneSaving(false);
    if (res.ok) {
      setEditingPhone(false);
      setPhoneDigits('');
      showToast('ok', 'Mobile number removed');
    } else {
      showToast('err', res.error ?? 'Failed to remove mobile number');
    }
  };

  const handleKyc = async () => {
    if (profile.kycStatus !== 'unverified') return;
    setKycLoading(true);
    const res = await startKyc();
    setKycLoading(false);
    showToast(res.ok ? 'ok' : 'err', res.ok ? 'KYC verification submitted' : res.error ?? 'Failed');
  };

  const kycBadge = (status: KycStatus) => {
    const config = {
      unverified: { icon: ShieldAlert, label: 'Unverified', cls: 'bg-bear/15 text-bear border-bear/25' },
      pending: { icon: Shield, label: 'Pending Review', cls: 'bg-brand/15 text-brand border-brand/25' },
      verified: { icon: ShieldCheck, label: 'Verified', cls: 'bg-bull/15 text-bull border-bull/25' },
    }[status];
    const Icon = config.icon;
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${config.cls}`}
      >
        <Icon className="h-3.5 w-3.5" />
        {config.label}
      </span>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col border-l border-line bg-bg-card shadow-2xl safe-right"
            role="dialog"
            aria-modal="true"
            aria-label="Account profile"
          >
            {/* Header with mobile safe-top support */}
            <div className="flex items-center justify-between border-b border-line px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top,0px))]">
              <div className="flex items-center gap-2.5">
                <CoinanceLogo size={28} showWordmark={false} markClassName="shadow-glow" />
                <h3 className="font-display text-base font-bold tracking-tight text-white">Account Profile</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile drawer"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex-1 overflow-y-auto safe-bottom">
              {/* User info */}
              <div className="flex flex-col items-center gap-2 border-b border-line bg-gradient-to-b from-bg-elevate/70 to-transparent px-5 py-6">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-400 text-2xl font-bold text-onBrand ring-4 ring-brand/15 shadow-glow">
                  {(profile.displayName ?? profile.email ?? currentPhone ?? '?')[0].toUpperCase()}
                </div>
                <div className="mt-1 text-base font-semibold text-white">
                  {profile.displayName ?? 'Trader'}
                </div>
                {profile.email && <div className="text-xs text-muted">{profile.email}</div>}
                {currentPhone && (
                  <div className="tabular inline-flex items-center gap-1.5 text-xs font-medium text-white/85">
                    <Smartphone className="h-3.5 w-3.5 text-brand" />
                    <span>{currentPhone}</span>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  {kycBadge(profile.kycStatus)}
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
                      Admin
                    </span>
                  )}
                </div>
              </div>

              {/* Mobile Number link / update */}
              <div className="border-b border-line px-5 py-4">
                <div className="rounded-xl border border-line bg-bg-elevate p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Smartphone className="h-4 w-4 text-brand" /> Mobile Number
                    </h4>
                    {!editingPhone && (
                      <button
                        type="button"
                        onClick={openPhoneEditor}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand/35 bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                      >
                        <Pencil className="h-3 w-3" />
                        {currentPhone ? 'Update' : 'Link'}
                      </button>
                    )}
                  </div>

                  {!editingPhone ? (
                    <div className="mt-2.5 flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2">
                      <span className="tabular text-xs font-medium text-white">
                        {currentPhone ?? 'Not linked'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          currentPhone ? 'bg-bull/15 text-bull' : 'bg-bg-hover text-muted'
                        }`}
                      >
                        {currentPhone ? (user?.phone ? 'Verified' : 'Linked') : 'Optional'}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2.5">
                      <div className="flex items-center overflow-hidden rounded-xl border border-line bg-bg-input focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                        <select
                          aria-label="Country code"
                          value={phoneCountry.dialCode}
                          onChange={(e) => {
                            const next = COUNTRY_CODES.find((c) => c.dialCode === e.target.value) ?? DEFAULT_PHONE_COUNTRY;
                            setPhoneCountry(next);
                          }}
                          className="shrink-0 border-r border-line bg-bg-input px-2.5 py-2 text-xs font-semibold text-white focus:outline-none"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={`${c.code}-${c.dialCode}`} value={c.dialCode} className="bg-bg-card text-white">
                              {c.flag} {c.dialCode} {c.code}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={phoneDigits}
                          onChange={(e) => setPhoneDigits(sanitizePhoneDigits(e.target.value))}
                          placeholder={phoneCountry.placeholder}
                          aria-label="Mobile number"
                          className="tabular w-full bg-transparent px-3 py-2 text-xs font-medium text-white placeholder:text-muted focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={phoneSaving}
                          onClick={handleSavePhone}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand py-2 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                        >
                          {phoneSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Save
                        </button>
                        {currentPhone && (
                          <button
                            type="button"
                            disabled={phoneSaving}
                            onClick={handleRemovePhone}
                            className="rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-xs font-medium text-bear transition-colors hover:bg-bear/20 disabled:opacity-60"
                          >
                            Remove
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={phoneSaving}
                          onClick={() => setEditingPhone(false)}
                          className="rounded-lg border border-line bg-bg-input px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* KYC section */}
              <div className="border-b border-line px-5 py-4">
                <div className="rounded-xl border border-line bg-bg-elevate p-4">
                  <h4 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-white">
                    <Shield className="h-4 w-4 text-brand" /> Identity Verification (KYC)
                  </h4>
                  {profile.kycStatus === 'unverified' && (
                    <div className="flex flex-col gap-3">
                      <p className="text-xs leading-relaxed text-muted">
                        Verify your identity to unlock deposits, withdrawals, and higher trading limits.
                        Requires government ID and a selfie.
                      </p>
                      <button
                        type="button"
                        onClick={handleKyc}
                        disabled={kycLoading}
                        className="flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-onBrand shadow-glow transition-colors hover:bg-brand-400 disabled:opacity-60"
                      >
                        {kycLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                        Start Verification
                      </button>
                    </div>
                  )}
                  {profile.kycStatus === 'pending' && (
                    <div className="rounded-lg border border-brand/20 bg-brand/10 px-3 py-2.5 text-xs leading-relaxed text-muted">
                      Your documents are under review. This typically takes 1–24 hours. You&apos;ll be notified
                      once verification is complete.
                    </div>
                  )}
                  {profile.kycStatus === 'verified' && (
                    <div className="flex items-center gap-2 rounded-lg border border-bull/25 bg-bull/10 px-3 py-2.5 text-xs font-medium text-bull">
                      <Check className="h-4 w-4 shrink-0" />
                      <span>
                        Your account is fully verified. Tier {profile.kycTier} — unlimited deposits and withdrawals.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* 2FA section */}
              <div className="border-b border-line px-5 py-4">
                <div className="rounded-xl border border-line bg-bg-elevate p-4">
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                    <KeyRound className="h-4 w-4 text-brand" /> Two-Factor Authentication
                  </h4>
                  {!twoFASetup ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2">
                        <span className="text-xs font-medium text-muted">Google Authenticator</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            profile.twoFactorEnabled
                              ? 'bg-bull/15 text-bull'
                              : 'bg-bg-hover text-muted'
                          }`}
                        >
                          {profile.twoFactorEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      {profile.twoFactorEnabled ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await disable2FA();
                            showToast(res.ok ? 'ok' : 'err', res.ok ? '2FA disabled' : res.error ?? 'Failed');
                          }}
                          className="rounded-xl border border-line bg-bg-input py-2.5 text-sm font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
                        >
                          Disable 2FA
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setTwoFASetup(true)}
                          className="rounded-xl border border-brand/40 bg-brand/10 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand/20"
                        >
                          Set Up 2FA
                        </button>
                      )}
                    </div>
                  ) : (
                    <TwoFASetup
                      onCancel={() => setTwoFASetup(false)}
                      onConfirm={async (secret) => {
                        const res = await enable2FA(secret);
                        if (res.ok) {
                          setTwoFASetup(false);
                          showToast('ok', '2FA enabled successfully');
                        } else {
                          showToast('err', res.error ?? 'Failed to enable 2FA');
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Admin panel entry (admin role only) */}
              {isAdmin && (
                <div className="border-b border-line px-5 py-4">
                  <button
                    type="button"
                    onClick={() => onEnterAdmin?.()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand/40 bg-brand/10 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand/20"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    Enter Admin Panel
                  </button>
                </div>
              )}

              {/* Account actions */}
              <div className="px-5 py-4 pb-6">
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-bear/30 bg-bear/10 py-2.5 text-sm font-semibold text-bear transition-colors hover:bg-bear/20"
                >
                  <LogOut className="h-4 w-4" />
                  Log Out
                </button>
              </div>
            </div>

            {/* Toast */}
            <AnimatePresence>
              {toast && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className={`absolute inset-x-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md ${
                    toast.kind === 'ok'
                      ? 'border-bull/30 bg-bg-card/95 text-bull'
                      : 'border-bear/30 bg-bg-card/95 text-bear'
                  }`}
                >
                  {toast.kind === 'ok' ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{toast.msg}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Mock 2FA setup — shows a generated secret + QR-like visual + verification step. */
function TwoFASetup({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (secret: string) => void }) {
  const [step, setStep] = useState<'qr' | 'verify'>('qr');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  // Deterministic mock secret for display.
  const secret = getDeterministic2FASecret();

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard error */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {step === 'qr' ? (
        <>
          <p className="text-xs leading-relaxed text-muted">
            Scan this QR code with Google Authenticator (or similar app) and enter the 6-digit code.
          </p>
          <div className="flex justify-center py-1">
            <MockQR seed={secret} />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-input px-3 py-2">
            <div className="min-w-0">
              <div className="text-[10px] font-medium text-muted">Manual entry key</div>
              <div className="tabular mt-0.5 break-all text-xs font-semibold text-white">{secret}</div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy manual 2FA key"
              className="shrink-0 rounded-md border border-line bg-bg-card p-1.5 text-muted transition-colors hover:border-brand/50 hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-bull" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setStep('verify')}
            className="rounded-xl bg-brand py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400"
          >
            I&apos;ve scanned it — Continue
          </button>
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted">
            Enter the 6-digit verification code from your authenticator app.
          </p>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            className="tabular mx-auto w-44 rounded-xl border border-line bg-bg-input px-3 py-3 text-center text-lg font-semibold tracking-[0.3em] text-white placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <button
            type="button"
            disabled={code.length !== 6}
            onClick={() => onConfirm(secret)}
            className="rounded-xl bg-brand py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-40"
          >
            Verify &amp; Enable
          </button>
        </>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="rounded-xl border border-line bg-bg-input py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
      >
        Cancel
      </button>
    </div>
  );
}

function getDeterministic2FASecret(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let s = '';
  for (let i = 0; i < 16; i++) {
    s += chars[(i * 7 + 3) % chars.length];
  }
  return s;
}

/** Visual QR-code mock — deterministic grid from a string seed. */
function MockQR({ seed }: { seed: string }) {
  const size = 11;
  const cells: boolean[] = [];
  for (let i = 0; i < size * size; i++) {
    const ch = seed.charCodeAt(i % seed.length);
    cells.push((ch + i * 3) % 2 === 0);
  }
  return (
    <div
      className="grid gap-0 rounded-xl border border-line bg-white p-2.5 shadow-sm"
      style={{ gridTemplateColumns: `repeat(${size}, 1fr)`, width: 140, height: 140 }}
    >
      {cells.map((on, i) => (
        <div key={i} className={on ? 'bg-black' : 'bg-white'} />
      ))}
    </div>
  );
}
