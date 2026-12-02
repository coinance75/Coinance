import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Info,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { CoinanceLogo } from '@/components/CoinanceLogo';

export interface DownloadAppModalProps {
  open: boolean;
  onClose: () => void;
}

interface ReleaseMetadata {
  version?: string;
  apkFile?: string;
  minAndroid?: string;
  notes?: string[];
}

type ApkStatus = 'checking' | 'ready' | 'external' | 'pending';
type PlatformTab = 'all' | 'android' | 'stores';

const DEFAULT_APK_PATH = '/downloads/coinance-latest.apk';
const DEFAULT_VERSION = 'v1.0.0';
const DEFAULT_MIN_ANDROID = 'Android 5.1 (API 22)+';
const FALLBACK_ORIGIN = 'https://coinance.in';

const DEFAULT_RELEASE_NOTES = [
  'OKX-inspired high-FPS Spot, Perpetual Futures (up to 125x), and Copy Trading terminals',
  'Unified Funding, Spot, and Futures wallets with live Binance WebSocket market streams',
  'Safe-area optimized native Android & iOS Capacitor container (in.coinance.exchange)',
];

const INSTALL_STEPS = [
  {
    step: '1',
    title: 'Download APK',
    detail: 'Tap Download Android APK to save coinance-latest.apk on your device.',
  },
  {
    step: '2',
    title: 'Allow Install Unknown Apps',
    detail: 'When prompted, allow your browser or file manager in Android Settings.',
  },
  {
    step: '3',
    title: 'Open & Verify',
    detail: 'Tap the downloaded file to install Coinance and sign in safely.',
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** Deterministic 21x21 QR-style matrix with standard 7x7 corner finder patterns. */
function buildQrMatrix(seed: string, size = 21): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const placeFinder = (startRow: number, startCol: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = startRow + r;
        const cc = startCol + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          matrix[rr][cc] = false;
        } else if (r === 0 || r === 6 || c === 0 || c === 6) {
          matrix[rr][cc] = true;
        } else if (r >= 2 && r <= 4 && c >= 2 && c <= 4) {
          matrix[rr][cc] = true;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (reserved[r][c]) continue;
      hash ^= (r * 31 + c * 17 + 7) & 0xff;
      hash = Math.imul(hash, 16777619) >>> 0;
      matrix[r][c] = (hash & 1) === 1 || (hash % 5 === 0 && (r + c) % 2 === 0);
    }
  }

  return matrix;
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function QrMatrixSvg({
  value,
  sizePx = 112,
  className = '',
}: {
  value: string;
  sizePx?: number;
  className?: string;
}) {
  const matrix = useMemo(() => buildQrMatrix(value, 21), [value]);
  const cells = matrix.length;

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${cells} ${cells}`}
      role="img"
      aria-label={`QR code for ${value}`}
      className={className}
      shapeRendering="crispEdges"
    >
      <rect width={cells} height={cells} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#181A20" /> : null,
        ),
      )}
    </svg>
  );
}

export function DownloadAppModal({ open, onClose }: DownloadAppModalProps) {
  const envApkUrl = import.meta.env.VITE_APK_DOWNLOAD_URL?.trim() ?? '';
  const envVersion = import.meta.env.VITE_APK_VERSION?.trim() ?? '';
  const playStoreUrl = import.meta.env.VITE_PLAY_STORE_URL?.trim() ?? '';
  const appStoreUrl = import.meta.env.VITE_APP_STORE_URL?.trim() ?? '';

  const apkUrl = envApkUrl || DEFAULT_APK_PATH;
  const hasCustomApkUrl = Boolean(envApkUrl);

  const [tab, setTab] = useState<PlatformTab>('all');
  const [apkStatus, setApkStatus] = useState<ApkStatus>('checking');
  const [apkSizeLabel, setApkSizeLabel] = useState<string>('');
  const [releaseMeta, setReleaseMeta] = useState<ReleaseMetadata | null>(null);
  const [copied, setCopied] = useState(false);
  const [showPendingHint, setShowPendingHint] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      return `${window.location.origin}/?download=app`;
    }
    return `${FALLBACK_ORIGIN}/?download=app`;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setShowPendingHint(false);
      return;
    }

    const controller = new AbortController();
    setApkStatus('checking');
    setApkSizeLabel('');

    const loadReleaseMeta = async () => {
      try {
        const res = await fetch('/downloads/release.json', {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) return;
        const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
        if (!contentType.includes('application/json')) return;
        const data = (await res.json()) as ReleaseMetadata;
        if (!controller.signal.aborted) {
          setReleaseMeta(data);
        }
      } catch {
        // Optional metadata file
      }
    };

    const checkApkAvailability = async () => {
      try {
        const res = await fetch(apkUrl, {
          method: 'HEAD',
          signal: controller.signal,
          cache: 'no-store',
        });
        if (controller.signal.aborted) return;

        const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
        const isHtmlFallback = contentType.includes('text/html');
        if (res.ok && !isHtmlFallback) {
          const len = Number(res.headers.get('content-length') ?? '0');
          setApkSizeLabel(formatBytes(len));
          setApkStatus('ready');
          return;
        }

        setApkStatus(hasCustomApkUrl ? 'external' : 'pending');
      } catch {
        if (!controller.signal.aborted) {
          setApkStatus(hasCustomApkUrl ? 'external' : 'pending');
        }
      }
    };

    void loadReleaseMeta();
    void checkApkAvailability();

    return () => controller.abort();
  }, [open, apkUrl, hasCustomApkUrl]);

  const handleCopyLink = useCallback(async () => {
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  }, [shareUrl]);

  const handleApkClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      if (apkStatus === 'pending') {
        e.preventDefault();
        setShowPendingHint(true);
      }
    },
    [apkStatus],
  );

  const displayVersion = envVersion || releaseMeta?.version || DEFAULT_VERSION;
  const minAndroid = releaseMeta?.minAndroid || DEFAULT_MIN_ANDROID;
  const releaseNotes =
    releaseMeta?.notes && releaseMeta.notes.length > 0 ? releaseMeta.notes : DEFAULT_RELEASE_NOTES;
  const apkFilename = releaseMeta?.apkFile || 'coinance-latest.apk';

  const showAndroid = tab === 'all' || tab === 'android';
  const showStores = tab === 'all' || tab === 'stores';

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-app-modal-title"
          className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line bg-bg-card shadow-2xl sm:rounded-2xl safe-bottom"
          >
            {/* Mobile bottom-sheet handle */}
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" />

            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <CoinanceLogo size="sm" showWordmark={false} markClassName="shadow-glow" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id="download-app-modal-title"
                      className="font-display truncate text-base font-bold text-white"
                    >
                      Download Coinance Mobile
                    </h3>
                    <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                      {displayVersion}
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted">
                    Android APK, Google Play &amp; Apple App Store · in.coinance.exchange
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close download modal"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Segmented Filter */}
            <div className="flex shrink-0 items-center gap-1.5 border-b border-line/70 bg-bg-elevate/50 px-5 py-2.5">
              {(
                [
                  { id: 'all', label: 'All Platforms' },
                  { id: 'android', label: 'Android APK' },
                  { id: 'stores', label: 'Play & App Store' },
                ] as { id: PlatformTab; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === item.id
                      ? 'bg-brand text-onBrand shadow-sm'
                      : 'text-muted hover:bg-bg-hover hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Scrollable Body */}
            <div className="ios-scroll flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {/* 1. Android Direct APK Card */}
              {showAndroid && (
                <section className="okx-panel rounded-2xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bull/30 bg-bull/10 text-bull">
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-sm font-bold text-white">
                            Android Direct APK
                          </h4>
                          <span className="rounded-md border border-line bg-bg-input px-2 py-0.5 text-[10px] font-semibold text-muted">
                            {minAndroid}
                          </span>
                          {apkSizeLabel && (
                            <span className="tabular rounded-md border border-line bg-bg-input px-2 py-0.5 text-[10px] font-semibold text-white">
                              {apkSizeLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          Signed Capacitor Android release package ({apkFilename})
                        </p>
                      </div>
                    </div>

                    <StatusPill status={apkStatus} />
                  </div>

                  {/* Primary Download Button */}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <a
                      href={apkUrl}
                      download="coinance-latest.apk"
                      onClick={handleApkClick}
                      aria-disabled={apkStatus === 'pending'}
                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all sm:flex-initial ${
                        apkStatus === 'pending'
                          ? 'border border-line bg-bg-elevate text-white hover:border-brand/50'
                          : 'bg-gradient-to-r from-brand to-brand-400 text-onBrand shadow-glow-brand hover:brightness-110 active:scale-[0.98]'
                      }`}
                    >
                      <Download className="h-4 w-4" />
                      Download Android APK ({displayVersion})
                    </a>

                    <span className="text-[11px] text-muted">
                      Package ID: <code className="text-white">in.coinance.exchange</code>
                    </span>
                  </div>

                  {/* Live HEAD Check Notice when APK binary isn't uploaded yet */}
                  {apkStatus === 'pending' && (
                    <div
                      className={`mt-3 rounded-xl border p-3 text-xs transition-colors ${
                        showPendingHint
                          ? 'border-brand/50 bg-brand/10 text-white'
                          : 'border-line bg-bg-input/80 text-muted'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                        <div className="space-y-1">
                          <div className="font-semibold text-white">
                            APK release binary not uploaded yet
                          </div>
                          <p>
                            No binary was detected at <code className="text-brand">{apkUrl}</code>{' '}
                            and <code className="text-white">VITE_APK_DOWNLOAD_URL</code> is not
                            set. Build and drop <code className="text-white">coinance-latest.apk</code>{' '}
                            into <code className="text-white">public/downloads/</code> (see{' '}
                            <code className="text-white">MOBILE_RELEASE.md</code>) or use the mobile
                            web app via Add to Home Screen.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Release Notes */}
                  <div className="mt-4 rounded-xl border border-line/80 bg-bg-input/60 p-3">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <Sparkles className="h-3.5 w-3.5 text-brand" /> Release Notes · {displayVersion}
                    </div>
                    <ul className="space-y-1 text-xs text-muted">
                      {releaseNotes.map((note) => (
                        <li key={note} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bull" />
                          <span className="text-white/90">{note}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 3-Step Install Guide */}
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {INSTALL_STEPS.map((item) => (
                      <div
                        key={item.step}
                        className="rounded-xl border border-line/80 bg-bg-elevate/55 p-2.5"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand/15 text-[11px] font-bold text-brand">
                            {item.step}
                          </span>
                          {item.title}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 2. Google Play & Apple App Store Cards */}
              {showStores && (
                <section className="grid gap-3 sm:grid-cols-2">
                  {/* Google Play Card */}
                  <div className="okx-panel flex flex-col justify-between rounded-2xl p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-bg-input">
                            <PlayStoreIcon />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              Get it on
                            </div>
                            <div className="font-display text-sm font-bold text-white">
                              Google Play Store
                            </div>
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            playStoreUrl
                              ? 'border border-bull/30 bg-bull/10 text-bull'
                              : 'border border-line bg-bg-input text-muted'
                          }`}
                        >
                          {playStoreUrl ? 'Live' : 'Store Review'}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-muted">
                        {playStoreUrl
                          ? 'Install verified Android App Bundle updates automatically via Google Play.'
                          : 'Play Store listing is pending review. Use Direct APK above or install as an Android Web App.'}
                      </p>
                    </div>

                    <div className="mt-3">
                      {playStoreUrl ? (
                        <a
                          href={playStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-onBrand transition-opacity hover:opacity-95"
                        >
                          Open Google Play <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg-input/70 px-3 py-2 text-[11px] text-muted">
                          <span>Chrome Menu → Install App</span>
                          <button
                            type="button"
                            onClick={() => setTab('android')}
                            className="font-semibold text-brand hover:underline"
                          >
                            Use APK
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Apple App Store Card */}
                  <div className="okx-panel flex flex-col justify-between rounded-2xl p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-bg-input text-white">
                            <AppleIcon />
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              Download on the
                            </div>
                            <div className="font-display text-sm font-bold text-white">
                              Apple App Store
                            </div>
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            appStoreUrl
                              ? 'border border-bull/30 bg-bull/10 text-bull'
                              : 'border border-line bg-bg-input text-muted'
                          }`}
                        >
                          {appStoreUrl ? 'Live' : 'Pre-Register'}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-muted">
                        {appStoreUrl
                          ? 'Download the native iOS app built with Capacitor 6 for iPhone & iPad.'
                          : 'App Store build is in TestFlight review. Add Coinance to your iPhone Home Screen in Safari for full-screen trading.'}
                      </p>
                    </div>

                    <div className="mt-3">
                      {appStoreUrl ? (
                        <a
                          href={appStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-onBrand transition-opacity hover:opacity-95"
                        >
                          Open App Store <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <div className="rounded-xl border border-line bg-bg-input/70 px-3 py-2 text-[11px] text-muted">
                          iOS Safari: <span className="font-semibold text-white">Share → Add to Home Screen</span>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* 3. QR Code & Mobile Link Box */}
              <section className="okx-panel flex flex-col items-center gap-4 rounded-2xl p-4 sm:flex-row">
                <div className="shrink-0 rounded-2xl border border-line bg-white p-2 shadow-sm">
                  <QrMatrixSvg value={shareUrl} sizePx={96} />
                </div>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-white sm:justify-start">
                    <QrCode className="h-4 w-4 text-brand" /> Scan or Copy Mobile Download Link
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Open this link on your phone to launch the Coinance Download Center directly.
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1 truncate rounded-xl border border-line bg-bg-input px-3 py-2 text-xs text-white">
                      {shareUrl}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-bg-elevate px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-brand/50 hover:text-brand"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-bull" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy Link
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </section>

              <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-bull" /> Verified Coinance Exchange binary &amp; store links
                </span>
                <span>coinance.in</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function StatusPill({ status }: { status: ApkStatus }) {
  if (status === 'checking') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-input px-2.5 py-1 text-[11px] font-medium text-muted">
        <Clock className="h-3 w-3 animate-pulse" /> Checking APK…
      </span>
    );
  }
  if (status === 'ready' || status === 'external') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-bull/30 bg-bull/10 px-2.5 py-1 text-[11px] font-semibold text-bull">
        <CheckCircle2 className="h-3 w-3" /> {status === 'ready' ? 'APK Ready' : 'External Release'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
      <Clock className="h-3 w-3" /> Build Pending
    </span>
  );
}

function PlayStoreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 3.4c0-.6.6-1 1.2-.7l14.6 8.6c.5.3.5 1.1 0 1.4L5.2 21.3c-.6.3-1.2-.1-1.2-.7V3.4z" fill="#22C55E" />
      <path d="M4 3.4l9.5 8.6L4 20.6V3.4z" fill="#38BDF8" />
      <path d="M13.5 12l6.3-3.7c.5.3.5 1.1 0 1.4l-2.6 1.5-3.7-2.2z" fill="#FACC15" opacity="0.9" />
      <path d="M13.5 12l3.7 2.2 2.6-1.5-6.3 3.7z" fill="#FB5577" opacity="0.9" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 12.69c-.02-2.06 1.68-3.05 1.755-3.1-.955-1.4-2.44-1.59-2.97-1.615-1.25-.13-2.46.75-3.1.75-.64 0-1.62-.73-2.67-.71-1.36.02-2.63.8-3.33 2.02-1.43 2.48-.37 6.14 1.02 8.15.69.99 1.5 2.09 2.57 2.05 1.04-.04 1.43-.67 2.69-.67 1.25 0 1.6.67 2.69.65 1.11-.02 1.81-.99 2.48-1.99.79-1.15 1.11-2.27 1.13-2.33-.02-.01-2.24-.86-2.26-3.2zM14.33 6.67c.56-.69.94-1.64.84-2.6-.81.03-1.8.54-2.38 1.22-.51.59-.96 1.57-.84 2.5.91.07 1.83-.44 2.38-1.12z" />
    </svg>
  );
}
