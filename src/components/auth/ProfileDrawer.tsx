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
  EyeOff,
  FileCheck2,
  Zap,
  User,
  Key,
  Bell,
  Sun,
  Moon,
  LayoutGrid,
  ArrowRight,
  ArrowLeft,
  Globe,
  type LucideIcon,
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
import { useTheme } from '@/context/ThemeContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import type { KycStatus } from '@/types';
import { EASE_APPLE, PRESS_TAP, SPRING_SNAPPY } from '@/motion/tokens';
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

type DrawerTab = 'overview' | 'kyc' | 'security' | 'preferences';
type ApiKeyScope = 'Read-Only' | 'Spot & Forex Trade' | 'Futures Margin';

interface ApiKeyRecord {
  id: string;
  label: string;
  apiKey: string;
  secret: string;
  scopes: ApiKeyScope[];
  ipRestriction: string;
  createdAt: number;
}

interface NotificationPreferences {
  orderFills: boolean;
  priceAlerts: boolean;
  loginSecurityAlerts: boolean;
  fundingRateWarnings: boolean;
}

const DRAWER_TABS: { id: DrawerTab; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'kyc', label: 'KYC Stepper', icon: BadgeCheck },
  { id: 'security', label: 'Security & API', icon: ShieldCheck },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
];

const API_KEY_SCOPES: ApiKeyScope[] = ['Read-Only', 'Spot & Forex Trade', 'Futures Margin'];
const NOTIFICATIONS_STORAGE_KEY = 'coinance.notifications.v1';

const DEFAULT_NOTIFICATIONS: NotificationPreferences = {
  orderFills: true,
  priceAlerts: true,
  loginSecurityAlerts: true,
  fundingRateWarnings: true,
};

const NOTIFICATION_ITEMS: {
  key: keyof NotificationPreferences;
  label: string;
  description: string;
}[] = [
  {
    key: 'orderFills',
    label: 'Order Fills',
    description: 'Instant confirmations for Spot, Forex & Perpetual order executions.',
  },
  {
    key: 'priceAlerts',
    label: 'Price Alerts',
    description: 'Watchlist threshold triggers and sudden volatility moves.',
  },
  {
    key: 'loginSecurityAlerts',
    label: 'Login & Security Alerts',
    description: 'New device logins, 2FA updates, and API key activity.',
  },
  {
    key: 'fundingRateWarnings',
    label: 'Funding Rate Warnings',
    description: '8-hour funding interval alerts for open perpetual positions.',
  },
];

const WHITELIST_COINS: Record<string, string[]> = {
  USDT: ['TRC20', 'ERC20', 'BEP20', 'SOL'],
  BTC: ['TRC20', 'BEP20'],
  ETH: ['ERC20'],
  SOL: ['SOL'],
};

const DOC_TYPES = ['Passport', 'PAN Card', 'Aadhaar / National ID', 'Driver License'] as const;

const kycStepVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 32 : -32,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -32 : 32,
    opacity: 0,
  }),
};

function apiKeysStorageKey(userId?: string): string {
  return `coinance.apiKeys.v1.${userId || 'guest'}`;
}

function loadApiKeys(userId?: string): ApiKeyRecord[] {
  try {
    const raw = localStorage.getItem(apiKeysStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ApiKeyRecord[]) : [];
  } catch {
    return [];
  }
}

function saveApiKeys(userId: string | undefined, keys: ApiKeyRecord[]): void {
  try {
    localStorage.setItem(apiKeysStorageKey(userId), JSON.stringify(keys));
  } catch {
    /* ignore storage errors */
  }
}

function loadNotifications(): NotificationPreferences {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATIONS;
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      orderFills: typeof parsed.orderFills === 'boolean' ? parsed.orderFills : true,
      priceAlerts: typeof parsed.priceAlerts === 'boolean' ? parsed.priceAlerts : true,
      loginSecurityAlerts:
        typeof parsed.loginSecurityAlerts === 'boolean' ? parsed.loginSecurityAlerts : true,
      fundingRateWarnings:
        typeof parsed.fundingRateWarnings === 'boolean' ? parsed.fundingRateWarnings : true,
    };
  } catch {
    return DEFAULT_NOTIFICATIONS;
  }
}

function saveNotifications(prefs: NotificationPreferences): void {
  try {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage errors */
  }
}

function generateRandomToken(prefix: string, length: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = prefix;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function maskToken(val: string, visibleStart = 10, visibleEnd = 4): string {
  if (val.length <= visibleStart + visibleEnd) return '••••••••••••••••';
  return `${val.slice(0, visibleStart)}••••••••••••${val.slice(-visibleEnd)}`;
}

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

  const { theme, setTheme, workspaceMode, setWorkspaceMode } = useTheme();

  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');

  // KYC Stepper state
  const [kycStep, setKycStep] = useState<1 | 2 | 3>(() => (effectiveKycTier >= 2 ? 3 : 1));
  const [kycDirection, setKycDirection] = useState<number>(1);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycMode, setKycMode] = useState<'instant' | 'document'>('instant');
  const [kycCountry, setKycCountry] = useState(profile?.country ?? 'India');
  const [kycDocType, setKycDocType] = useState<string>(DOC_TYPES[0]);
  const [kycDocNumber, setKycDocNumber] = useState('');

  // 2FA & Phone state
  const [twoFASetup, setTwoFASetup] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(DEFAULT_PHONE_COUNTRY);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);

  // Anti-Phishing state
  const [antiPhishInput, setAntiPhishInput] = useState(antiPhishingCode ?? '');
  const [editingAntiPhish, setEditingAntiPhish] = useState(false);

  // Whitelist state
  const [addingWl, setAddingWl] = useState(false);
  const [wlCoin, setWlCoin] = useState('USDT');
  const [wlNetwork, setWlNetwork] = useState('TRC20');
  const [wlAddress, setWlAddress] = useState('');
  const [wlLabel, setWlLabel] = useState('');

  // API Keys Manager state
  const userScopeId = user?.id ?? 'guest';
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>(() => loadApiKeys(userScopeId));
  const [creatingApiKey, setCreatingApiKey] = useState(false);
  const [apiKeyLabel, setApiKeyLabel] = useState('');
  const [apiKeyScopes, setApiKeyScopes] = useState<ApiKeyScope[]>(['Read-Only']);
  const [apiKeyIp, setApiKeyIp] = useState('');
  const [revealedSecretIds, setRevealedSecretIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Notification preferences state
  const [notifications, setNotifications] = useState<NotificationPreferences>(loadNotifications);

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const currentPhone = profile?.phone ?? user?.phone ?? null;

  useEffect(() => {
    setApiKeys(loadApiKeys(userScopeId));
  }, [userScopeId]);

  useEffect(() => {
    setAntiPhishInput(antiPhishingCode ?? '');
  }, [antiPhishingCode]);

  useEffect(() => {
    if (effectiveKycTier >= 2) {
      setKycStep(3);
    } else if (kycStep === 3) {
      setKycStep(1);
    }
  }, [effectiveKycTier, kycStep]);

  useEffect(() => {
    if (profile?.country) {
      setKycCountry(profile.country);
    }
  }, [profile?.country]);

  useEffect(() => {
    const handleOpenProfile = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string } | undefined>).detail;
      if (detail?.section === 'kyc') {
        setActiveTab('kyc');
      } else if (detail?.section === 'whitelist') {
        setActiveTab('security');
      }
    };
    window.addEventListener('coinance:open-profile', handleOpenProfile);
    return () => window.removeEventListener('coinance:open-profile', handleOpenProfile);
  }, []);

  useEffect(() => {
    if (!open) {
      setEditingPhone(false);
      setEditingAntiPhish(false);
      setAddingWl(false);
      setCreatingApiKey(false);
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

  const goToKycStep = (target: 1 | 2 | 3) => {
    if (target === 3 && effectiveKycTier < 2) return;
    setKycDirection(target >= kycStep ? 1 : -1);
    setKycStep(target);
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
    if (!kycCountry.trim()) {
      showToast('err', 'Please enter your country of residence');
      return;
    }
    if (mode === 'document' && kycDocNumber.trim().length < 4) {
      showToast('err', `Enter a valid ${kycDocType} ID number`);
      return;
    }
    setKycLoading(true);
    const res = await completeVerifiedKyc({
      country: kycCountry.trim(),
      idNumber: mode === 'document' ? kycDocNumber.trim() : undefined,
    });
    setKycLoading(false);
    if (res.ok) {
      setKycDocNumber('');
      setKycDirection(1);
      setKycStep(3);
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

  const toggleApiKeyScope = (scope: ApiKeyScope) => {
    setApiKeyScopes((prev) => {
      if (prev.includes(scope)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== scope);
      }
      return [...prev, scope];
    });
  };

  const handleCreateApiKey = () => {
    const trimmedLabel = apiKeyLabel.trim();
    if (trimmedLabel.length < 2) {
      showToast('err', 'Enter an API key label (min 2 characters)');
      return;
    }
    if (apiKeyScopes.length === 0) {
      showToast('err', 'Select at least one API key permission scope');
      return;
    }
    const newRecord: ApiKeyRecord = {
      id: generateRandomToken('key_', 10),
      label: trimmedLabel,
      apiKey: generateRandomToken('cnx_live_', 20),
      secret: generateRandomToken('cnx_sec_', 28),
      scopes: [...apiKeyScopes],
      ipRestriction: apiKeyIp.trim(),
      createdAt: Date.now(),
    };
    const next = [newRecord, ...apiKeys];
    setApiKeys(next);
    saveApiKeys(userScopeId, next);
    setRevealedSecretIds((prev) => ({ ...prev, [newRecord.id]: true }));
    setApiKeyLabel('');
    setApiKeyIp('');
    setApiKeyScopes(['Read-Only']);
    setCreatingApiKey(false);
    showToast('ok', `API key "${newRecord.label}" created`);
  };

  const handleRevokeApiKey = (id: string, label: string) => {
    const next = apiKeys.filter((k) => k.id !== id);
    setApiKeys(next);
    saveApiKeys(userScopeId, next);
    showToast('ok', `API key "${label}" revoked`);
  };

  const handleCopyText = async (value: string, tag: string, msg: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedId(tag);
      showToast('ok', msg);
      setTimeout(() => setCopiedId((curr) => (curr === tag ? null : curr)), 1800);
    } catch {
      showToast('err', 'Clipboard access unavailable');
    }
  };

  const handleToggleNotification = (key: keyof NotificationPreferences, label: string) => {
    setNotifications((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveNotifications(next);
      showToast('ok', `${label} ${next[key] ? 'enabled' : 'muted'}`);
      return next;
    });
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
            <div className="flex items-center justify-between border-b border-line px-5 pb-3 pt-[calc(1rem+env(safe-area-inset-top,0px))] dark:border-[#22252C]">
              <div className="flex items-center gap-2.5">
                <CoinanceLogo size={28} showWordmark={false} />
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white">
                    Account &amp; Security
                  </h3>
                  <p className="text-[11px] text-muted">KYC Stepper, 2FA, API Keys &amp; Preferences</p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={PRESS_TAP}
                onClick={onClose}
                aria-label="Close profile drawer"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </motion.button>
            </div>

            {/* Spring Segmented Navigation Tabs */}
            <div className="border-b border-line bg-bg-elevate/60 px-4 py-2 dark:border-[#22252C] dark:bg-[#101115]">
              <div
                role="tablist"
                aria-label="Profile settings sections"
                className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-line bg-bg-input p-1 dark:border-[#22252C] dark:bg-[#0A0B0D]"
              >
                {DRAWER_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  const Icon = tab.icon;
                  return (
                    <motion.button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      whileTap={PRESS_TAP}
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative flex min-h-[44px] shrink-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                        isActive
                          ? 'text-[#0A0B0D] dark:text-[#FFFFFF]'
                          : 'text-muted hover:text-[#0A0B0D] dark:hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="profile-settings-tab"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[#1E2128]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1">
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-brand dark:text-lime' : 'text-muted'
                          }`}
                        />
                        <span>{tab.label}</span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div data-lenis-prevent className="thin-scroll ios-scroll flex-1 overflow-y-auto safe-bottom">
              <AnimatePresence mode="wait">
                {activeTab === 'overview' && (
                  <motion.div
                    key="tab-overview"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.16, ease: EASE_APPLE }}
                  >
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

                    {/* Quick Status Summary Grid */}
                    <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                      <div className="grid grid-cols-2 gap-2.5">
                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => setActiveTab('kyc')}
                          className="flex min-h-[44px] flex-col items-start justify-between rounded-xl border border-line bg-bg-elevate p-3 text-left transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316]"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            Verification
                          </span>
                          <span
                            className={`mt-1 text-xs font-semibold ${
                              effectiveKycTier >= 2 ? 'text-bull' : 'text-amber-400'
                            }`}
                          >
                            {effectiveKycTier >= 2 ? 'Tier 2 Verified' : 'Tier 1 · Upgrade'}
                          </span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => setActiveTab('security')}
                          className="flex min-h-[44px] flex-col items-start justify-between rounded-xl border border-line bg-bg-elevate p-3 text-left transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316]"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            2FA &amp; API Keys
                          </span>
                          <span className="mt-1 text-xs font-semibold text-white">
                            {profile.twoFactorEnabled ? '2FA On' : '2FA Off'} · {apiKeys.length} Keys
                          </span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => setActiveTab('security')}
                          className="flex min-h-[44px] flex-col items-start justify-between rounded-xl border border-line bg-bg-elevate p-3 text-left transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316]"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            Whitelist
                          </span>
                          <span
                            className={`mt-1 text-xs font-semibold ${
                              whitelistEnabled ? 'text-bull' : 'text-muted'
                            }`}
                          >
                            {whitelistEnabled
                              ? `Active (${whitelistAddresses.length})`
                              : 'Disabled'}
                          </span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => setActiveTab('preferences')}
                          className="flex min-h-[44px] flex-col items-start justify-between rounded-xl border border-line bg-bg-elevate p-3 text-left transition-colors hover:border-brand/40 dark:border-[#22252C] dark:bg-[#121316]"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            Theme &amp; Workspace
                          </span>
                          <span className="mt-1 text-xs font-semibold capitalize text-white">
                            {theme} · {workspaceMode}
                          </span>
                        </motion.button>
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
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={openPhoneEditor}
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-brand/35 bg-brand/10 px-3 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                            >
                              <Pencil className="h-3 w-3" />
                              {currentPhone ? 'Update' : 'Link'}
                            </motion.button>
                          )}
                        </div>

                        {!editingPhone ? (
                          <div className="mt-2.5 flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2.5">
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
                                  const next =
                                    COUNTRY_CODES.find((c) => c.dialCode === e.target.value) ??
                                    DEFAULT_PHONE_COUNTRY;
                                  setPhoneCountry(next);
                                }}
                                className="min-h-[44px] shrink-0 border-r border-line bg-bg-input px-2.5 text-xs font-semibold text-white focus:outline-none"
                              >
                                {COUNTRY_CODES.map((c) => (
                                  <option
                                    key={`${c.code}-${c.dialCode}`}
                                    value={c.dialCode}
                                    className="bg-bg-card text-white"
                                  >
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
                                className="tabular min-h-[44px] w-full bg-transparent px-3 text-xs font-medium text-white placeholder:text-muted focus:outline-none"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                disabled={phoneSaving}
                                onClick={handleSavePhone}
                                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                              >
                                {phoneSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                Save
                              </motion.button>
                              {currentPhone && (
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  disabled={phoneSaving}
                                  onClick={handleRemovePhone}
                                  className="min-h-[44px] rounded-lg border border-bear/30 bg-bear/10 px-3 text-xs font-medium text-bear transition-colors hover:bg-bear/20 disabled:opacity-60"
                                >
                                  Remove
                                </motion.button>
                              )}
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                disabled={phoneSaving}
                                onClick={() => setEditingPhone(false)}
                                className="min-h-[44px] rounded-lg border border-line bg-bg-input px-3 text-xs font-medium text-muted transition-colors hover:text-white"
                              >
                                Cancel
                              </motion.button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Admin panel entry (admin role only) */}
                    {isAdmin && (
                      <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                        <motion.button
                          type="button"
                          whileTap={PRESS_TAP}
                          onClick={() => onEnterAdmin?.()}
                          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-onBrand transition-colors hover:bg-brand-400"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                          Enter Admin Panel
                        </motion.button>
                      </div>
                    )}

                    {/* Account actions */}
                    <div className="px-5 py-4 pb-6">
                      <motion.button
                        type="button"
                        whileTap={PRESS_TAP}
                        onClick={async () => {
                          await signOut();
                          onClose();
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-bear/30 bg-bear/10 py-2.5 text-sm font-semibold text-bear transition-colors hover:bg-bear/20"
                      >
                        <LogOut className="h-4 w-4" />
                        Log Out
                      </motion.button>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'kyc' && (
                  <motion.div
                    key="tab-kyc"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.16, ease: EASE_APPLE }}
                    className="space-y-4 px-5 py-4 pb-8"
                  >
                    {/* Stepper Header */}
                    <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                          <BadgeCheck className="h-4 w-4 text-brand" /> Tiered KYC Verification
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

                      {/* 3-Step Horizontal Indicator */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { step: 1 as const, title: '1. Country & Basic' },
                            { step: 2 as const, title: '2. ID / Instant' },
                            { step: 3 as const, title: '3. Tier 2 Verified' },
                          ] as const
                        ).map((item) => {
                          const isCurrent = kycStep === item.step;
                          const isDone =
                            (item.step < kycStep) ||
                            (item.step === 3 && effectiveKycTier >= 2) ||
                            (effectiveKycTier >= 2 && item.step <= 3);
                          const disabled = item.step === 3 && effectiveKycTier < 2;

                          return (
                            <motion.button
                              key={item.step}
                              type="button"
                              whileTap={disabled ? undefined : PRESS_TAP}
                              disabled={disabled}
                              onClick={() => goToKycStep(item.step)}
                              className={`flex min-h-[44px] flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                                isCurrent
                                  ? 'border-brand/60 bg-brand/10 text-white dark:border-lime/50 dark:bg-lime/10'
                                  : isDone
                                    ? 'border-bull/30 bg-bull/10 text-bull'
                                    : 'border-line bg-bg-input text-muted opacity-70'
                              }`}
                            >
                              <div className="flex w-full items-center justify-between">
                                <span className="text-[10px] font-bold uppercase tracking-wider">
                                  Step {item.step}
                                </span>
                                {isDone && <Check className="h-3 w-3 shrink-0 text-bull" />}
                              </div>
                              <span className="mt-0.5 truncate text-[10px] font-medium">
                                {item.title.replace(/^\d+\.\s*/, '')}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>

                      {/* Directional Animated Step Content */}
                      <div className="mt-4 overflow-hidden">
                        <AnimatePresence mode="wait" custom={kycDirection}>
                          {kycStep === 1 && (
                            <motion.div
                              key="kyc-step-1"
                              custom={kycDirection}
                              variants={kycStepVariants}
                              initial="enter"
                              animate="center"
                              exit="exit"
                              transition={{ duration: 0.22, ease: EASE_APPLE }}
                              className="space-y-3"
                            >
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

                              <div>
                                <label
                                  htmlFor="kyc-country-input"
                                  className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted"
                                >
                                  <Globe className="h-3.5 w-3.5 text-brand" />
                                  Country / Region of Residence
                                </label>
                                <input
                                  id="kyc-country-input"
                                  type="text"
                                  value={kycCountry}
                                  onChange={(e) => setKycCountry(e.target.value)}
                                  placeholder="e.g. India, Singapore, United States"
                                  className="min-h-[44px] w-full rounded-xl border border-line bg-bg-input px-3 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                                />
                              </div>

                              <div className="rounded-lg border border-line bg-bg-input/70 px-3 py-2 text-[11px] text-muted">
                                Account Holder:{' '}
                                <span className="font-semibold text-white">
                                  {profile.displayName ?? profile.email ?? currentPhone ?? 'Trader'}
                                </span>
                              </div>

                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => goToKycStep(2)}
                                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                              >
                                <span>Continue to Identity Verification</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </motion.button>
                            </motion.div>
                          )}

                          {kycStep === 2 && (
                            <motion.div
                              key="kyc-step-2"
                              custom={kycDirection}
                              variants={kycStepVariants}
                              initial="enter"
                              animate="center"
                              exit="exit"
                              transition={{ duration: 0.22, ease: EASE_APPLE }}
                              className="space-y-3"
                            >
                              <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-input p-1 text-[11px] font-semibold">
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => setKycMode('instant')}
                                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg transition-colors ${
                                    kycMode === 'instant'
                                      ? 'bg-brand text-onBrand'
                                      : 'text-muted hover:text-white'
                                  }`}
                                >
                                  <Zap className="h-3.5 w-3.5" /> Instant Verify
                                </motion.button>
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => setKycMode('document')}
                                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg transition-colors ${
                                    kycMode === 'document'
                                      ? 'bg-brand text-onBrand'
                                      : 'text-muted hover:text-white'
                                  }`}
                                >
                                  <FileCheck2 className="h-3.5 w-3.5" /> Document ID
                                </motion.button>
                              </div>

                              {kycMode === 'instant' ? (
                                <div className="space-y-3 rounded-xl border border-line bg-bg-input/60 p-3">
                                  <p className="text-[11px] leading-relaxed text-muted">
                                    Complete instant Tier 2 verification for{' '}
                                    <span className="font-semibold text-white">
                                      {kycCountry || 'your region'}
                                    </span>{' '}
                                    to unlock external crypto withdrawals and 125x perpetual margin immediately.
                                  </p>
                                  <div className="flex items-center gap-2">
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => goToKycStep(1)}
                                      className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-bg-input px-3 text-xs font-medium text-muted transition-colors hover:text-white"
                                    >
                                      <ArrowLeft className="h-3.5 w-3.5" /> Back
                                    </motion.button>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => handleUpgradeKyc('instant')}
                                      disabled={kycLoading}
                                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                                    >
                                      {kycLoading ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                      )}
                                      Upgrade to Tier 2 Verified
                                    </motion.button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-col gap-2.5">
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="text"
                                      value={kycCountry}
                                      onChange={(e) => setKycCountry(e.target.value)}
                                      placeholder="Country"
                                      aria-label="Issuing country"
                                      className="min-h-[44px] rounded-xl border border-line bg-bg-input px-3 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                                    />
                                    <select
                                      value={kycDocType}
                                      onChange={(e) => setKycDocType(e.target.value)}
                                      aria-label="Document type"
                                      className="min-h-[44px] rounded-xl border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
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
                                    className="min-h-[44px] rounded-xl border border-line bg-bg-input px-3 text-xs uppercase tracking-wide text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-brand focus:outline-none"
                                  />
                                  <div className="flex items-center gap-2">
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => goToKycStep(1)}
                                      className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-bg-input px-3 text-xs font-medium text-muted transition-colors hover:text-white"
                                    >
                                      <ArrowLeft className="h-3.5 w-3.5" /> Back
                                    </motion.button>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => handleUpgradeKyc('document')}
                                      disabled={kycLoading}
                                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-60"
                                    >
                                      {kycLoading ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <FileCheck2 className="h-3.5 w-3.5" />
                                      )}
                                      Submit &amp; Verify Tier 2
                                    </motion.button>
                                  </div>
                                </div>
                              )}
                            </motion.div>
                          )}

                          {kycStep === 3 && (
                            <motion.div
                              key="kyc-step-3"
                              custom={kycDirection}
                              variants={kycStepVariants}
                              initial="enter"
                              animate="center"
                              exit="exit"
                              transition={{ duration: 0.22, ease: EASE_APPLE }}
                              className="space-y-3"
                            >
                              <div className="rounded-xl border border-bull/30 bg-bull/10 p-4">
                                <div className="flex items-start gap-3">
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bull/20 text-bull">
                                    <ShieldCheck className="h-5 w-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-sm font-bold text-bull">
                                      Tier 2 Verified Active
                                    </div>
                                    <p className="mt-1 text-xs leading-relaxed text-white/85">
                                      Your identity verification is complete ({profile.country ?? kycCountry}).
                                      External crypto withdrawals, 125x perpetual futures, and priority P2P limits are unlocked.
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                                <div className="rounded-lg border border-line bg-bg-input p-2.5">
                                  <div className="text-[10px] text-muted">Futures</div>
                                  <div className="mt-0.5 font-bold text-bull">Up to 125x</div>
                                </div>
                                <div className="rounded-lg border border-line bg-bg-input p-2.5">
                                  <div className="text-[10px] text-muted">Withdrawals</div>
                                  <div className="mt-0.5 font-bold text-bull">Unlocked</div>
                                </div>
                                <div className="rounded-lg border border-line bg-bg-input p-2.5">
                                  <div className="text-[10px] text-muted">P2P Escrow</div>
                                  <div className="mt-0.5 font-bold text-bull">Priority</div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => setActiveTab('security')}
                                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  Configure Security &amp; API
                                </motion.button>
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => goToKycStep(1)}
                                  className="min-h-[44px] rounded-xl border border-line bg-bg-input px-3 text-xs font-medium text-muted transition-colors hover:text-white"
                                >
                                  Review
                                </motion.button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'security' && (
                  <motion.div
                    key="tab-security"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.16, ease: EASE_APPLE }}
                  >
                    {/* TOTP 2FA section */}
                    <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                      <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                        <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                          <KeyRound className="h-4 w-4 text-brand" /> TOTP 2FA Authenticator
                        </h4>
                        {!twoFASetup ? (
                          <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2.5">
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
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={async () => {
                                  const res = await disable2FA();
                                  showToast(
                                    res.ok ? 'ok' : 'err',
                                    res.ok ? '2FA disabled' : res.error ?? 'Failed',
                                  );
                                }}
                                className="min-h-[44px] rounded-xl border border-line bg-bg-input py-2.5 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
                              >
                                Disable 2FA
                              </motion.button>
                            ) : (
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => setTwoFASetup(true)}
                                className="min-h-[44px] rounded-xl border border-brand/40 bg-brand/10 py-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand/20"
                              >
                                Set Up TOTP 2FA
                              </motion.button>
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

                    {/* API Keys Manager */}
                    <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                      <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                              <Key className="h-4 w-4 text-brand" /> API Keys Manager
                            </h4>
                            <p className="mt-0.5 text-[11px] text-muted">
                              Programmatic REST &amp; WebSocket keys scoped to your account.
                            </p>
                          </div>
                          {!creatingApiKey && (
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => setCreatingApiKey(true)}
                              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-brand/35 bg-brand/10 px-3 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Create Key
                            </motion.button>
                          )}
                        </div>

                        {creatingApiKey && (
                          <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-line bg-bg-input p-3">
                            <div>
                              <label
                                htmlFor="api-key-label-input"
                                className="mb-1 block text-[11px] font-medium text-muted"
                              >
                                Key Label
                              </label>
                              <input
                                id="api-key-label-input"
                                type="text"
                                maxLength={40}
                                value={apiKeyLabel}
                                onChange={(e) => setApiKeyLabel(e.target.value)}
                                placeholder="e.g. Quant Momentum Bot"
                                className="min-h-[44px] w-full rounded-lg border border-line bg-bg-card px-3 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                              />
                            </div>

                            <div>
                              <span className="mb-1.5 block text-[11px] font-medium text-muted">
                                Permission Scopes
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {API_KEY_SCOPES.map((scope) => {
                                  const selected = apiKeyScopes.includes(scope);
                                  return (
                                    <motion.button
                                      key={scope}
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => toggleApiKeyScope(scope)}
                                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                                        selected
                                          ? 'border-brand/50 bg-brand/15 text-brand dark:border-lime/50 dark:bg-lime/15 dark:text-lime'
                                          : 'border-line bg-bg-card text-muted hover:text-white'
                                      }`}
                                    >
                                      {selected && <Check className="h-3 w-3 shrink-0" />}
                                      {scope}
                                    </motion.button>
                                  );
                                })}
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="api-key-ip-input"
                                className="mb-1 block text-[11px] font-medium text-muted"
                              >
                                IP Restriction (optional)
                              </label>
                              <input
                                id="api-key-ip-input"
                                type="text"
                                value={apiKeyIp}
                                onChange={(e) => setApiKeyIp(e.target.value)}
                                placeholder="e.g. 203.0.113.10, 198.51.100.0/24"
                                className="min-h-[44px] w-full rounded-lg border border-line bg-bg-card px-3 font-mono text-xs text-white placeholder:font-sans placeholder:text-muted focus:border-brand focus:outline-none"
                              />
                            </div>

                            <div className="flex items-center gap-2 pt-0.5">
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={handleCreateApiKey}
                                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                              >
                                <Key className="h-3.5 w-3.5" />
                                Generate API Key
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => {
                                  setCreatingApiKey(false);
                                  setApiKeyLabel('');
                                  setApiKeyIp('');
                                  setApiKeyScopes(['Read-Only']);
                                }}
                                className="min-h-[44px] rounded-lg border border-line bg-bg-card px-3 text-xs font-medium text-muted hover:text-white"
                              >
                                Cancel
                              </motion.button>
                            </div>
                          </div>
                        )}

                        <div className="mt-3 flex flex-col gap-2">
                          {apiKeys.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-line bg-bg-input/50 px-3 py-3 text-center text-[11px] text-muted">
                              No API keys created yet. Create a scoped key for automated trading.
                            </div>
                          ) : (
                            apiKeys.map((item) => {
                              const secretVisible = Boolean(revealedSecretIds[item.id]);
                              return (
                                <div
                                  key={item.id}
                                  className="rounded-lg border border-line bg-bg-input p-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate text-xs font-semibold text-white">
                                          {item.label}
                                        </span>
                                        <span className="text-[10px] text-muted">
                                          · {formatRelativeTime(item.createdAt)}
                                        </span>
                                      </div>
                                      <div className="mt-1.5 flex flex-wrap gap-1">
                                        {item.scopes.map((s) => (
                                          <span
                                            key={s}
                                            className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold text-brand dark:bg-lime/15 dark:text-lime"
                                          >
                                            {s}
                                          </span>
                                        ))}
                                        <span className="rounded bg-bg-hover px-1.5 py-0.5 font-mono text-[10px] text-muted">
                                          {item.ipRestriction
                                            ? `IP: ${item.ipRestriction}`
                                            : 'IP: Unrestricted'}
                                        </span>
                                      </div>
                                    </div>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() => handleRevokeApiKey(item.id, item.label)}
                                      aria-label={`Revoke API key ${item.label}`}
                                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-bear/30 bg-bear/10 text-bear transition-colors hover:bg-bear/20"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </motion.button>
                                  </div>

                                  {/* Public Key */}
                                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg-card px-2.5 py-1.5">
                                    <div className="min-w-0">
                                      <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
                                        API Key
                                      </div>
                                      <div className="tabular truncate font-mono text-[11px] text-white">
                                        {item.apiKey}
                                      </div>
                                    </div>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() =>
                                        handleCopyText(
                                          item.apiKey,
                                          `${item.id}-key`,
                                          'API key copied',
                                        )
                                      }
                                      aria-label={`Copy API key ${item.label}`}
                                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg-hover hover:text-white"
                                    >
                                      {copiedId === `${item.id}-key` ? (
                                        <Check className="h-3.5 w-3.5 text-bull" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </motion.button>
                                  </div>

                                  {/* Secret Key with masked toggle */}
                                  <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-lg border border-line/70 bg-bg-card px-2.5 py-1.5">
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
                                        Secret Key
                                      </div>
                                      <div className="tabular truncate font-mono text-[11px] text-white">
                                        {secretVisible ? item.secret : maskToken(item.secret)}
                                      </div>
                                    </div>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() =>
                                        setRevealedSecretIds((prev) => ({
                                          ...prev,
                                          [item.id]: !prev[item.id],
                                        }))
                                      }
                                      aria-label={
                                        secretVisible
                                          ? `Hide secret for ${item.label}`
                                          : `Reveal secret for ${item.label}`
                                      }
                                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg-hover hover:text-white"
                                    >
                                      {secretVisible ? (
                                        <EyeOff className="h-3.5 w-3.5" />
                                      ) : (
                                        <Eye className="h-3.5 w-3.5" />
                                      )}
                                    </motion.button>
                                    <motion.button
                                      type="button"
                                      whileTap={PRESS_TAP}
                                      onClick={() =>
                                        handleCopyText(
                                          item.secret,
                                          `${item.id}-secret`,
                                          'API secret copied',
                                        )
                                      }
                                      aria-label={`Copy secret for ${item.label}`}
                                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg-hover hover:text-white"
                                    >
                                      {copiedId === `${item.id}-secret` ? (
                                        <Check className="h-3.5 w-3.5 text-bull" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </motion.button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Anti-Phishing Code section */}
                    <div className="border-b border-line px-5 py-4 dark:border-[#22252C]">
                      <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                            <ShieldCheck className="h-4 w-4 text-brand" /> Anti-Phishing Code
                          </h4>
                          {!editingAntiPhish && (
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => setEditingAntiPhish(true)}
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-brand/35 bg-brand/10 px-3 text-[11px] font-semibold text-brand transition-colors hover:bg-brand/20"
                            >
                              <Pencil className="h-3 w-3" />
                              {antiPhishingCode ? 'Edit' : 'Set Code'}
                            </motion.button>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">
                          Shown on Login &amp; Withdrawal confirmations so you can verify genuine Coinance prompts.
                        </p>

                        {/* Live preview pill */}
                        <div className="mt-2.5 flex items-center justify-between rounded-lg border border-line bg-bg-input px-3 py-2.5">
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
                              className="min-h-[44px] rounded-lg border border-line bg-bg-input px-3 font-mono text-xs text-white placeholder:font-sans placeholder:text-muted focus:border-brand focus:outline-none"
                            />
                            <div className="flex items-center gap-2">
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={handleSaveAntiPhish}
                                className="min-h-[44px] flex-1 rounded-lg bg-brand text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
                              >
                                Save Code
                              </motion.button>
                              {antiPhishingCode && (
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={handleClearAntiPhish}
                                  className="min-h-[44px] rounded-lg border border-bear/30 bg-bear/10 px-3 text-xs font-medium text-bear transition-colors hover:bg-bear/20"
                                >
                                  Clear
                                </motion.button>
                              )}
                              <motion.button
                                type="button"
                                whileTap={PRESS_TAP}
                                onClick={() => {
                                  setAntiPhishInput(antiPhishingCode ?? '');
                                  setEditingAntiPhish(false);
                                }}
                                className="min-h-[44px] rounded-lg border border-line bg-bg-input px-3 text-xs font-medium text-muted hover:text-white"
                              >
                                Cancel
                              </motion.button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Withdrawal Address Whitelist section */}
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
                                next
                                  ? 'Withdrawal whitelist enabled'
                                  : 'Withdrawal whitelist disabled',
                              );
                            }}
                            className="inline-flex min-h-[44px] items-center px-1"
                          >
                            <span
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
                            </span>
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
                                    <span className="text-[10px] font-semibold text-muted">
                                      {entry.network}
                                    </span>
                                    <span className="truncate text-xs font-medium text-white">
                                      {entry.label}
                                    </span>
                                  </div>
                                  <div className="tabular mt-0.5 truncate font-mono text-[11px] text-muted">
                                    {entry.address}
                                  </div>
                                </div>
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => {
                                    removeWhitelistAddress(entry.id);
                                    showToast('ok', 'Whitelisted address removed');
                                  }}
                                  aria-label={`Remove ${entry.label}`}
                                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bear/15 hover:text-bear"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </motion.button>
                              </div>
                            ))
                          )}

                          {!addingWl ? (
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => setAddingWl(true)}
                              className="mt-1 flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-brand/35 bg-brand/10 text-xs font-semibold text-brand transition-colors hover:bg-brand/20"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add Whitelisted Address
                            </motion.button>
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
                                  className="min-h-[44px] rounded-lg border border-line bg-bg-card px-2.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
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
                                  className="min-h-[44px] rounded-lg border border-line bg-bg-card px-2.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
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
                                className="min-h-[44px] rounded-lg border border-line bg-bg-card px-2.5 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                              />
                              <input
                                type="text"
                                value={wlAddress}
                                onChange={(e) => setWlAddress(e.target.value)}
                                placeholder={`Enter ${wlCoin} (${wlNetwork}) address`}
                                aria-label="Whitelisted address"
                                className="min-h-[44px] rounded-lg border border-line bg-bg-card px-2.5 font-mono text-xs text-white placeholder:font-sans placeholder:text-muted focus:border-brand focus:outline-none"
                              />
                              <div className="flex items-center gap-2">
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={handleAddWhitelist}
                                  className="min-h-[44px] flex-1 rounded-lg bg-brand text-xs font-semibold text-onBrand hover:bg-brand-400"
                                >
                                  Save Address
                                </motion.button>
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={() => {
                                    setAddingWl(false);
                                    setWlAddress('');
                                    setWlLabel('');
                                  }}
                                  className="min-h-[44px] rounded-lg border border-line bg-bg-card px-3 text-xs font-medium text-muted hover:text-white"
                                >
                                  Cancel
                                </motion.button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Active Sessions & Devices section */}
                    <div className="px-5 py-4 pb-8">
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
                                <motion.button
                                  type="button"
                                  whileTap={PRESS_TAP}
                                  onClick={async () => {
                                    await revokeSession(sess.id);
                                    showToast(
                                      'ok',
                                      sess.isCurrent ? 'Current session revoked' : 'Session revoked',
                                    );
                                  }}
                                  className="min-h-[44px] shrink-0 rounded-lg border border-bear/30 bg-bear/10 px-3 text-[11px] font-semibold text-bear transition-colors hover:bg-bear/20"
                                >
                                  Revoke
                                </motion.button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'preferences' && (
                  <motion.div
                    key="tab-preferences"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.16, ease: EASE_APPLE }}
                    className="space-y-4 px-5 py-4 pb-8"
                  >
                    {/* Theme & Workspace Toggles */}
                    <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                      <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                        <LayoutGrid className="h-4 w-4 text-brand" /> Appearance &amp; Workspace
                      </h4>

                      <div className="space-y-3">
                        {/* Theme Mode */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-medium text-muted">Interface Theme</span>
                            <span className="font-semibold capitalize text-white">{theme}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-bg-input p-1">
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => {
                                setTheme('dark');
                                showToast('ok', 'Dark theme activated');
                              }}
                              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                theme === 'dark'
                                  ? 'bg-[#1E2128] text-white shadow-sm'
                                  : 'text-muted hover:text-white'
                              }`}
                            >
                              <Moon className="h-3.5 w-3.5" />
                              Dark
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => {
                                setTheme('light');
                                showToast('ok', 'Light theme activated');
                              }}
                              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                theme === 'light'
                                  ? 'bg-white text-[#0A0B0D] shadow-sm'
                                  : 'text-muted hover:text-white'
                              }`}
                            >
                              <Sun className="h-3.5 w-3.5" />
                              Light
                            </motion.button>
                          </div>
                        </div>

                        {/* Workspace Mode */}
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-medium text-muted">Trading Workspace</span>
                            <span className="font-semibold capitalize text-white">{workspaceMode}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-bg-input p-1">
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => {
                                setWorkspaceMode('pro');
                                showToast('ok', 'Pro terminal workspace enabled');
                              }}
                              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                workspaceMode === 'pro'
                                  ? 'bg-brand text-onBrand shadow-sm'
                                  : 'text-muted hover:text-white'
                              }`}
                            >
                              Pro Terminal
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={PRESS_TAP}
                              onClick={() => {
                                setWorkspaceMode('simple');
                                showToast('ok', 'Simple workspace enabled');
                              }}
                              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                workspaceMode === 'simple'
                                  ? 'bg-brand text-onBrand shadow-sm'
                                  : 'text-muted hover:text-white'
                              }`}
                            >
                              Simple View
                            </motion.button>
                          </div>
                          <p className="mt-1.5 text-[11px] text-muted">
                            {workspaceMode === 'pro'
                              ? 'Pro displays full orderbook depth, multi-pane charts, and advanced order controls.'
                              : 'Simple prioritizes quick conversions, spot execution, and portfolio overview.'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Notification Switches */}
                    <div className="rounded-xl border border-line bg-bg-elevate p-4 dark:border-[#22252C] dark:bg-[#121316]">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
                          <Bell className="h-4 w-4 text-brand" /> Notifications
                        </h4>
                        <span className="rounded-full bg-bg-input px-2 py-0.5 text-[10px] font-semibold text-muted">
                          Auto-saved
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {NOTIFICATION_ITEMS.map((item) => {
                          const enabled = notifications[item.key];
                          return (
                            <div
                              key={item.key}
                              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg-input px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white">{item.label}</div>
                                <div className="mt-0.5 text-[11px] leading-snug text-muted">
                                  {item.description}
                                </div>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={enabled}
                                aria-label={`Toggle ${item.label}`}
                                onClick={() => handleToggleNotification(item.key, item.label)}
                                className="inline-flex min-h-[44px] shrink-0 items-center px-1"
                              >
                                <span
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors ${
                                    enabled
                                      ? 'border-bull/50 bg-bull/25'
                                      : 'border-line bg-bg-card'
                                  }`}
                                >
                                  <motion.span
                                    layout
                                    transition={SPRING_SNAPPY}
                                    className={`inline-block h-4 w-4 rounded-full ${
                                      enabled ? 'translate-x-5 bg-bull' : 'translate-x-1 bg-muted'
                                    }`}
                                  />
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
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
            <motion.button
              type="button"
              whileTap={PRESS_TAP}
              onClick={handleCopy}
              aria-label="Copy manual 2FA key"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-line bg-bg-card text-muted transition-colors hover:border-brand/50 hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-bull" /> : <Copy className="h-3.5 w-3.5" />}
            </motion.button>
          </div>
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            onClick={() => setStep('verify')}
            className="min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400"
          >
            I&apos;ve scanned it — Continue
          </motion.button>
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
              className="inline-flex min-h-[44px] items-center gap-1 font-medium text-brand hover:underline"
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
            className="tabular mx-auto min-h-[44px] w-44 rounded-xl border border-line bg-bg-input px-3 py-3 text-center text-lg font-semibold tracking-[0.3em] text-white placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          {verifyError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 text-[11px] font-medium text-bear">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{verifyError}</span>
            </div>
          )}
          <motion.button
            type="button"
            whileTap={PRESS_TAP}
            disabled={code.length !== 6}
            onClick={handleVerify}
            className="min-h-[44px] rounded-xl bg-brand py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 disabled:opacity-40"
          >
            Verify &amp; Enable
          </motion.button>
        </>
      )}
      <motion.button
        type="button"
        whileTap={PRESS_TAP}
        onClick={onCancel}
        className="min-h-[44px] rounded-xl border border-line bg-bg-input py-2 text-xs font-medium text-muted transition-colors hover:bg-bg-hover hover:text-white"
      >
        Cancel
      </motion.button>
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
