import { useEffect, useMemo, useState } from 'react';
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
  Monitor,
  Trash2,
  Plus,
  Lock,
  BadgeCheck,
  Eye,
  FileCheck2,
  Zap,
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
import {
  computeTotpCode,
  generateTotpSecret,
  getTotpSecondsRemaining,
  verifyTotpCode,
} from '@/utils/security';

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  onEnterAdmin?: () => void;
}

const WHITELIST_COINS: Record<string, string[]> = {
  USDT: ['TRC20', 'ERC20', 'BEP20', 'SOL'],
  BTC: ['TRC20', 'BEP20'],
  ETH: ['ERC20'],
  SOL: ['SOL'],
};

const DOC_TYPES = ['Passport', 'PAN Card', 'Aadhaar / National ID', 'Driver License'] as const;

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function ProfileDrawer({ open, onClose, onEnterAdmin }: ProfileDrawerProps) {
  const {
    user,
    profile,
    effectiveKycTier,
    sessions,
    antiPhishingCode,
    whitelistEnabled,
    whitelistAddresses,
    signOut,
    updateProfile,
    completeVerifiedKyc,
    enable2FA,
    disable2FA,
    revokeSession,
    updateAntiPhishingCode,
    setWhitelistEnabled,
    addWhitelistAddress,
    removeWhitelistAddress,
    isAdmin,
  } = useAuth();

  const [twoFASetup, setTwoFASetup] = useState(false);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycMode, setKycMode] = useState<'instant' | 'document'>('instant');
  const [kycCountry, setKycCountry] = useState(profile?.country ?? 'India');
  const [kycDocType, setKycDocType] = useState<string>(DOC_TYPES[0]);
  const [kycDocNumber, setKycDocNumber] = useState('');

  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(DEFAULT_PHONE_COUNTRY);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);

  const [antiPhishInput, setAntiPhishInput] = useState(antiPhishingCode ?? '');
  const [editingAntiPhish, setEditingAntiPhish] = useState(false);

  const [addingWl, setAddingWl] = useState(false);
  const [wlCoin, setWlCoin] = useState('USDT');
  const [wlNetwork, setWlNetwork] = useState('TRC20');
  const [wlAddress, setWlAddress] = useState('');
  const [wlLabel, setWlLabel] = useState('');

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const currentPhone = profile?.phone ?? user?.phone ?? null;

  useEffect(() => {
    setAntiPhishInput(antiPhishingCode ?? '');
  }, [antiPhishingCode]);

  useEffect(() => {
    if (!open) {
      setEditingPhone(false);
      setEditingAntiPhish(false);
      setAddingWl(false);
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

  const handleUpgradeKyc = async (mode: 'instant' | 'document') => {
    if (mode === 'document' && kycDocNumber.trim().length < 4) {
      showToast('err', `Enter a valid ${kycDocType} ID number`);
      return;
    }
    setKycLoading(true);
    const res = await completeVerifiedKyc({
      country: kycCountry,
      idNumber: mode === 'document' ? kycDocNumber.trim() : undefined,
    });
    setKycLoading(false);
    if (res.ok) {
      setKycDocNumber('');
      showToast('ok', 'Tier 2 Verified KYC activated');
    } else {
      showToast('err', res.error ?? 'KYC upgrade failed');
    }
  };

  const handleSaveAntiPhish = () => {
    const trimmed = antiPhishInput.trim();
    if (trimmed.length < 3 || trimmed.length > 24) {
      showToast('err', 'Anti-phishing code must be 3–24 characters');
      return;
    }
    updateAntiPhishingCode(trimmed);
    setEditingAntiPhish(false);
    showToast('ok', 'Anti-phishing code saved');
  };

  const handleClearAntiPhish = () => {
    updateAntiPhishingCode(null);
    setAntiPhishInput('');
    setEditingAntiPhish(false);
    showToast('ok', 'Anti-phishing code cleared');
  };

  const handleAddWhitelist = () => {
    const res = addWhitelistAddress({
      coin: wlCoin,
      network: wlNetwork,
      address: wlAddress,
      label: wlLabel,
    });
    if (res.ok) {
      setWlAddress('');
      setWlLabel('');
      setAddingWl(false);
      showToast('ok', `${wlCoin} (${wlNetwork}) address whitelisted`);
    } else {
      showToast('err', res.error ?? 'Unable to add address');
    }
  };

  const kycBadge = (status: KycStatus) => {
    const resolvedVerified = effectiveKycTier >= 2 || status === 'verified';
    const config = resolvedVerified
      ? { icon: ShieldCheck, label: 'Tier 2 · Verified', cls: 'bg-bull/15 text-bull border-bull/25' }
      : status === 'pending'
        ? { icon: Shield, label: 'Tier 1 · Pending T2', cls: 'bg-brand/15 text-brand border-brand/25' }
        : { icon: ShieldAlert, label: 'Tier 1 · Basic', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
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

  const availableNetworks = WHITELIST_COINS[wlCoin] ?? ['TRC20'];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-bg-card shadow-2xl dark:border-[#22252C] dark:bg-[#0A0B0D] safe-right"
            role="dialog"
            aria-modal="true"
            aria-label="Account profile and security center"
          >
            {/* Header with mobile safe-top support */}
            <div className="flex items-center justify-between border-b border-line px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] dark:border-[#22252C]">
              <div className="flex items-center gap-2.5">
                <CoinanceLogo size={28} showWordmark={false} />
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white">
                    Account &amp; Security
                  </h3>
                  <p className="text-[11px] text-muted">KYC Tier, 2FA, Anti-Phishing &amp; Whitelist</p>
                </div>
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
              <div className="flex flex-col items-center gap-2 border-b border-line bg-bg-elevate/50 px-5 py-5 dark:border-[#22252C] dark:bg-[#121316]">
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-brand text-xl font-bold text-onBrand dark:border-[#22252C]">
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
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                  {kycBadge(profile.kycStatus)}
                  {antiPhishingCode && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-bull/25 bg-bull/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-bull">
                      <ShieldCheck className="h-3 w-3" />
                      {antiPhishingCode}
                    </span>
                  )}
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-bull/30 bg-bull/10 px-2.5 py-1 text-[11px] font-semibold text-bull">
                      Admin
                    </span>
                  )}
                </div>
              </div>

              {/* Mobile Number link / update */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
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

              {/* (a) Tiered KYC section */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <BadgeCheck className="h-4 w-4 text-brand" /> Tiered KYC &amp; Limits
                    </h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        effectiveKycTier >= 2
                          ? 'bg-bull/15 text-bull'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {effectiveKycTier >= 2 ? 'Tier 2 Verified' : 'Tier 1 Basic'}
                    </span>
                  </div>

                  {/* Tier 1 vs Tier 2 permission matrix */}
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div
                      className={`rounded-lg border p-2.5 ${
                        effectiveKycTier === 1
                          ? 'border-brand/40 bg-brand/5'
                          : 'border-line/70 bg-bg-input/60 opacity-80'
                      }`}
                    >
                      <div className="font-semibold text-white">Tier 1 · Basic</div>
                      <ul className="mt-1.5 space-y-1 text-muted">
                        <li className="flex items-center gap-1 text-bull">
                          <Check className="h-3 w-3 shrink-0" /> Spot Trading
                        </li>
                        <li className="flex items-center gap-1 text-amber-300">
                          <Lock className="h-3 w-3 shrink-0" /> Max 10x Futures
                        </li>
                        <li className="flex items-center gap-1 text-bear">
                          <X className="h-3 w-3 shrink-0" /> Crypto Withdrawals
                        </li>
                      </ul>
                    </div>
                    <div
                      className={`rounded-lg border p-2.5 ${
                        effectiveKycTier >= 2
                          ? 'border-bull/40 bg-bull/10'
                          : 'border-line/70 bg-bg-input/60'
                      }`}
                    >
                      <div className="font-semibold text-white">Tier 2 · Verified</div>
                      <ul className="mt-1.5 space-y-1 text-muted">
                        <li className="flex items-center gap-1 text-bull">
                          <Check className="h-3 w-3 shrink-0" /> Spot &amp; 125x Futures
                        </li>
                        <li className="flex items-center gap-1 text-bull">
                          <Check className="h-3 w-3 shrink-0" /> External Withdrawals
                        </li>
                        <li className="flex items-center gap-1 text-bull">
                          <Check className="h-3 w-3 shrink-0" /> Priority P2P Limits
                        </li>
                      </ul>
                    </div>
                  </div>

                  {effectiveKycTier >= 2 ? (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-bull/25 bg-bull/10 px-3 py-2.5 text-xs font-medium text-bull">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>
                        Tier 2 Verified active — external withdrawals and 125x Futures are unlocked.
                      </span>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2.5 border-t border-line/70 pt-3">
                      <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-bg-input p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setKycMode('instant')}
                          className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${
                            kycMode === 'instant'
                              ? 'bg-brand text-onBrand'
                              : 'text-muted hover:text-white'
                          }`}
                        >
                          <Zap className="h-3 w-3" /> Instant Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => setKycMode('document')}
                          className={`flex items-center justify-center gap-1 rounded-md py-1.5 transition-colors ${
                            kycMode === 'document'
                              ? 'bg-brand text-onBrand'
                              : 'text-muted hover:text-white'
                          }`}
                        >
                          <FileCheck2 className="h-3 w-3" /> Document ID
                        </button>
                      </div>

                      {kycMode === 'instant' ? (
                        <>
                          <p className="text-[11px] leading-relaxed text-muted">
                            Complete instant Tier 2 verification for demo/offline testing to unlock
                            external crypto withdrawals immediately.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleUpgradeKyc('instant')}
                            disabled={kycLoading}
                            className="flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                          >
                            {kycLoading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            )}
                            Upgrade to Tier 2 Verified
                          </button>
                        </>
                      ) : (
                        <div className="flex flex-col gap-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={kycCountry}
                              onChange={(e) => setKycCountry(e.target.value)}
                              placeholder="Country"
                              aria-label="Issuing country"
                              className="rounded-lg border border-line bg-bg-input px-2.5 py-2 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                            />
                            <select
                              value={kycDocType}
                              onChange={(e) => setKycDocType(e.target.value)}
                              aria-label="Document type"
                              className="rounded-lg border border-line bg-bg-input px-2 py-2 text-xs text-white focus:border-brand focus:outline-none"
                            >
                              {DOC_TYPES.map((dt) => (
                                <option key={dt} value={dt} className="bg-bg-card text-white">
                                  {dt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="text"
                            value={kycDocNumber}
                            onChange={(e) => setKycDocNumber(e.target.value.toUpperCase())}
                            placeholder={`Enter ${kycDocType} number`}
                            aria-label="Document ID number"
                            className="rounded-lg border border-line bg-bg-input px-3 py-2 text-xs uppercase tracking-wide text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-brand focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpgradeKyc('document')}
                            disabled={kycLoading}
                            className="flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                          >
                            {kycLoading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileCheck2 className="h-3.5 w-3.5" />
                            )}
                            Submit &amp; Verify Tier 2
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* (b) TOTP 2FA section */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                    <KeyRound className="h-4 w-4 text-brand" /> TOTP 2FA Authenticator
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
                          className="rounded-xl border border-line bg-bg-input py-2.5 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
                        >
                          Disable 2FA
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setTwoFASetup(true)}
                          className="rounded-xl border border-brand/40 bg-brand/10 py-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand/20"
                        >
                          Set Up TOTP 2FA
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
                          showToast('ok', 'TOTP 2FA enabled successfully');
                        } else {
                          showToast('err', res.error ?? 'Failed to enable 2FA');
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              {/* (c) Anti-Phishing Code section */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <ShieldCheck className="h-4 w-4 text-brand" /> Anti-Phishing Code
                    </h4>
                    {!editingAntiPhish && (
                      <button
                        type="button"
                        onClick={() => setEditingAntiPhish(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand/35 bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                      >
                        <Pencil className="h-3 w-3" />
                        {antiPhishingCode ? 'Edit' : 'Set Code'}
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">
                    Shown on Login &amp; Withdrawal confirmations so you can verify genuine Coinance prompts.
                  </p>

                  {/* Live preview pill */}
                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2">
                    <span className="text-[11px] font-medium text-muted">Live Preview</span>
                    {antiPhishingCode ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-bull/30 bg-bull/10 px-2.5 py-0.5 font-mono text-xs font-bold text-bull">
                        <ShieldCheck className="h-3 w-3" />
                        {antiPhishingCode}
                      </span>
                    ) : (
                      <span className="rounded-full bg-bg-hover px-2.5 py-0.5 text-[10px] font-semibold text-muted">
                        Not configured
                      </span>
                    )}
                  </div>

                  {editingAntiPhish && (
                    <div className="mt-3 flex flex-col gap-2">
                      <input
                        type="text"
                        maxLength={24}
                        value={antiPhishInput}
                        onChange={(e) => setAntiPhishInput(e.target.value)}
                        placeholder="e.g. COINANCE-SAFE-77"
                        aria-label="Anti-phishing code"
                        className="rounded-lg border border-line bg-bg-input px-3 py-2 font-mono text-xs text-white placeholder:font-sans placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveAntiPhish}
                          className="flex-1 rounded-lg bg-brand py-2 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                        >
                          Save Code
                        </button>
                        {antiPhishingCode && (
                          <button
                            type="button"
                            onClick={handleClearAntiPhish}
                            className="rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-xs font-medium text-bear transition-colors hover:bg-bear/20"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAntiPhishInput(antiPhishingCode ?? '');
                            setEditingAntiPhish(false);
                          }}
                          className="rounded-lg border border-line bg-bg-input px-3 py-2 text-xs font-medium text-muted hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* (e) Withdrawal Address Whitelist section */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Lock className="h-4 w-4 text-brand" /> Withdrawal Whitelist
                      </h4>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Restrict withdrawals to approved addresses only.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={whitelistEnabled}
                      aria-label="Toggle withdrawal address whitelist"
                      onClick={() => {
                        const next = !whitelistEnabled;
                        setWhitelistEnabled(next);
                        showToast(
                          'ok',
                          next ? 'Withdrawal whitelist enabled' : 'Withdrawal whitelist disabled',
                        );
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                        whitelistEnabled
                          ? 'border-bull/50 bg-bull/25'
                          : 'border-line bg-bg-input'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                          whitelistEnabled
                            ? 'translate-x-5 bg-bull'
                            : 'translate-x-1 bg-muted'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Saved whitelisted addresses */}
                  <div className="mt-3 flex flex-col gap-2">
                    {whitelistAddresses.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-bg-input/50 px-3 py-2.5 text-center text-[11px] text-muted">
                        No whitelisted addresses saved yet.
                      </div>
                    ) : (
                      whitelistAddresses.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-input px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                {entry.coin}
                              </span>
                              <span className="text-[10px] font-semibold text-muted">{entry.network}</span>
                              <span className="truncate text-xs font-medium text-white">{entry.label}</span>
                            </div>
                            <div className="tabular mt-0.5 truncate font-mono text-[11px] text-muted">
                              {entry.address}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              removeWhitelistAddress(entry.id);
                              showToast('ok', 'Whitelisted address removed');
                            }}
                            aria-label={`Remove ${entry.label}`}
                            className="shrink-0 rounded-md p-1.5 text-muted transition-colors hover:bg-bear/15 hover:text-bear"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}

                    {!addingWl ? (
                      <button
                        type="button"
                        onClick={() => setAddingWl(true)}
                        className="mt-1 flex items-center justify-center gap-1.5 rounded-lg border border-brand/35 bg-brand/10 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Whitelisted Address
                      </button>
                    ) : (
                      <div className="mt-1 flex flex-col gap-2 rounded-lg border border-line bg-bg-input p-3">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            aria-label="Whitelist coin"
                            value={wlCoin}
                            onChange={(e) => {
                              const nextCoin = e.target.value;
                              setWlCoin(nextCoin);
                              const nets = WHITELIST_COINS[nextCoin] ?? ['TRC20'];
                              setWlNetwork(nets[0]);
                            }}
                            className="rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                          >
                            {Object.keys(WHITELIST_COINS).map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Whitelist network"
                            value={wlNetwork}
                            onChange={(e) => setWlNetwork(e.target.value)}
                            className="rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                          >
                            {availableNetworks.map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          type="text"
                          value={wlLabel}
                          onChange={(e) => setWlLabel(e.target.value)}
                          placeholder="Label (e.g. Ledger Cold Wallet)"
                          aria-label="Address label"
                          className="rounded-lg border border-line bg-bg-card px-2.5 py-1.5 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                        />
                        <input
                          type="text"
                          value={wlAddress}
                          onChange={(e) => setWlAddress(e.target.value)}
                          placeholder={`Enter ${wlCoin} (${wlNetwork}) address`}
                          aria-label="Whitelisted address"
                          className="rounded-lg border border-line bg-bg-card px-2.5 py-1.5 font-mono text-xs text-white placeholder:font-sans placeholder:text-muted focus:border-brand focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleAddWhitelist}
                            className="flex-1 rounded-lg bg-brand py-1.5 text-xs font-semibold text-onBrand hover:bg-brand-400"
                          >
                            Save Address
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingWl(false);
                              setWlAddress('');
                              setWlLabel('');
                            }}
                            className="rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs font-medium text-muted hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* (d) Active Sessions & Devices section */}
              <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                  <div className="mb-3 flex items-center justify-between">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Monitor className="h-4 w-4 text-brand" /> Active Sessions &amp; Devices
                    </h4>
                    <span className="tabular rounded-full bg-bg-input px-2 py-0.5 text-[10px] font-semibold text-muted">
                      {sessions.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {sessions.length === 0 ? (
                      <div className="rounded-lg border border-line bg-bg-input px-3 py-2 text-xs text-muted">
                        No active sessions recorded.
                      </div>
                    ) : (
                      sessions.map((sess) => (
                        <div
                          key={sess.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-input px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-white">
                                {sess.deviceName}
                              </span>
                              {sess.isCurrent && (
                                <span className="rounded-full bg-bull/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-bull">
                                  Current
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[10px] text-muted">
                              {sess.location} · Active {formatRelativeTime(sess.lastActiveAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await revokeSession(sess.id);
                              showToast(
                                'ok',
                                sess.isCurrent ? 'Current session revoked' : 'Session revoked',
                              );
                            }}
                            className="shrink-0 rounded-lg border border-bear/30 bg-bear/10 px-2.5 py-1 text-[11px] font-semibold text-bear transition-colors hover:bg-bear/20"
                          >
                            Revoke
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Admin panel entry (admin role only) */}
              {isAdmin && (
                <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                  <button
                    type="button"
                    onClick={() => onEnterAdmin?.()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400"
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
                  className={`absolute inset-x-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg ${
                    toast.kind === 'ok'
                      ? 'border-bull/30 bg-bg-card text-bull dark:bg-[#121316]'
                      : 'border-bear/30 bg-bg-card text-bear dark:bg-[#121316]'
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

/** TOTP 2FA setup — generates Base32 secret + QR visual + live RFC 6238 verification check. */
function TwoFASetup({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (secret: string) => void }) {
  const [step, setStep] = useState<'qr' | 'verify'>('qr');
  const [code, setCode] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDemoCode, setShowDemoCode] = useState(false);
  const [tick, setTick] = useState(0);

  const secret = useMemo(() => generateTotpSecret(16), []);

  useEffect(() => {
    if (!showDemoCode && step !== 'verify') return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [showDemoCode, step]);

  const demoCode = useMemo(() => {
    void tick;
    return computeTotpCode(secret);
  }, [secret, tick]);

  const secondsLeft = useMemo(() => {
    void tick;
    return getTotpSecondsRemaining();
  }, [tick]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleVerify = () => {
    setVerifyError(null);
    if (!verifyTotpCode(secret, code)) {
      setVerifyError('Invalid 6-digit TOTP code. Check your authenticator and try again.');
      return;
    }
    onConfirm(secret);
  };

  return (
    <div className="flex flex-col gap-3">
      {step === 'qr' ? (
        <>
          <p className="text-xs leading-relaxed text-muted">
            Scan this QR code or copy the manual key into Google Authenticator, then enter the 6-digit code.
          </p>
          <div className="flex justify-center py-1">
            <MockQR seed={secret} />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-input px-3 py-2">
            <div className="min-w-0">
              <div className="text-[10px] font-medium text-muted">Manual entry key</div>
              <div className="tabular mt-0.5 break-all font-mono text-xs font-semibold text-white">{secret}</div>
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
            className="rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
          >
            I&apos;ve scanned it — Continue
          </button>
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted">
            Enter the 6-digit TOTP code from your authenticator app.
          </p>
          <div className="flex items-center justify-between rounded-lg border border-line/70 bg-bg-input/60 px-3 py-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setShowDemoCode((p) => !p)}
              className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
            >
              <Eye className="h-3 w-3" />
              {showDemoCode ? 'Hide demo TOTP' : 'Show demo TOTP'}
            </button>
            {showDemoCode && (
              <span className="tabular font-mono font-bold text-white">
                {demoCode} <span className="font-sans font-normal text-muted">({secondsLeft}s)</span>
              </span>
            )}
          </div>
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
              setVerifyError(null);
            }}
            placeholder="000000"
            className="tabular mx-auto w-44 rounded-xl border border-line bg-bg-input px-3 py-3 text-center text-lg font-semibold tracking-[0.3em] text-white placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          {verifyError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-[11px] font-medium text-bear">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{verifyError}</span>
            </div>
          )}
          <button
            type="button"
            disabled={code.length !== 6}
            onClick={handleVerify}
            className="rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-40"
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
