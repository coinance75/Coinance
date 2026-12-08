import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  ExternalLink,
  FileCheck2,
  Info,
  KeyRound,
  Laptop,
  Layers,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type { Page } from '@/types';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import {
  ApkStatusPill,
  AppleIcon,
  CopyActionButton,
  DownloadReleaseBoundary,
  OsDetectionBadge,
  PlayStoreIcon,
  QrMatrixSvg,
  type ClientOs,
  type DownloadReleaseState,
} from '@/components/DownloadAppModal';

export interface DownloadPageProps {
  onNavigate?: (page: Page) => void;
  onBack?: () => void;
}

type StoreDialogKind = 'play' | 'apple' | null;
type QrMode = 'page' | 'apk';
type GuideTab = 'android' | 'ios' | 'manifest';

interface OsRecommendation {
  title: string;
  headline: string;
  description: string;
  primaryLabel: string;
  secondaryLabel: string;
}

const OS_PREVIEW_OPTIONS: { id: ClientOs; label: string }[] = [
  { id: 'android', label: 'Android' },
  { id: 'ios', label: 'iOS' },
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
];

const ANDROID_STEPS = [
  {
    step: '01',
    title: 'Download Signed APK',
    detail: 'Save coinance-latest.apk directly from coinance.in or the configured CDN mirror.',
  },
  {
    step: '02',
    title: 'Verify SHA-256 & Trust Source',
    detail: 'Match the file checksum against /downloads/release.json and allow browser installs.',
  },
  {
    step: '03',
    title: 'Install & Trade',
    detail: 'Launch Coinance (in.coinance.exchange) with native Spot, Futures & unified wallets.',
  },
];

const ANDROID_CHECKLIST_ITEMS = [
  {
    id: 'android-keystore',
    label: 'Generate RSA-2048 release keystore (coinance-release.keystore) outside git',
  },
  {
    id: 'android-version',
    label: 'Bump versionCode & versionName in android/app/build.gradle and release.json',
  },
  {
    id: 'android-apk-aab',
    label: 'Build ./gradlew assembleRelease (APK) and ./gradlew bundleRelease (Play AAB)',
  },
  {
    id: 'android-sha256',
    label: 'Verify signature with apksigner and record SHA-256 in public/downloads/release.json',
  },
  {
    id: 'android-play',
    label: 'Upload app-release.aab to Google Play Console & set VITE_PLAY_STORE_URL once live',
  },
];

const IOS_CHECKLIST_ITEMS = [
  {
    id: 'ios-sync',
    label: 'Run npm run build && npx cap sync ios && npx cap open ios on macOS (Xcode 15+)',
  },
  {
    id: 'ios-signing',
    label: 'Confirm Team, Bundle ID in.coinance.exchange, Display Name Coinance & iOS 13.0+ target',
  },
  {
    id: 'ios-archive',
    label: 'Select Any iOS Device (arm64) -> Product -> Archive -> Upload to App Store Connect',
  },
  {
    id: 'ios-testflight',
    label: 'Complete export compliance & verify Internal/External TestFlight build on device',
  },
  {
    id: 'ios-review',
    label: 'Submit App Privacy labels, financial disclosures, screenshots & set VITE_APP_STORE_URL',
  },
];

const ANDROID_BUILD_COMMANDS = `npm run typecheck && npm run lint && npm run build
npx cap sync android

# One-time RSA-2048 keystore generation (never commit *.keystore)
keytool -genkeypair -v \\
  -keystore android/app/coinance-release.keystore \\
  -alias coinance-key -keyalg RSA -keysize 2048 -validity 10000

cd android
./gradlew assembleRelease   # -> app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease     # -> app/build/outputs/bundle/release/app-release.aab
cd ..

cp android/app/build/outputs/apk/release/app-release.apk public/downloads/coinance-latest.apk
shasum -a 256 public/downloads/coinance-latest.apk`;

const IOS_BUILD_COMMANDS = `npm run typecheck && npm run lint && npm run build
npx cap sync ios
npx cap open ios

# Inside Xcode 15+:
# 1. Target "App" -> Signing & Capabilities -> Team + Bundle ID: in.coinance.exchange
# 2. Bump MARKETING_VERSION & CURRENT_PROJECT_VERSION (target iOS 13.0+)
# 3. Destination: Any iOS Device (arm64) -> Product -> Archive
# 4. Organizer -> Distribute App -> App Store Connect -> Upload`;

function getOsRecommendation(os: ClientOs, release: DownloadReleaseState): OsRecommendation {
  switch (os) {
    case 'android':
      return {
        title: 'Recommended for Android',
        headline: release.playStoreUrl
          ? 'Install via Google Play or Direct Signed APK'
          : `Download Signed Android APK (${release.displayVersion})`,
        description: `Your device supports ${release.minAndroid}. Install the signed Capacitor 6 APK directly or open Google Play when live.`,
        primaryLabel: release.playStoreUrl
          ? 'Open Google Play'
          : `Download APK (${release.displayVersion})`,
        secondaryLabel: 'Verify Checksum & Guide',
      };
    case 'ios':
      return {
        title: 'Recommended for iPhone & iPad',
        headline: release.appStoreUrl
          ? 'Download Coinance on the Apple App Store'
          : 'Join iOS TestFlight or Add Web App to Home Screen',
        description: release.appStoreUrl
          ? `Native Capacitor 6 iOS release (${release.minIos}) ready for iPhone & iPad.`
          : `App Store Connect status: ${release.testFlightStatus}. Install via TestFlight or Safari Share → Add to Home Screen.`,
        primaryLabel: release.appStoreUrl ? 'Open App Store' : 'View TestFlight & Safari Guide',
        secondaryLabel: 'iOS Release Checklist',
      };
    case 'macos':
      return {
        title: 'macOS Workstation Detected',
        headline: 'Scan QR Code on Mobile or Build iOS/Android Targets',
        description:
          'Transfer the Download Center link to your phone with the QR code, sideload the Android APK, or archive the iOS build in Xcode.',
        primaryLabel: 'Jump to QR & Mobile Link',
        secondaryLabel: 'Capacitor 6 Build Notes',
      };
    case 'windows':
    case 'linux':
      return {
        title: `${os === 'windows' ? 'Windows' : 'Linux'} Desktop Detected`,
        headline: 'Scan QR Code on Your Phone or Download the Android APK',
        description:
          'Use the scannable QR code to open Coinance on Android/iOS, or download coinance-latest.apk directly to transfer via USB.',
        primaryLabel: `Download Android APK (${release.displayVersion})`,
        secondaryLabel: 'Jump to QR Code',
      };
    default:
      return {
        title: 'Multi-Platform Distribution',
        headline: 'Choose Android APK, Google Play, or Apple App Store',
        description:
          'Download the verified Capacitor 6 mobile package or scan the QR code to launch directly on your phone.',
        primaryLabel: `Download Android APK (${release.displayVersion})`,
        secondaryLabel: 'Release Notes & Build Guide',
      };
  }
}

export function DownloadPage({ onNavigate, onBack }: DownloadPageProps = {}) {
  const [osOverride, setOsOverride] = useState<ClientOs | null>(null);
  const [storeDialog, setStoreDialog] = useState<StoreDialogKind>(null);
  const [qrMode, setQrMode] = useState<QrMode>('page');
  const [showPendingHint, setShowPendingHint] = useState(false);
  const [guideExpanded, setGuideExpanded] = useState(true);
  const [guideTab, setGuideTab] = useState<GuideTab>('android');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!storeDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStoreDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [storeDialog]);

  const toggleChecklistItem = useCallback((id: string) => {
    setCheckedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const scrollToSection = useCallback((sectionId: string, tab?: GuideTab) => {
    if (tab) {
      setGuideExpanded(true);
      setGuideTab(tab);
    }
    if (typeof document !== 'undefined') {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  return (
    <DownloadReleaseBoundary active>
      {(release) => {
        const activeOs = osOverride ?? release.detectedOs;
        const recommendation = getOsRecommendation(activeOs, release);
        const qrTargetValue =
          qrMode === 'apk'
            ? typeof window !== 'undefined' &&
              window.location.protocol.startsWith('http') &&
              release.apkUrl.startsWith('/')
              ? `${window.location.origin}${release.apkUrl}`
              : release.apkUrl
            : release.shareUrl;

        const handleApkDownloadClick = (e: MouseEvent<HTMLAnchorElement>) => {
          if (release.apkStatus === 'pending') {
            e.preventDefault();
            setShowPendingHint(true);
          }
        };

        const handlePrimaryBannerAction = () => {
          if (activeOs === 'android') {
            if (release.playStoreUrl) {
              window.open(release.playStoreUrl, '_blank', 'noopener,noreferrer');
            } else {
              scrollToSection('android-apk-card');
            }
            return;
          }
          if (activeOs === 'ios') {
            if (release.appStoreUrl) {
              window.open(release.appStoreUrl, '_blank', 'noopener,noreferrer');
            } else {
              setStoreDialog('apple');
            }
            return;
          }
          if (activeOs === 'macos') {
            scrollToSection('qr-handoff-card');
            return;
          }
          scrollToSection('android-apk-card');
        };

        const handleSecondaryBannerAction = () => {
          if (activeOs === 'ios') {
            scrollToSection('release-build-guide', 'ios');
            return;
          }
          if (activeOs === 'windows' || activeOs === 'linux') {
            scrollToSection('qr-handoff-card');
            return;
          }
          scrollToSection('release-build-guide', 'android');
        };

        const androidDoneCount = ANDROID_CHECKLIST_ITEMS.filter((i) => checkedItems[i.id]).length;
        const iosDoneCount = IOS_CHECKLIST_ITEMS.filter((i) => checkedItems[i.id]).length;

        return (
          <div className="mx-auto max-w-7xl space-y-5 px-4 pb-nav pt-4 md:px-6 md:pt-6">
            {/* Page Top Bar */}
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {(onBack || onNavigate) && (
                  <button
                    type="button"
                    onClick={() => (onBack ? onBack() : onNavigate?.('home'))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-card px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
                <CoinanceLogo
                  size="md"
                  wordmarkSuffix="Download Center"
                  subtitle="Native Capacitor 6 Mobile Distribution · in.coinance.exchange"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-line bg-bg-input px-2.5 py-1 text-xs font-semibold text-white dark:border-lime/30 dark:bg-lime/10 dark:text-lime">
                  {release.displayVersion} (Build {release.versionCode})
                </span>
                <ApkStatusPill status={release.apkStatus} />
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('trade')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-card px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
                  >
                    Web Terminal <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </header>

            {/* (a) OS Auto-Detection Banner */}
            <section className="okx-panel-elevated relative overflow-hidden rounded-3xl p-5 dark:border-[#22252C] dark:bg-[#121316] md:p-7">
              <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <OsDetectionBadge os={activeOs} />
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-input/80 px-2.5 py-0.5 text-[11px] font-medium text-muted">
                      <Cpu className="h-3 w-3 text-brand" /> {recommendation.title}
                    </span>
                    {osOverride && (
                      <button
                        type="button"
                        onClick={() => setOsOverride(null)}
                        className="text-[11px] font-semibold text-brand hover:underline"
                      >
                        Reset to detected ({release.detectedOs})
                      </button>
                    )}
                  </div>

                  <h1 className="font-display text-2xl font-bold tracking-tight text-white md:text-3xl">
                    {recommendation.headline}
                  </h1>
                  <p className="text-sm leading-relaxed text-muted">{recommendation.description}</p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handlePrimaryBannerAction}
                      className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-onBrand transition-colors hover:bg-brand-400 active:scale-[0.98]"
                    >
                      <Download className="h-4 w-4" />
                      {recommendation.primaryLabel}
                    </button>
                    <button
                      type="button"
                      onClick={handleSecondaryBannerAction}
                      className="inline-flex items-center gap-2 rounded-xl border border-line bg-bg-card/85 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
                    >
                      <BookOpen className="h-4 w-4 text-brand" />
                      {recommendation.secondaryLabel}
                    </button>
                  </div>
                </div>

                {/* OS Selector Preview Switcher */}
                <div className="rounded-2xl border border-line/80 bg-bg-card/75 p-3.5 lg:min-w-[280px]">
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <span>Platform Auto-Detect</span>
                    <span className="text-white">Active: {activeOs}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {OS_PREVIEW_OPTIONS.map((opt) => {
                      const selected = activeOs === opt.id;
                      const isDetected = release.detectedOs === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setOsOverride(opt.id === release.detectedOs ? null : opt.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-brand bg-brand text-onBrand shadow-sm'
                              : 'border-line bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isDetected && (
                            <span
                              className={`text-[10px] ${selected ? 'text-onBrand' : 'text-bull'}`}
                            >
                              •
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    Auto-detected from browser <code className="text-white">userAgent</code>. Switch
                    above to preview platform recommendations.
                  </p>
                </div>
              </div>
            </section>

            {/* Main Distribution Grid: (b) Direct APK + (c) Official Store Badges & (d) QR Handoff */}
            <div className="grid gap-5 lg:grid-cols-12">
              {/* (b) Direct Signed Android APK Card */}
              <section
                id="android-apk-card"
                className={`okx-panel flex flex-col justify-between rounded-3xl p-5 lg:col-span-7 ${
                  activeOs === 'android' ? 'ring-1 ring-bull/45' : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-bull/30 bg-bull/10 text-bull">
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-lg font-bold text-white">
                            Android Direct Signed APK
                          </h2>
                          {activeOs === 'android' && (
                            <span className="rounded-full border border-bull/30 bg-bull/10 px-2 py-0.5 text-[10px] font-semibold text-bull">
                              Primary Action
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          Direct release package (<code className="text-white">{release.apkFilename}</code>)
                          with live <code className="text-white">HEAD</code> availability verification
                        </p>
                      </div>
                    </div>

                    <ApkStatusPill status={release.apkStatus} />
                  </div>

                  {/* Metadata Specs Grid from /downloads/release.json */}
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl border border-line/80 bg-bg-input/70 p-3">
                      <div className="text-[11px] text-muted">Version &amp; Package ID</div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs font-semibold text-white">
                        <span className="tabular">
                          {release.displayVersion} · Build {release.versionCode}
                        </span>
                        <code className="rounded bg-bg-elevate px-1.5 py-0.5 text-[10px] text-brand">
                          {release.releaseMeta?.appId || 'in.coinance.exchange'}
                        </code>
                      </div>
                    </div>

                    <div className="rounded-xl border border-line/80 bg-bg-input/70 p-3">
                      <div className="text-[11px] text-muted">Android Compatibility</div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs font-semibold text-white">
                        <span>{release.minAndroid}</span>
                        <span className="text-[11px] text-muted">Target: {release.targetAndroid}</span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-line/80 bg-bg-input/70 p-3 sm:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] text-muted">
                          <KeyRound className="h-3.5 w-3.5 text-brand" /> Signing &amp; SHA-256
                          Verification
                        </span>
                        <span className="text-[11px] font-semibold text-white">
                          {release.signingAlgorithm}
                        </span>
                      </div>
                      {release.sha256 ? (
                        <div className="mt-2 flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-bg-card px-2.5 py-1.5 font-mono text-[11px] text-bull">
                            {release.sha256}
                          </code>
                          <CopyActionButton
                            value={release.sha256}
                            label="Copy SHA-256"
                            copiedLabel="Copied"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-bg-elevate px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-brand/50 hover:text-brand"
                          />
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                          {release.signingNote} Verify locally via{' '}
                          <code className="text-white">shasum -a 256 {release.apkFilename}</code>.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Primary APK CTA + Endpoint Details */}
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={release.apkUrl}
                      download={release.apkFilename}
                      onClick={handleApkDownloadClick}
                      aria-disabled={release.apkStatus === 'pending'}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-semibold transition-all sm:flex-initial ${
                        release.apkStatus === 'pending'
                          ? 'border border-line bg-bg-elevate text-white hover:border-brand/50 dark:border-[#22252C] dark:bg-[#1E2026]'
                          : 'bg-brand text-onBrand hover:bg-brand-400 active:scale-[0.98]'
                      }`}
                    >
                      <Download className="h-4 w-4" />
                      Download Signed APK ({release.displayVersion})
                      {release.apkSizeLabel ? ` · ${release.apkSizeLabel}` : ''}
                    </a>

                    <div className="min-w-0 text-xs text-muted">
                      Source:{' '}
                      <code className="break-all text-white">{release.apkUrl}</code>
                    </div>
                  </div>

                  {/* Pending binary notice */}
                  {release.apkStatus === 'pending' && (
                    <div
                      className={`rounded-2xl border p-3.5 text-xs transition-colors ${
                        showPendingHint
                          ? 'border-brand/40 bg-brand/10 text-white dark:border-lime/40 dark:bg-lime/10'
                          : 'border-line bg-bg-input text-muted dark:border-[#22252C] dark:bg-[#1E2026]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                        <div className="space-y-1">
                          <div className="font-semibold text-white">
                            Signed APK binary not uploaded to {release.apkUrl} yet
                          </div>
                          <p>
                            The live <code className="text-white">HEAD</code> check did not detect a
                            hosted <code className="text-white">.apk</code> payload (and{' '}
                            <code className="text-white">VITE_APK_DOWNLOAD_URL</code> is unset).
                            Generate a signed release build with{' '}
                            <code className="text-white">./gradlew assembleRelease</code> and copy
                            it to <code className="text-white">public/downloads/coinance-latest.apk</code>.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Release Notes */}
                  <div className="rounded-2xl border border-line/80 bg-bg-input/60 p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <Sparkles className="h-3.5 w-3.5 text-brand" /> Release Highlights ·{' '}
                      {release.displayVersion}
                    </div>
                    <ul className="space-y-1.5 text-xs">
                      {release.releaseNotes.map((note) => (
                        <li key={note} className="flex items-start gap-2 text-white/90">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bull" />
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* 3-Step Sideload Guide */}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                  {ANDROID_STEPS.map((item) => (
                    <div
                      key={item.step}
                      className="rounded-xl border border-line/80 bg-bg-elevate/55 p-3"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <span className="tabular rounded-md border border-line bg-bg-input px-1.5 py-0.5 text-[10px] font-bold text-brand dark:border-[#22252C] dark:bg-[#1E2026] dark:text-lime">
                          {item.step}
                        </span>
                        {item.title}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Right Column: (c) Store Badges + (d) Scannable QR Code */}
              <div className="flex flex-col gap-5 lg:col-span-5">
                {/* (c) Crisp Branded Google Play & Apple App Store Badges */}
                <section className="okx-panel rounded-3xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-white">
                        Official App Stores
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        Automatic updates via Google Play &amp; Apple App Store
                      </p>
                    </div>
                    <span className="rounded-full border border-line bg-bg-input px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      {release.minIos}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {/* Google Play Store Badge */}
                    {release.playStoreUrl ? (
                      <a
                        href={release.playStoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-bg-input px-4 py-3 transition-all hover:border-bull/50 hover:bg-bg-elevate"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-card">
                            <PlayStoreIcon size={22} />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              GET IT ON
                            </div>
                            <div className="font-display text-base font-bold text-white">
                              Google Play
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-bull/30 bg-bull/10 px-2.5 py-0.5 text-[11px] font-semibold text-bull">
                            Live
                          </span>
                          <ExternalLink className="h-4 w-4 text-muted transition-colors group-hover:text-white" />
                        </div>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStoreDialog('play')}
                        className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-bg-input px-4 py-3 text-left transition-all hover:border-brand/50 hover:bg-bg-elevate"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-card">
                            <PlayStoreIcon size={22} />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              GET IT ON
                            </div>
                            <div className="font-display text-base font-bold text-white">
                              Google Play
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-line bg-bg-input px-2.5 py-0.5 text-[11px] font-semibold text-muted dark:border-lime/30 dark:bg-lime/10 dark:text-lime">
                            Pre-Register
                          </span>
                          <Info className="h-4 w-4 text-muted transition-colors group-hover:text-white" />
                        </div>
                      </button>
                    )}

                    {/* Apple App Store Badge */}
                    {release.appStoreUrl ? (
                      <a
                        href={release.appStoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`group flex items-center justify-between gap-3 rounded-2xl border border-line bg-bg-input px-4 py-3 transition-all hover:border-bull/50 hover:bg-bg-elevate ${
                          activeOs === 'ios' ? 'ring-1 ring-bull/40' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-card text-white">
                            <AppleIcon size={22} />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              Download on the
                            </div>
                            <div className="font-display text-base font-bold text-white">
                              App Store
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-bull/30 bg-bull/10 px-2.5 py-0.5 text-[11px] font-semibold text-bull">
                            Live
                          </span>
                          <ExternalLink className="h-4 w-4 text-muted transition-colors group-hover:text-white" />
                        </div>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStoreDialog('apple')}
                        className={`group flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-bg-input px-4 py-3 text-left transition-all hover:border-brand/50 hover:bg-bg-elevate ${
                          activeOs === 'ios' ? 'ring-1 ring-brand/40' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-card text-white">
                            <AppleIcon size={22} />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              Download on the
                            </div>
                            <div className="font-display text-base font-bold text-white">
                              App Store
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-cyan/30 bg-cyan/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan">
                            TestFlight
                          </span>
                          <Info className="h-4 w-4 text-muted transition-colors group-hover:text-white" />
                        </div>
                      </button>
                    )}
                  </div>

                  <p className="mt-3 text-[11px] leading-relaxed text-muted">
                    Store badges link directly when <code className="text-white">VITE_PLAY_STORE_URL</code>{' '}
                    and <code className="text-white">VITE_APP_STORE_URL</code> are configured; click
                    any pending badge for Pre-Register &amp; TestFlight status.
                  </p>
                </section>

                {/* (d) Scannable QR Code + Copy Link */}
                <section id="qr-handoff-card" className="okx-panel flex-1 rounded-3xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-brand" />
                      <h2 className="font-display text-base font-bold text-white">
                        Scan on Phone
                      </h2>
                    </div>

                    <div className="flex items-center rounded-lg border border-line bg-bg-input p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setQrMode('page')}
                        className={`rounded-md px-2 py-1 transition-colors ${
                          qrMode === 'page'
                            ? 'bg-brand text-onBrand'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        Download Page
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrMode('apk')}
                        className={`rounded-md px-2 py-1 transition-colors ${
                          qrMode === 'apk'
                            ? 'bg-brand text-onBrand'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        Direct APK
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                    <div className="shrink-0 rounded-2xl border border-line bg-white p-2.5 shadow-sm">
                      <QrMatrixSvg value={qrTargetValue} sizePx={128} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                      <p className="text-xs leading-relaxed text-muted">
                        {qrMode === 'page'
                          ? 'Point your mobile camera at the QR code to open the Coinance Download Center on iOS or Android.'
                          : 'Scan to open the direct Android APK download URL on your phone.'}
                      </p>

                      <div className="truncate rounded-xl border border-line bg-bg-input px-3 py-2 font-mono text-[11px] text-white">
                        {qrTargetValue}
                      </div>

                      <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                        <CopyActionButton
                          value={qrTargetValue}
                          label="Copy Link"
                          copiedLabel="Link Copied"
                        />
                        <a
                          href="/downloads/release.json"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-input px-3 py-2 text-xs font-semibold text-muted transition-colors hover:border-brand/50 hover:text-white"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" /> release.json
                        </a>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>

            {/* (e) Expandable / Structured Capacitor 6 Android & iOS Release Build Notes */}
            <section id="release-build-guide" className="okx-panel rounded-3xl p-5 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/10 text-brand">
                    <Terminal className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Capacitor {release.capacitorVersion} Release Build Notes &amp; Store Checklists
                    </h2>
                    <p className="text-xs text-muted">
                      Keystore signing, Gradle APK/AAB builds, Xcode Archive, TestFlight &amp; in-app
                      version manifest (<code className="text-white">MOBILE_RELEASE.md</code>)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setGuideExpanded((prev) => !prev)}
                  aria-expanded={guideExpanded}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-input px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
                >
                  {guideExpanded ? (
                    <>
                      Collapse Guide <ChevronUp className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Expand Guide <ChevronDown className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>

              {guideExpanded && (
                <div className="mt-5 space-y-5">
                  {/* Tab Selector */}
                  <div className="flex flex-wrap items-center gap-2 border-b border-line/80 pb-3">
                    {(
                      [
                        { id: 'android', label: `Android APK & Play AAB (${androidDoneCount}/${ANDROID_CHECKLIST_ITEMS.length})`, icon: PackageCheck },
                        { id: 'ios', label: `iOS Xcode & TestFlight (${iosDoneCount}/${IOS_CHECKLIST_ITEMS.length})`, icon: Laptop },
                        { id: 'manifest', label: 'In-App Version Check (release.json)', icon: Layers },
                      ] as const
                    ).map((item) => {
                      const TabIcon = item.icon;
                      const active = guideTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setGuideTab(item.id)}
                          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-brand text-onBrand shadow-sm'
                              : 'border border-line bg-bg-input text-muted hover:text-white'
                          }`}
                        >
                          <TabIcon className="h-3.5 w-3.5" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {guideTab === 'android' && (
                    <div className="grid gap-5 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-7">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-white">
                            Android Keystore &amp; Gradle Release Commands
                          </h3>
                          <CopyActionButton
                            value={ANDROID_BUILD_COMMANDS}
                            label="Copy Commands"
                            copiedLabel="Copied"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-input px-2.5 py-1 text-[11px] font-semibold text-white hover:border-brand/50 hover:text-brand"
                          />
                        </div>
                        <pre className="overflow-x-auto rounded-2xl border border-line bg-bg-input p-4 font-mono text-xs leading-relaxed text-white">
                          {ANDROID_BUILD_COMMANDS}
                        </pre>
                        <div className="rounded-xl border border-line/80 bg-bg-elevate/50 p-3 text-xs text-muted">
                          Configure <code className="text-white">signingConfigs.release</code> in{' '}
                          <code className="text-white">android/app/build.gradle</code> reading{' '}
                          <code className="text-white">COINANCE_KEYSTORE_PASS</code> and{' '}
                          <code className="text-white">COINANCE_KEY_PASS</code> from environment
                          variables. Never commit <code className="text-white">*.keystore</code> or{' '}
                          <code className="text-white">*.jks</code> files.
                        </div>
                      </div>

                      <div className="space-y-3 lg:col-span-5">
                        <h3 className="font-display text-sm font-bold text-white">
                          Android &amp; Google Play Checklist
                        </h3>
                        <div className="space-y-2">
                          {ANDROID_CHECKLIST_ITEMS.map((item) => {
                            const checked = Boolean(checkedItems[item.id]);
                            return (
                              <label
                                key={item.id}
                                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                                  checked
                                    ? 'border-bull/40 bg-bull/10 text-white'
                                    : 'border-line bg-bg-input/70 text-muted hover:border-brand/40 hover:text-white'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleChecklistItem(item.id)}
                                  className="mt-0.5 h-4 w-4 rounded border-line accent-[#00C076]"
                                />
                                <span>{item.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {guideTab === 'ios' && (
                    <div className="grid gap-5 lg:grid-cols-12">
                      <div className="space-y-3 lg:col-span-7">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-white">
                            iOS Xcode Archive &amp; App Store Connect Workflow
                          </h3>
                          <CopyActionButton
                            value={IOS_BUILD_COMMANDS}
                            label="Copy Commands"
                            copiedLabel="Copied"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-input px-2.5 py-1 text-[11px] font-semibold text-white hover:border-brand/50 hover:text-brand"
                          />
                        </div>
                        <pre className="overflow-x-auto rounded-2xl border border-line bg-bg-input p-4 font-mono text-xs leading-relaxed text-white">
                          {IOS_BUILD_COMMANDS}
                        </pre>
                        <div className="rounded-xl border border-line/80 bg-bg-elevate/50 p-3 text-xs text-muted">
                          Requires macOS with Xcode 15+, CocoaPods, and an active Apple Developer
                          Program membership. Deployment target:{' '}
                          <code className="text-white">{release.minIos}</code> · Bundle ID:{' '}
                          <code className="text-white">
                            {release.releaseMeta?.iosAppId || 'in.coinance.exchange'}
                          </code>
                          .
                        </div>
                      </div>

                      <div className="space-y-3 lg:col-span-5">
                        <h3 className="font-display text-sm font-bold text-white">
                          TestFlight &amp; App Store Review Checklist
                        </h3>
                        <div className="space-y-2">
                          {IOS_CHECKLIST_ITEMS.map((item) => {
                            const checked = Boolean(checkedItems[item.id]);
                            return (
                              <label
                                key={item.id}
                                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                                  checked
                                    ? 'border-bull/40 bg-bull/10 text-white'
                                    : 'border-line bg-bg-input/70 text-muted hover:border-brand/40 hover:text-white'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleChecklistItem(item.id)}
                                  className="mt-0.5 h-4 w-4 rounded border-line accent-[#00C076]"
                                />
                                <span>{item.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {guideTab === 'manifest' && (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-2xl border border-line bg-bg-input/70 p-4">
                        <h3 className="font-display text-sm font-bold text-white">
                          Live `/downloads/release.json` Snapshot
                        </h3>
                        <p className="mt-1 text-xs text-muted">
                          Fetched with <code className="text-white">cache: &apos;no-store&apos;</code>{' '}
                          by DownloadPage, DownloadAppModal, and native Capacitor update checks.
                        </p>
                        <pre className="mt-3 overflow-x-auto rounded-xl border border-line bg-bg-card p-3 font-mono text-[11px] leading-relaxed text-white">
                          {JSON.stringify(
                            release.releaseMeta ?? {
                              appName: 'Coinance',
                              appId: 'in.coinance.exchange',
                              version: release.displayVersion,
                              versionCode: release.versionCode,
                              downloadPath: release.apkUrl,
                              minAndroid: release.minAndroid,
                              targetAndroid: release.targetAndroid,
                              minIos: release.minIos,
                              testFlightStatus: release.testFlightStatus,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </div>

                      <div className="space-y-3 rounded-2xl border border-line bg-bg-input/70 p-4 text-xs">
                        <h3 className="font-display text-sm font-bold text-white">
                          Environment Overrides &amp; Fallback Rules
                        </h3>
                        <ul className="space-y-2 text-muted">
                          <li className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bull" />
                            <span>
                              <code className="text-white">VITE_APK_DOWNLOAD_URL</code> overrides{' '}
                              <code className="text-white">/downloads/coinance-latest.apk</code> for
                              GitHub Releases, S3, or Cloudflare R2 mirrors.
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bull" />
                            <span>
                              The <code className="text-white">HEAD</code> availability check rejects
                              HTML SPA fallback responses (<code className="text-white">text/html</code>)
                              so users never download an HTML shell as an APK.
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bull" />
                            <span>
                              Set <code className="text-white">VITE_PLAY_STORE_URL</code> and{' '}
                              <code className="text-white">VITE_APP_STORE_URL</code> once App
                              Store Connect &amp; Play Console listings go live.
                            </span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Pre-Register / TestFlight Status Modal */}
            <AnimatePresence>
              {storeDialog && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="store-status-dialog-title"
                  className="fixed inset-0 z-[75] flex items-center justify-center p-4"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setStoreDialog(null)}
                    className="absolute inset-0 bg-black/80"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 16, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, scale: 0.98 }}
                    className="relative w-full max-w-md rounded-2xl border border-line bg-bg-card p-5 shadow-2xl dark:border-[#22252C] dark:bg-[#121316]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-bg-input text-white">
                          {storeDialog === 'apple' ? (
                            <AppleIcon size={20} />
                          ) : (
                            <PlayStoreIcon size={20} />
                          )}
                        </div>
                        <div>
                          <h3
                            id="store-status-dialog-title"
                            className="font-display text-base font-bold text-white"
                          >
                            {storeDialog === 'apple'
                              ? 'Apple App Store & TestFlight'
                              : 'Google Play Store Pre-Register'}
                          </h3>
                          <p className="text-xs text-muted">
                            {release.releaseMeta?.appId || 'in.coinance.exchange'} ·{' '}
                            {release.displayVersion}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStoreDialog(null)}
                        aria-label="Close store status modal"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-bg-hover hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-4 space-y-3 text-xs">
                      <div className="rounded-xl border border-line bg-bg-input p-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Current Release Status
                        </div>
                        <div className="mt-1 font-semibold text-white">
                          {storeDialog === 'apple'
                            ? release.testFlightStatus
                            : release.playStoreStatus}
                        </div>
                        <div className="mt-1 text-muted">
                          {storeDialog === 'apple'
                            ? `Minimum iOS: ${release.minIos} · Build ${release.releaseMeta?.iosBuildNumber ?? 1}`
                            : `Minimum Android: ${release.minAndroid} · Target ${release.targetAndroid}`}
                        </div>
                      </div>

                      {storeDialog === 'apple' ? (
                        <div className="rounded-xl border border-line/80 bg-bg-elevate/60 p-3 text-muted">
                          <div className="font-semibold text-white">
                            Use Coinance on iPhone Today (Full-Screen PWA)
                          </div>
                          <p className="mt-1 leading-relaxed">
                            Open <span className="font-semibold text-white">coinance.in</span> in
                            iOS Safari, tap <span className="font-semibold text-white">Share</span>,
                            then choose{' '}
                            <span className="font-semibold text-white">Add to Home Screen</span> for
                            safe-area full-screen Spot &amp; Futures trading while TestFlight
                            approval completes.
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-line/80 bg-bg-elevate/60 p-3 text-muted">
                          <div className="font-semibold text-white">
                            Install Immediately via Direct Signed APK
                          </div>
                          <p className="mt-1 leading-relaxed">
                            While Google Play completes review, download the signed{' '}
                            <code className="text-white">{release.apkFilename}</code> directly or
                            use Chrome Menu → <span className="font-semibold text-white">Install App</span>.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const targetTab: GuideTab = storeDialog === 'apple' ? 'ios' : 'android';
                          setStoreDialog(null);
                          scrollToSection('release-build-guide', targetTab);
                        }}
                        className="rounded-xl border border-line bg-bg-input px-3.5 py-2 text-xs font-semibold text-white hover:border-brand/50 hover:text-brand"
                      >
                        View Release Checklist
                      </button>
                      {storeDialog === 'play' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setStoreDialog(null);
                            scrollToSection('android-apk-card');
                          }}
                          className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-onBrand hover:brightness-110"
                        >
                          Go to Signed APK
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setStoreDialog(null)}
                          className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-onBrand hover:brightness-110"
                        >
                          Done
                        </button>
                      )}
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </div>
        );
      }}
    </DownloadReleaseBoundary>
  );
}

export default DownloadPage;
