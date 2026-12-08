import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Gavel,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  Users,
  X,
  Loader2,
} from 'lucide-react';
import type { TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';
import { CoinIcon } from '@/components/CoinIcon';
import { formatPrice, quotePrefix } from '@/utils/format';
import { useSymbolPrice } from '@/hooks/useMarketStore';
import { marketStore } from '@/realtime/marketStore';

export interface P2pWorkspaceProps {
  embedded?: boolean;
  onClose?: () => void;
  prices?: Record<string, TickerPrice>;
}

type P2pSide = 'buy' | 'sell';
type P2pFiat = 'INR' | 'USD';
type P2pCrypto = 'USDT' | 'BTC' | 'ETH';
type PaymentMethod = 'UPI' | 'IMPS' | 'Bank Transfer';
type P2pMethodFilter = 'All' | PaymentMethod;
type SortMode = 'price' | 'completion' | 'speed';

type EscrowState =
  | 'awaiting_payment'
  | 'escrow_locked_paid'
  | 'released'
  | 'disputed'
  | 'canceled';

interface MerchantOffer {
  id: string;
  merchant: string;
  verified: boolean;
  online: boolean;
  rating: number;
  completionRate: number;
  orders: number;
  avgReleaseMin: number;
  spreadPct: number;
  customUnitPrice?: Partial<Record<P2pFiat, number>>;
  availableUsd: number;
  minFiat: Record<P2pFiat, number>;
  maxFiat: Record<P2pFiat, number>;
  methods: PaymentMethod[];
  handle: string;
  terms: string;
  sideSupport?: 'both' | P2pSide;
  cryptoSupport?: P2pCrypto[];
  fiatSupport?: P2pFiat[];
  isLocalUserAd?: boolean;
}

interface ComputedOffer extends MerchantOffer {
  unitFiatPrice: number;
  availableCrypto: number;
}

interface PaymentProofFile {
  name: string;
  sizeLabel: string;
  mimeType: string;
  previewUrl: string | null;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'merchant' | 'system';
  text: string;
  timeLabel: string;
}

interface ActiveOrder {
  orderId: string;
  offer: ComputedOffer;
  side: P2pSide;
  fiat: P2pFiat;
  crypto: P2pCrypto;
  escrowState: EscrowState;
  fiatAmount: string;
  selectedPayMethod: PaymentMethod;
  proofRef: string;
  proofFile: PaymentProofFile | null;
  secondsLeft: number;
  lockedCryptoSnapshot: number | null;
  lockedFiatSnapshot: number | null;
  disputeTicketId: string | null;
  disputeReason: string | null;
  disputeNote: string | null;
  settlementSummary: string | null;
  createdAtLabel: string;
}

const LOCAL_ADS_STORAGE_KEY = 'coinance_p2p_local_ads_v1';
const ORDER_WINDOW_SECONDS = 900; // 15:00 countdown

const FIAT_RATE: Record<P2pFiat, number> = {
  INR: 84.1,
  USD: 1.0,
};

const CRYPTOS: P2pCrypto[] = ['USDT', 'BTC', 'ETH'];
const FIATS: P2pFiat[] = ['INR', 'USD'];
const METHODS: P2pMethodFilter[] = ['All', 'UPI', 'IMPS', 'Bank Transfer'];
const PAY_METHOD_OPTIONS: PaymentMethod[] = ['UPI', 'IMPS', 'Bank Transfer'];

const AMOUNT_PRESETS: Record<P2pFiat, Array<{ label: string; value: number }>> = {
  INR: [
    { label: '₹1,000', value: 1000 },
    { label: '₹5,000', value: 5000 },
    { label: '₹25,000', value: 25000 },
    { label: '₹1,00,000', value: 100000 },
  ],
  USD: [
    { label: '$50', value: 50 },
    { label: '$250', value: 250 },
    { label: '$1,000', value: 1000 },
    { label: '$5,000', value: 5000 },
  ],
};

const METHOD_ACCENT: Record<PaymentMethod, string> = {
  UPI: 'border-l-brand',
  IMPS: 'border-l-cyan',
  'Bank Transfer': 'border-l-bull',
};

const DISPUTE_REASONS = [
  'Payment sent via UTR, merchant has not released escrow',
  'Counterparty unresponsive in order chat',
  'Incorrect or invalid UPI ID / bank account details',
  'Fiat transfer amount mismatch or partial settlement',
  'Suspected third-party or unauthorized payment attempt',
] as const;

const SEEDED_MERCHANTS: MerchantOffer[] = [
  {
    id: 'm1',
    merchant: 'KoinDesk_Pro',
    verified: true,
    online: true,
    rating: 4.96,
    completionRate: 99.6,
    orders: 2480,
    avgReleaseMin: 3,
    spreadPct: 0.002,
    availableUsd: 42500,
    minFiat: { INR: 1000, USD: 50 },
    maxFiat: { INR: 250000, USD: 5000 },
    methods: ['UPI', 'IMPS'],
    handle: 'koindesk.escrow@icici',
    terms: 'Pay from your KYC-verified bank/UPI account only. Instant release on UTR verification.',
  },
  {
    id: 'm2',
    merchant: 'BharatCryptoHub',
    verified: true,
    online: true,
    rating: 4.92,
    completionRate: 99.1,
    orders: 1640,
    avgReleaseMin: 5,
    spreadPct: 0.004,
    availableUsd: 28000,
    minFiat: { INR: 2000, USD: 100 },
    maxFiat: { INR: 500000, USD: 10000 },
    methods: ['IMPS', 'Bank Transfer'],
    handle: 'AC 9082114402 · IFSC HDFC0001024',
    terms: 'IMPS/NEFT accepted 24/7. Attach receipt screenshot & UTR for priority clearance.',
  },
  {
    id: 'm3',
    merchant: 'AlphaOTC_Desk',
    verified: true,
    online: true,
    rating: 4.89,
    completionRate: 98.8,
    orders: 910,
    avgReleaseMin: 4,
    spreadPct: 0.006,
    availableUsd: 95000,
    minFiat: { INR: 5000, USD: 200 },
    maxFiat: { INR: 1000000, USD: 25000 },
    methods: ['UPI', 'Bank Transfer'],
    handle: 'alphaotc@okaxis',
    terms: 'High-liquidity INR desk. Do not write crypto keywords in UPI remarks.',
  },
  {
    id: 'm4',
    merchant: 'SwiftFiat_Exchange',
    verified: true,
    online: true,
    rating: 4.95,
    completionRate: 99.4,
    orders: 3120,
    avgReleaseMin: 2,
    spreadPct: 0.003,
    availableUsd: 18500,
    minFiat: { INR: 500, USD: 25 },
    maxFiat: { INR: 150000, USD: 3000 },
    methods: ['UPI', 'IMPS', 'Bank Transfer'],
    handle: 'swiftfiat.p2p@ybl',
    terms: 'Fastest 2-minute average release. Third-party transfers are strictly refunded.',
  },
  {
    id: 'm5',
    merchant: 'RupeeBridge_Peer',
    verified: false,
    online: true,
    rating: 4.74,
    completionRate: 96.4,
    orders: 342,
    avgReleaseMin: 7,
    spreadPct: 0.001,
    availableUsd: 8200,
    minFiat: { INR: 1000, USD: 20 },
    maxFiat: { INR: 75000, USD: 1500 },
    methods: ['UPI', 'IMPS'],
    handle: 'rupeebridge@paytm',
    terms: 'Zero-slippage peer ad. Ping in chat before sending large IMPS transfers.',
  },
];

const ESCROW_BADGE_STYLE: Record<
  EscrowState,
  { label: string; badgeClass: string; holdLabel: string }
> = {
  awaiting_payment: {
    label: 'Awaiting Payment',
    badgeClass: 'border-brand/35 bg-brand/10 text-brand',
    holdLabel: 'Escrow Hold Active',
  },
  escrow_locked_paid: {
    label: 'Escrow Locked · Paid',
    badgeClass: 'border-cyan/40 bg-cyan/10 text-cyan',
    holdLabel: 'Escrow Locked & Verified',
  },
  released: {
    label: 'Escrow Released',
    badgeClass: 'border-bull/40 bg-bull/15 text-bull',
    holdLabel: 'Escrow Settled',
  },
  disputed: {
    label: 'Disputed · Frozen',
    badgeClass: 'border-amber-400/45 bg-amber-500/15 text-amber-400',
    holdLabel: 'Escrow Frozen in Arbitration',
  },
  canceled: {
    label: 'Canceled',
    badgeClass: 'border-line bg-bg-input text-muted',
    holdLabel: 'Escrow Hold Returned',
  },
};

function formatTimeNow(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function readStoredLocalAds(): MerchantOffer[] {
  try {
    const raw = localStorage.getItem(LOCAL_ADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MerchantOffer[]) : [];
  } catch {
    return [];
  }
}

function writeStoredLocalAds(ads: MerchantOffer[]): void {
  try {
    localStorage.setItem(LOCAL_ADS_STORAGE_KEY, JSON.stringify(ads));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function buildMerchantReply(
  userText: string,
  order: ActiveOrder,
): string {
  const lower = userText.toLowerCase();
  if (lower.includes('utr') || lower.includes('paid') || lower.includes('sent') || lower.includes('done')) {
    return `Got it! Watching our ${order.selectedPayMethod} feed for your reference. Click "Release Escrow" once verified or let me know if you need any details.`;
  }
  if (lower.includes('upi') || lower.includes('bank') || lower.includes('ifsc') || lower.includes('account') || lower.includes('handle')) {
    return order.side === 'buy'
      ? `Please use ${order.selectedPayMethod} handle "${order.offer.handle}" and avoid crypto words in the transfer note.`
      : `Share your verified ${order.selectedPayMethod} receiving details in the payout field and we will settle immediately.`;
  }
  if (lower.includes('proof') || lower.includes('receipt') || lower.includes('screenshot')) {
    return 'Thank you for sharing the payment proof. Everything looks clear on our desk.';
  }
  return `Acknowledged by ${order.offer.merchant} Desk — your ${order.crypto} escrow (${order.orderId}) is protected for the active window.`;
}

export const P2pWorkspace = memo(function P2pWorkspace({
  embedded = true,
  onClose,
  prices,
}: P2pWorkspaceProps) {
  const { user, profile } = useAuth();
  const { recordDeposit, recordP2pSell, getBalance } = useWallet();

  // Marketplace filter state
  const [side, setSide] = useState<P2pSide>('buy');
  const [fiat, setFiat] = useState<P2pFiat>('INR');
  const [crypto, setCrypto] = useState<P2pCrypto>('USDT');
  const [method, setMethod] = useState<P2pMethodFilter>('All');
  const [amountFilter, setAmountFilter] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('price');

  // Local user-posted ads
  const [localAds, setLocalAds] = useState<MerchantOffer[]>(() => readStoredLocalAds());
  const [showPostAd, setShowPostAd] = useState(false);

  // Post Ad form state
  const [adSide, setAdSide] = useState<P2pSide>('buy');
  const [adCrypto, setAdCrypto] = useState<P2pCrypto>('USDT');
  const [adFiat, setAdFiat] = useState<P2pFiat>('INR');
  const [adMerchantName, setAdMerchantName] = useState(
    () => profile?.displayName?.trim() || 'NovaTrader_Desk',
  );
  const [adUnitPrice, setAdUnitPrice] = useState('84.35');
  const [adAvailCrypto, setAdAvailCrypto] = useState('2500');
  const [adMinFiat, setAdMinFiat] = useState('1000');
  const [adMaxFiat, setAdMaxFiat] = useState('100000');
  const [adMethods, setAdMethods] = useState<PaymentMethod[]>(['UPI', 'IMPS']);
  const [adHandle, setAdHandle] = useState('novatrader@okicici');
  const [adTerms, setAdTerms] = useState(
    'KYC-matched bank/UPI only. Instant release upon UTR check.',
  );
  const [adError, setAdError] = useState<string | null>(null);
  const [adNotice, setAdNotice] = useState<string | null>(null);

  // Active Escrow Order room state
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [settling, setSettling] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Raise Dispute form state
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState<string>(DISPUTE_REASONS[0]);
  const [disputeNote, setDisputeNote] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const replyTimeoutRef = useRef<number | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Clean up object URLs & pending simulated reply timers on unmount
  useEffect(() => {
    return () => {
      if (replyTimeoutRef.current !== null) {
        window.clearTimeout(replyTimeoutRef.current);
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Scroll chat to newest message
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const activeOrderId = activeOrder?.orderId ?? null;
  const activeEscrowState = activeOrder?.escrowState ?? null;
  const activeSecondsLeft = activeOrder?.secondsLeft ?? 0;
  const timeoutNotifiedOrderRef = useRef<string | null>(null);

  // 15:00 live countdown timer for active orders
  useEffect(() => {
    if (
      !activeOrderId ||
      (activeEscrowState !== 'awaiting_payment' && activeEscrowState !== 'escrow_locked_paid')
    ) {
      return;
    }

    const timerId = window.setInterval(() => {
      setActiveOrder((prev) => {
        if (!prev || prev.orderId !== activeOrderId) return prev;
        if (
          prev.escrowState !== 'awaiting_payment' &&
          prev.escrowState !== 'escrow_locked_paid'
        ) {
          return prev;
        }
        if (prev.secondsLeft <= 1) {
          return {
            ...prev,
            secondsLeft: 0,
            escrowState: prev.escrowState === 'awaiting_payment' ? 'canceled' : prev.escrowState,
          };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [activeOrderId, activeEscrowState]);

  // Append expiry chat log once when the 15:00 countdown hits zero
  useEffect(() => {
    if (!activeOrderId || activeSecondsLeft > 0) return;
    if (timeoutNotifiedOrderRef.current === activeOrderId) return;
    if (activeEscrowState === 'canceled') {
      timeoutNotifiedOrderRef.current = activeOrderId;
      setChatMessages((msgs) => [
        ...msgs,
        {
          id: `sys_exp_${Date.now()}`,
          sender: 'system',
          text: '15:00 payment window expired. Escrow hold was safely returned with no funds moved.',
          timeLabel: formatTimeNow(),
        },
      ]);
    } else if (activeEscrowState === 'escrow_locked_paid') {
      timeoutNotifiedOrderRef.current = activeOrderId;
      setChatMessages((msgs) => [
        ...msgs,
        {
          id: `sys_lock_exp_${Date.now()}`,
          sender: 'system',
          text: '15:00 timer elapsed while payment is marked sent. Escrow remains locked — Release Escrow or Raise Dispute.',
          timeLabel: formatTimeNow(),
        },
      ]);
    }
  }, [activeOrderId, activeSecondsLeft, activeEscrowState]);

  const quoteSymbol = crypto !== 'USDT' ? `${crypto}USDT` : '';
  const liveTicker = useSymbolPrice(quoteSymbol);

  const cryptoUsd = useMemo(() => {
    if (crypto === 'USDT') return 1;
    const sym = `${crypto}USDT`;
    return (
      liveTicker?.price ??
      marketStore.getSymbolPrice(sym)?.price ??
      prices?.[sym]?.price ??
      COIN_BY_SYMBOL[sym]?.price ??
      1
    );
  }, [crypto, liveTicker, prices]);

  const fiatSymbol = quotePrefix(fiat);
  const fiatRate = FIAT_RATE[fiat];
  const fundingBalance = getBalance(crypto, 'funding');
  const parsedAmountFilter = useMemo(() => {
    const n = parseFloat(amountFilter);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [amountFilter]);

  const offers = useMemo<ComputedOffer[]>(() => {
    const combined = [...localAds, ...SEEDED_MERCHANTS];
    return combined
      .filter((m) => {
        if (m.sideSupport && m.sideSupport !== 'both' && m.sideSupport !== side) return false;
        if (m.cryptoSupport && !m.cryptoSupport.includes(crypto)) return false;
        if (m.fiatSupport && !m.fiatSupport.includes(fiat)) return false;
        if (verifiedOnly && !m.verified) return false;
        if (method !== 'All' && !m.methods.includes(method)) return false;
        if (
          parsedAmountFilter !== null &&
          (parsedAmountFilter < m.minFiat[fiat] || parsedAmountFilter > m.maxFiat[fiat])
        ) {
          return false;
        }
        return true;
      })
      .map((m) => {
        const customPrice = m.customUnitPrice?.[fiat];
        const dirMult = side === 'buy' ? 1 + m.spreadPct : 1 - m.spreadPct;
        const unitFiatPrice = customPrice ?? cryptoUsd * fiatRate * dirMult;
        const availableCrypto = m.availableUsd / cryptoUsd;
        return { ...m, unitFiatPrice, availableCrypto };
      })
      .sort((a, b) => {
        if (sortMode === 'completion') return b.completionRate - a.completionRate;
        if (sortMode === 'speed') return a.avgReleaseMin - b.avgReleaseMin;
        return side === 'buy'
          ? a.unitFiatPrice - b.unitFiatPrice
          : b.unitFiatPrice - a.unitFiatPrice;
      });
  }, [localAds, side, crypto, fiat, verifiedOnly, method, parsedAmountFilter, cryptoUsd, fiatRate, sortMode]);

  const revokeCurrentPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const scheduleMerchantReply = useCallback((userMsgText: string, orderSnapshot: ActiveOrder) => {
    if (replyTimeoutRef.current !== null) {
      window.clearTimeout(replyTimeoutRef.current);
    }
    const delayMs = 420;
    replyTimeoutRef.current = window.setTimeout(() => {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `m_rep_${Date.now()}`,
          sender: 'merchant',
          text: buildMerchantReply(userMsgText, orderSnapshot),
          timeLabel: formatTimeNow(),
        },
      ]);
      replyTimeoutRef.current = null;
    }, delayMs);
  }, []);

  const openOrderRoom = useCallback(
    (offer: ComputedOffer) => {
      revokeCurrentPreview();
      const defaultAmt =
        parsedAmountFilter !== null &&
        parsedAmountFilter >= offer.minFiat[fiat] &&
        parsedAmountFilter <= offer.maxFiat[fiat]
          ? parsedAmountFilter
          : Math.min(offer.maxFiat[fiat], offer.minFiat[fiat] * 2);

      const orderId = `P2P-${Date.now().toString(36).slice(-5).toUpperCase()}`;
      const selectedMethod =
        method !== 'All' && offer.methods.includes(method) ? method : offer.methods[0];

      const newOrder: ActiveOrder = {
        orderId,
        offer,
        side,
        fiat,
        crypto,
        escrowState: 'awaiting_payment',
        fiatAmount: String(defaultAmt),
        selectedPayMethod: selectedMethod,
        proofRef: '',
        proofFile: null,
        secondsLeft: ORDER_WINDOW_SECONDS,
        lockedCryptoSnapshot: null,
        lockedFiatSnapshot: null,
        disputeTicketId: null,
        disputeReason: null,
        disputeNote: null,
        settlementSummary: null,
        createdAtLabel: formatTimeNow(),
      };

      setActiveOrder(newOrder);
      setOrderError(null);
      setDisputeOpen(false);
      setDisputeReason(DISPUTE_REASONS[0]);
      setDisputeNote('');
      setChatInput('');
      setCopiedHandle(false);

      setChatMessages([
        {
          id: `sys_open_${Date.now()}`,
          sender: 'system',
          text: `Escrow Order ${orderId} opened (${side.toUpperCase()} ${crypto}/${fiat}). 15:00 hold window started.`,
          timeLabel: formatTimeNow(),
        },
        {
          id: `m_greet_${Date.now()}`,
          sender: 'merchant',
          text:
            side === 'buy'
              ? `Hi! I'm online at ${offer.merchant}. Transfer ${quotePrefix(fiat)}${defaultAmt.toLocaleString()} via ${selectedMethod}, upload your receipt or enter UTR, then confirm payment.`
              : `Hi! ${offer.merchant} Desk is ready to buy your ${crypto}. Lock escrow with your receiving ${selectedMethod} details and we'll disburse ${fiat} right away.`,
          timeLabel: formatTimeNow(),
        },
      ]);
    },
    [revokeCurrentPreview, parsedAmountFilter, fiat, method, side, crypto],
  );

  const handleBackToOffers = useCallback(() => {
    revokeCurrentPreview();
    if (replyTimeoutRef.current !== null) {
      window.clearTimeout(replyTimeoutRef.current);
      replyTimeoutRef.current = null;
    }
    setActiveOrder(null);
    setOrderError(null);
    setDisputeOpen(false);
  }, [revokeCurrentPreview]);

  const handleCopyHandle = useCallback((handle: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(handle).catch(() => undefined);
    }
    setCopiedHandle(true);
    window.setTimeout(() => setCopiedHandle(false), 1800);
  }, []);

  const handleProofFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !activeOrder) return;
      setOrderError(null);

      if (file.size > 10 * 1024 * 1024) {
        setOrderError('Payment proof file must be under 10 MB.');
        e.target.value = '';
        return;
      }

      const isImage = file.type.startsWith('image/');
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isImage && !isPdf) {
        setOrderError('Only image screenshots (PNG/JPG/WEBP) or PDF receipts are accepted.');
        e.target.value = '';
        return;
      }

      revokeCurrentPreview();
      const previewUrl = isImage ? URL.createObjectURL(file) : null;
      previewUrlRef.current = previewUrl;

      const proofObj: PaymentProofFile = {
        name: file.name,
        sizeLabel: formatBytes(file.size),
        mimeType: file.type || (isPdf ? 'application/pdf' : 'image/*'),
        previewUrl,
      };

      setActiveOrder((prev) => (prev ? { ...prev, proofFile: proofObj } : null));
      setChatMessages((prev) => [
        ...prev,
        {
          id: `sys_proof_${Date.now()}`,
          sender: 'system',
          text: `Attached payment proof: ${file.name} (${formatBytes(file.size)}).`,
          timeLabel: formatTimeNow(),
        },
      ]);
      scheduleMerchantReply(`Attached payment proof ${file.name}`, activeOrder);
      e.target.value = '';
    },
    [activeOrder, revokeCurrentPreview, scheduleMerchantReply],
  );

  const handleRemoveProofFile = useCallback(() => {
    revokeCurrentPreview();
    setActiveOrder((prev) => (prev ? { ...prev, proofFile: null } : null));
  }, [revokeCurrentPreview]);

  const handleSendChat = useCallback(
    (e?: FormEvent) => {
      if (e) e.preventDefault();
      if (!activeOrder) return;
      const trimmed = chatInput.trim();
      if (!trimmed) return;
      setChatInput('');
      setChatMessages((prev) => [
        ...prev,
        {
          id: `u_msg_${Date.now()}`,
          sender: 'user',
          text: trimmed,
          timeLabel: formatTimeNow(),
        },
      ]);
      scheduleMerchantReply(trimmed, activeOrder);
    },
    [activeOrder, chatInput, scheduleMerchantReply],
  );

  const handleQuickChat = useCallback(
    (msgText: string) => {
      if (!activeOrder) return;
      setChatMessages((prev) => [
        ...prev,
        {
          id: `u_quick_${Date.now()}`,
          sender: 'user',
          text: msgText,
          timeLabel: formatTimeNow(),
        },
      ]);
      scheduleMerchantReply(msgText, activeOrder);
    },
    [activeOrder, scheduleMerchantReply],
  );

  // Transition: awaiting_payment -> escrow_locked_paid
  const handleConfirmPaid = useCallback(() => {
    if (!activeOrder) return;
    setOrderError(null);
    if (profile?.frozen) {
      setOrderError('Account is frozen. Contact support.');
      return;
    }

    const fiatNum = parseFloat(activeOrder.fiatAmount) || 0;
    const minF = activeOrder.offer.minFiat[activeOrder.fiat];
    const maxF = activeOrder.offer.maxFiat[activeOrder.fiat];
    if (fiatNum < minF || fiatNum > maxF) {
      const sym = quotePrefix(activeOrder.fiat);
      setOrderError(
        `Amount must be between ${sym}${minF.toLocaleString()} and ${sym}${maxF.toLocaleString()}.`,
      );
      return;
    }

    const rawCrypto = activeOrder.offer.unitFiatPrice > 0 ? fiatNum / activeOrder.offer.unitFiatPrice : 0;
    const roundedCrypto = Number(rawCrypto.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6));
    if (roundedCrypto <= 0) {
      setOrderError('Enter a valid order amount.');
      return;
    }

    const sellBal = getBalance(activeOrder.crypto, 'funding');
    if (activeOrder.side === 'sell' && roundedCrypto > sellBal) {
      setOrderError(
        `Insufficient ${activeOrder.crypto} in Funding Wallet (${sellBal.toFixed(4)} available).`,
      );
      return;
    }

    if (!activeOrder.proofRef.trim()) {
      setOrderError(
        activeOrder.side === 'buy'
          ? 'Enter your UTR / IMPS / Bank Reference number before marking paid.'
          : 'Enter your receiving UPI ID or Bank Account/IFSC for INR payout.',
      );
      return;
    }

    const nextOrder: ActiveOrder = {
      ...activeOrder,
      escrowState: 'escrow_locked_paid',
      lockedCryptoSnapshot: roundedCrypto,
      lockedFiatSnapshot: fiatNum,
    };
    setActiveOrder(nextOrder);

    const proofNote = activeOrder.proofFile ? ` + proof (${activeOrder.proofFile.name})` : '';
    setChatMessages((prev) => [
      ...prev,
      {
        id: `sys_paid_${Date.now()}`,
        sender: 'system',
        text:
          activeOrder.side === 'buy'
            ? `Buyer marked Paid (${quotePrefix(activeOrder.fiat)}${fiatNum.toLocaleString()} · Ref: ${activeOrder.proofRef.trim()}${proofNote}). ${roundedCrypto} ${activeOrder.crypto} remains locked in escrow.`
            : `Seller locked ${roundedCrypto} ${activeOrder.crypto} in escrow awaiting ${activeOrder.selectedPayMethod} payout to ${activeOrder.proofRef.trim()}.`,
        timeLabel: formatTimeNow(),
      },
    ]);

    scheduleMerchantReply(`UTR ${activeOrder.proofRef.trim()} paid`, nextOrder);
  }, [activeOrder, profile?.frozen, getBalance, scheduleMerchantReply]);

  // Transition: escrow_locked_paid -> released
  const handleReleaseEscrow = useCallback(async () => {
    if (!activeOrder || activeOrder.escrowState !== 'escrow_locked_paid') return;
    setOrderError(null);

    if (profile?.frozen) {
      setOrderError('Account is frozen. Contact support.');
      return;
    }

    const fiatNum = activeOrder.lockedFiatSnapshot ?? (parseFloat(activeOrder.fiatAmount) || 0);
    const fallbackCrypto = Number(
      (activeOrder.offer.unitFiatPrice > 0 ? fiatNum / activeOrder.offer.unitFiatPrice : 0).toFixed(
        activeOrder.crypto === 'USDT' ? 2 : 6,
      ),
    );
    const roundedCrypto = activeOrder.lockedCryptoSnapshot ?? fallbackCrypto;

    if (roundedCrypto <= 0) {
      setOrderError('Invalid escrow quantity.');
      return;
    }

    const sellBal = getBalance(activeOrder.crypto, 'funding');
    if (activeOrder.side === 'sell' && roundedCrypto > sellBal) {
      setOrderError(
        `Insufficient ${activeOrder.crypto} in Funding Wallet (${sellBal.toFixed(4)} available).`,
      );
      return;
    }

    setSettling(true);
    const refSummary = `${activeOrder.offer.merchant} · ${activeOrder.fiat} ${fiatNum.toLocaleString()} · ${activeOrder.proofRef.trim()}${
      activeOrder.proofFile ? ` · ${activeOrder.proofFile.name}` : ''
    }`;

    const res =
      activeOrder.side === 'buy'
        ? await recordDeposit(
            activeOrder.crypto,
            `P2P:${activeOrder.selectedPayMethod}`,
            roundedCrypto,
            refSummary,
          )
        : await recordP2pSell(
            activeOrder.crypto,
            `P2P:${activeOrder.selectedPayMethod}`,
            roundedCrypto,
            refSummary,
          );
    setSettling(false);

    if (!res.ok) {
      setOrderError(res.error ?? 'P2P escrow release failed.');
      return;
    }

    const summary =
      activeOrder.side === 'buy'
        ? `Escrow released! +${roundedCrypto} ${activeOrder.crypto} credited to your Funding Wallet.`
        : `Escrow released! Sold ${roundedCrypto} ${activeOrder.crypto} to ${activeOrder.offer.merchant} (${quotePrefix(activeOrder.fiat)}${fiatNum.toLocaleString()} settled).`;

    setActiveOrder((prev) =>
      prev
        ? {
            ...prev,
            escrowState: 'released',
            settlementSummary: summary,
          }
        : null,
    );
    setChatMessages((prev) => [
      ...prev,
      {
        id: `sys_rel_${Date.now()}`,
        sender: 'system',
        text: summary,
        timeLabel: formatTimeNow(),
      },
    ]);
  }, [activeOrder, profile?.frozen, getBalance, recordDeposit, recordP2pSell]);

  // Transition: awaiting_payment -> canceled
  const handleCancelOrder = useCallback(() => {
    if (!activeOrder || activeOrder.escrowState !== 'awaiting_payment') return;
    setOrderError(null);
    setDisputeOpen(false);
    setActiveOrder((prev) => (prev ? { ...prev, escrowState: 'canceled' } : null));
    setChatMessages((prev) => [
      ...prev,
      {
        id: `sys_can_${Date.now()}`,
        sender: 'system',
        text: 'Order canceled by user. Escrow hold has been cleanly released.',
        timeLabel: formatTimeNow(),
      },
    ]);
  }, [activeOrder]);

  // Transition: -> disputed (freezes escrow + creates Arbitration Ticket ID)
  const handleSubmitDispute = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!activeOrder) return;
      if (
        activeOrder.escrowState === 'released' ||
        activeOrder.escrowState === 'canceled' ||
        activeOrder.escrowState === 'disputed'
      ) {
        return;
      }

      const trimmedNote = disputeNote.trim();
      if (trimmedNote.length < 8) {
        setOrderError('Provide a brief evidence note (at least 8 characters) for arbitration.');
        return;
      }

      setOrderError(null);
      const ticketId = `ARB-${Date.now().toString(36).slice(-4).toUpperCase()}-${Math.floor(
        1000 + Math.random() * 9000,
      )}`;

      setActiveOrder((prev) =>
        prev
          ? {
              ...prev,
              escrowState: 'disputed',
              disputeTicketId: ticketId,
              disputeReason,
              disputeNote: trimmedNote,
            }
          : null,
      );
      setDisputeOpen(false);

      setChatMessages((prev) => [
        ...prev,
        {
          id: `sys_disp_${Date.now()}`,
          sender: 'system',
          text: `Arbitration Ticket ${ticketId} opened (${disputeReason}). Escrow is now FROZEN pending Coinance Compliance review.`,
          timeLabel: formatTimeNow(),
        },
        {
          id: `m_disp_${Date.now()}`,
          sender: 'merchant',
          text: `Dispute ${ticketId} acknowledged. Our desk has uploaded bank logs to Coinance Arbitration.`,
          timeLabel: formatTimeNow(),
        },
      ]);
    },
    [activeOrder, disputeNote, disputeReason],
  );

  // Post New P2P Ad submission
  const handleToggleAdMethod = useCallback((m: PaymentMethod) => {
    setAdMethods((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m],
    );
  }, []);

  const handlePublishAd = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      setAdError(null);
      setAdNotice(null);

      const merchantTitle = adMerchantName.trim();
      const unitP = parseFloat(adUnitPrice);
      const availC = parseFloat(adAvailCrypto);
      const minF = parseFloat(adMinFiat);
      const maxF = parseFloat(adMaxFiat);
      const handle = adHandle.trim();

      if (!merchantTitle) {
        setAdError('Enter a merchant display name for your P2P ad.');
        return;
      }
      if (!Number.isFinite(unitP) || unitP <= 0) {
        setAdError('Enter a valid positive unit price.');
        return;
      }
      if (!Number.isFinite(availC) || availC <= 0) {
        setAdError('Enter a valid available crypto liquidity amount.');
        return;
      }
      if (!Number.isFinite(minF) || !Number.isFinite(maxF) || minF <= 0 || minF >= maxF) {
        setAdError('Min fiat limit must be greater than 0 and less than Max fiat limit.');
        return;
      }
      if (!handle) {
        setAdError('Enter your UPI ID or Bank Account/IFSC payment handle.');
        return;
      }

      const refCryptoUsd =
        adCrypto === 'USDT'
          ? 1
          : marketStore.getSymbolPrice(`${adCrypto}USDT`)?.price ??
            COIN_BY_SYMBOL[`${adCrypto}USDT`]?.price ??
            1;
      const availableUsd = availC * refCryptoUsd;
      const otherFiat: P2pFiat = adFiat === 'INR' ? 'USD' : 'INR';
      const convFactor = adFiat === 'INR' ? 1 / FIAT_RATE.INR : FIAT_RATE.INR;

      const newAd: MerchantOffer = {
        id: `local_ad_${Date.now().toString(36)}`,
        merchant: merchantTitle,
        verified: profile?.kycStatus === 'verified',
        online: true,
        rating: 5.0,
        completionRate: 100,
        orders: 1,
        avgReleaseMin: 3,
        spreadPct: 0,
        customUnitPrice: {
          [adFiat]: unitP,
          [otherFiat]: Number((unitP * convFactor).toFixed(2)),
        },
        availableUsd,
        minFiat: {
          [adFiat]: minF,
          [otherFiat]: Math.max(10, Math.round(minF * convFactor)),
        } as Record<P2pFiat, number>,
        maxFiat: {
          [adFiat]: maxF,
          [otherFiat]: Math.max(50, Math.round(maxF * convFactor)),
        } as Record<P2pFiat, number>,
        methods: [...adMethods],
        handle,
        terms: adTerms.trim() || 'Instant escrow release upon UTR confirmation.',
        sideSupport: adSide,
        cryptoSupport: [adCrypto],
        fiatSupport: [adFiat],
        isLocalUserAd: true,
      };

      const nextAds = [newAd, ...localAds];
      setLocalAds(nextAds);
      writeStoredLocalAds(nextAds);

      // Sync marketplace filters to show the newly created ad immediately
      setSide(adSide);
      setCrypto(adCrypto);
      setFiat(adFiat);
      setMethod('All');
      setAmountFilter('');
      if (!newAd.verified) setVerifiedOnly(false);

      setShowPostAd(false);
      setAdNotice(`Published ${adSide.toUpperCase()} ${adCrypto}/${adFiat} ad "${merchantTitle}".`);
    },
    [
      adMerchantName,
      adUnitPrice,
      adAvailCrypto,
      adMinFiat,
      adMaxFiat,
      adHandle,
      adCrypto,
      adFiat,
      adMethods,
      adTerms,
      adSide,
      profile?.kycStatus,
      localAds,
    ],
  );

  const handleDeleteLocalAd = useCallback(
    (adId: string) => {
      const nextAds = localAds.filter((a) => a.id !== adId);
      setLocalAds(nextAds);
      writeStoredLocalAds(nextAds);
    },
    [localAds],
  );

  const handleClearFilters = useCallback(() => {
    setMethod('All');
    setAmountFilter('');
    setVerifiedOnly(false);
  }, []);

  // Derived active order values
  const activeFiatNum = activeOrder ? parseFloat(activeOrder.fiatAmount) || 0 : 0;
  const activeRawCrypto =
    activeOrder && activeOrder.offer.unitFiatPrice > 0
      ? activeFiatNum / activeOrder.offer.unitFiatPrice
      : 0;
  const activeCryptoQty = activeOrder
    ? activeOrder.lockedCryptoSnapshot ??
      Number(activeRawCrypto.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6))
    : 0;
  const activeFiatLocked = activeOrder
    ? activeOrder.lockedFiatSnapshot ?? activeFiatNum
    : 0;

  return (
    <div className="space-y-3">
      {/* Demo Mode Banner when signed out */}
      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2 text-[11px] font-medium text-brand">
          <span>
            Demo Mode active — Funding Wallet updates locally on escrow release. Sign in to persist trades to Supabase.
          </span>
          <span className="rounded border border-brand/35 bg-bg-card/80 px-2 py-0.5 text-[10px] font-bold">
            KYC Tier {profile?.kycTier ?? 0}
          </span>
        </div>
      )}

      {activeOrder ? (
        /* ═══════════════════════════════════════════════════════════════════
           ACTIVE ESCROW ORDER ROOM + IN-ORDER LIVE CHAT
        ═══════════════════════════════════════════════════════════════════ */
        <div className="modal-panel-in space-y-3.5">
          {/* Top Order Room Header & Live Escrow Hold Badge */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-bg-elevate px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleBackToOffers}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-input text-muted transition-colors hover:border-brand/50 hover:text-white"
                aria-label="Back to P2P offers"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-white">
                    {activeOrder.side === 'buy' ? 'Buy' : 'Sell'} {activeOrder.crypto} ·{' '}
                    {activeOrder.offer.merchant}
                  </span>
                  <span className="tabular rounded border border-line bg-bg-input px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                    {activeOrder.orderId}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      ESCROW_BADGE_STYLE[activeOrder.escrowState].badgeClass
                    }`}
                  >
                    {ESCROW_BADGE_STYLE[activeOrder.escrowState].label}
                  </span>
                </div>
                <p className="text-[11px] text-muted">
                  Opened {activeOrder.createdAtLabel} · Unit Price:{' '}
                  <span className="tabular font-semibold text-white">
                    {quotePrefix(activeOrder.fiat)}
                    {formatPrice(activeOrder.offer.unitFiatPrice, activeOrder.fiat)} /{' '}
                    {activeOrder.crypto}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Live Escrow Amount Hold Badge */}
              <div className="flex items-center gap-1.5 rounded-lg border border-bull/35 bg-bull/10 px-2.5 py-1 text-[11px]">
                <Lock className="h-3.5 w-3.5 text-bull" />
                <span className="text-muted">
                  {ESCROW_BADGE_STYLE[activeOrder.escrowState].holdLabel}:
                </span>
                <strong className="tabular text-white">
                  {activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6)}{' '}
                  {activeOrder.crypto}
                </strong>
              </div>

              {/* Live 15:00 Countdown */}
              <div
                className={`tabular flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                  activeOrder.secondsLeft <= 180 &&
                  activeOrder.escrowState === 'awaiting_payment'
                    ? 'border-bear/45 bg-bear/10 text-bear'
                    : 'border-brand/35 bg-brand/10 text-brand'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {formatTimer(activeOrder.secondsLeft)}
              </div>
            </div>
          </div>

          {/* Explicit Escrow State Stepper */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-bg-input p-1.5 text-[11px]">
            {[
              {
                key: 'step1',
                label: '1. Awaiting Payment',
                done: activeOrder.escrowState !== 'awaiting_payment' && activeOrder.escrowState !== 'canceled',
                active: activeOrder.escrowState === 'awaiting_payment',
              },
              {
                key: 'step2',
                label: '2. Escrow Locked · Paid',
                done: activeOrder.escrowState === 'released',
                active: activeOrder.escrowState === 'escrow_locked_paid',
              },
              {
                key: 'step3',
                label:
                  activeOrder.escrowState === 'disputed'
                    ? '3. Frozen (Disputed)'
                    : activeOrder.escrowState === 'canceled'
                      ? '3. Canceled'
                      : '3. Escrow Released',
                done: activeOrder.escrowState === 'released',
                active:
                  activeOrder.escrowState === 'disputed' ||
                  activeOrder.escrowState === 'canceled',
              },
            ].map((step) => (
              <div
                key={step.key}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-center font-semibold transition-colors ${
                  step.done
                    ? 'bg-bull/15 text-bull'
                    : step.active
                      ? activeOrder.escrowState === 'disputed'
                        ? 'bg-amber-500/15 text-amber-400'
                        : activeOrder.escrowState === 'canceled'
                          ? 'bg-bg-elevate text-muted'
                          : 'bg-brand/15 text-brand'
                      : 'text-muted'
                }`}
              >
                {step.done && <Check className="h-3 w-3 shrink-0" />}
                <span className="truncate">{step.label}</span>
              </div>
            ))}
          </div>

          {/* Order Room Two-Column Workspace */}
          <div className="grid gap-3.5 lg:grid-cols-[1.2fr_1fr]">
            {/* Left Column: Settlement, Proof Upload, UTR, Escrow Actions */}
            <div className="space-y-3 rounded-xl border border-line bg-bg-card p-3.5">
              {/* Terminal State Banners */}
              {activeOrder.escrowState === 'released' && (
                <div className="space-y-3 rounded-xl border border-bull/35 bg-bull/10 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-bull" />
                    <div>
                      <div className="font-display text-sm font-bold text-white">
                        Escrow Released — Order Completed
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {activeOrder.settlementSummary}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-bg-card/80 p-2.5 text-[11px]">
                    <div>
                      <span className="text-muted">Settled Qty</span>
                      <div className="tabular font-bold text-white">
                        {activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6)}{' '}
                        {activeOrder.crypto}
                      </div>
                    </div>
                    <div>
                      <span className="text-muted">Fiat Total</span>
                      <div className="tabular font-bold text-white">
                        {quotePrefix(activeOrder.fiat)}
                        {activeFiatLocked.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <span className="text-muted">Method & Ref</span>
                      <div className="truncate font-mono font-semibold text-white">
                        {activeOrder.selectedPayMethod} · {activeOrder.proofRef}
                      </div>
                    </div>
                    <div>
                      <span className="text-muted">Receipt Proof</span>
                      <div className="truncate font-semibold text-white">
                        {activeOrder.proofFile?.name ?? 'UTR Reference Only'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleBackToOffers}
                      className="rounded-xl border border-line bg-bg-input px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-bg-hover"
                    >
                      Back to Offers
                    </button>
                    {onClose && (
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-onBrand transition-opacity hover:opacity-90"
                      >
                        Done
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeOrder.escrowState === 'disputed' && (
                <div className="space-y-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Gavel className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-white">
                          Escrow Safely Frozen — Arbitration Active
                        </span>
                        <span className="tabular rounded border border-amber-400/40 bg-bg-card px-2 py-0.5 text-[10px] font-bold text-amber-400">
                          {activeOrder.disputeTicketId}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Reason: <strong className="text-white">{activeOrder.disputeReason}</strong>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Evidence: {activeOrder.disputeNote}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-400/25 pt-2 text-[11px]">
                    <span className="text-muted">
                      {activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6)}{' '}
                      {activeOrder.crypto} locked until compliance resolution.
                    </span>
                    <button
                      type="button"
                      onClick={handleBackToOffers}
                      className="rounded-lg border border-line bg-bg-card px-3 py-1.5 text-xs font-semibold text-white hover:bg-bg-hover"
                    >
                      Back to Marketplace
                    </button>
                  </div>
                </div>
              )}

              {activeOrder.escrowState === 'canceled' && (
                <div className="space-y-2.5 rounded-xl border border-line bg-bg-elevate p-3.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <ShieldAlert className="h-4 w-4 text-muted" />
                    Order Canceled — Escrow Hold Released
                  </div>
                  <p className="text-xs text-muted">
                    No crypto or fiat was debited from your Funding Wallet. You can return to the marketplace and open a new order anytime.
                  </p>
                  <button
                    type="button"
                    onClick={handleBackToOffers}
                    className="rounded-xl border border-line bg-bg-input px-3.5 py-2 text-xs font-semibold text-white hover:bg-bg-hover"
                  >
                    Back to Offers
                  </button>
                </div>
              )}

              {/* Fiat & Crypto Amounts */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-bg-input p-3 focus-within:border-brand">
                  <div className="flex justify-between gap-2 text-[11px] text-muted">
                    <span>
                      {activeOrder.side === 'buy' ? 'I Pay' : 'I Receive'} ({activeOrder.fiat})
                    </span>
                    <span className="tabular">
                      {quotePrefix(activeOrder.fiat)}
                      {activeOrder.offer.minFiat[activeOrder.fiat].toLocaleString()}–
                      {quotePrefix(activeOrder.fiat)}
                      {activeOrder.offer.maxFiat[activeOrder.fiat].toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    disabled={activeOrder.escrowState !== 'awaiting_payment'}
                    value={activeOrder.fiatAmount}
                    onChange={(e) =>
                      setActiveOrder((prev) =>
                        prev ? { ...prev, fiatAmount: e.target.value } : null,
                      )
                    }
                    className="tabular mt-1 w-full bg-transparent text-lg font-bold text-white focus:outline-none disabled:opacity-65"
                  />
                </div>
                <div className="rounded-xl border border-line bg-bg-elevate p-3">
                  <div className="flex justify-between gap-2 text-[11px] text-muted">
                    <span>
                      {activeOrder.side === 'buy' ? 'I Receive' : 'I Sell'} ({activeOrder.crypto})
                    </span>
                    <span className="tabular">
                      Bal: {getBalance(activeOrder.crypto, 'funding').toFixed(activeOrder.crypto === 'USDT' ? 2 : 4)}
                    </span>
                  </div>
                  <div className="tabular mt-1 text-lg font-bold text-white">
                    {activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 6)}{' '}
                    {activeOrder.crypto}
                  </div>
                </div>
              </div>

              {/* Payment Method & Handle Details */}
              <div className="space-y-2 rounded-xl border border-line bg-bg-elevate p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Payment Rail</span>
                  <div className="flex flex-wrap gap-1">
                    {activeOrder.offer.methods.map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={activeOrder.escrowState !== 'awaiting_payment'}
                        onClick={() =>
                          setActiveOrder((prev) =>
                            prev ? { ...prev, selectedPayMethod: m } : null,
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-65 ${
                          activeOrder.selectedPayMethod === m
                            ? 'bg-brand text-onBrand'
                            : 'border border-line bg-bg-card text-muted hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2">
                  <span className="text-muted">
                    {activeOrder.side === 'buy'
                      ? 'Merchant Payment Handle'
                      : 'Escrow Settlement Rail'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="tabular font-mono text-[11px] font-semibold text-white">
                      {activeOrder.side === 'buy'
                        ? activeOrder.offer.handle
                        : `Funding Escrow (${activeOrder.selectedPayMethod})`}
                    </span>
                    {activeOrder.side === 'buy' && (
                      <button
                        type="button"
                        onClick={() => handleCopyHandle(activeOrder.offer.handle)}
                        className="rounded border border-line bg-bg-card p-1 text-muted transition-colors hover:text-white"
                        aria-label="Copy payment handle"
                      >
                        {copiedHandle ? (
                          <Check className="h-3 w-3 text-bull" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-line/60 bg-bg-input/70 px-2.5 py-1.5 text-[11px] text-muted">
                  <strong className="text-white">Terms:</strong> {activeOrder.offer.terms}
                </div>
              </div>

              {/* UTR / Payment Reference + Payment Proof File Upload */}
              {activeOrder.escrowState !== 'released' &&
                activeOrder.escrowState !== 'canceled' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {activeOrder.side === 'buy'
                          ? 'UTR / IMPS / Bank Reference ID'
                          : 'Your UPI ID / Bank Account & IFSC'}
                      </label>
                      <input
                        type="text"
                        disabled={
                          activeOrder.escrowState === 'disputed' ||
                          activeOrder.escrowState === 'escrow_locked_paid'
                        }
                        value={activeOrder.proofRef}
                        onChange={(e) =>
                          setActiveOrder((prev) =>
                            prev ? { ...prev, proofRef: e.target.value } : null,
                          )
                        }
                        placeholder={
                          activeOrder.side === 'buy'
                            ? 'e.g. UTR42901844210'
                            : 'e.g. trader@okicici or AC/IFSC'
                        }
                        className="mt-1 h-10 w-full rounded-xl border border-line bg-bg-input px-3.5 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none disabled:opacity-65"
                      />
                    </div>

                    {/* Payment Proof File Upload */}
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Payment Proof Receipt (Image / PDF)
                        </label>
                        <span className="text-[10px] text-muted">Max 10 MB</span>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,.pdf"
                        onChange={handleProofFileChange}
                        disabled={activeOrder.escrowState === 'disputed'}
                        className="sr-only"
                        id={`p2p-proof-upload-${activeOrder.orderId}`}
                      />

                      {activeOrder.proofFile ? (
                        <div className="mt-1.5 flex items-center justify-between gap-2.5 rounded-xl border border-line bg-bg-elevate p-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            {activeOrder.proofFile.previewUrl ? (
                              <img
                                src={activeOrder.proofFile.previewUrl}
                                alt="Payment proof preview"
                                className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand">
                                <FileText className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-white">
                                {activeOrder.proofFile.name}
                              </div>
                              <div className="text-[10px] text-muted">
                                {activeOrder.proofFile.sizeLabel} · Attached to Escrow
                              </div>
                            </div>
                          </div>
                          {activeOrder.escrowState !== 'disputed' && (
                            <button
                              type="button"
                              onClick={handleRemoveProofFile}
                              className="rounded-lg border border-line bg-bg-card p-1.5 text-muted hover:text-bear"
                              aria-label="Remove proof file"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <label
                          htmlFor={`p2p-proof-upload-${activeOrder.orderId}`}
                          className={`mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-bg-input/60 px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:border-brand/55 hover:text-white ${
                            activeOrder.escrowState === 'disputed'
                              ? 'pointer-events-none opacity-50'
                              : ''
                          }`}
                        >
                          <Upload className="h-4 w-4 text-brand" />
                          <span>Upload UPI / IMPS Screenshot or PDF Receipt</span>
                        </label>
                      )}
                    </div>
                  </div>
                )}

              {orderError && (
                <div className="flex items-center gap-2 rounded-xl border border-bear/35 bg-bear/10 px-3 py-2 text-xs font-medium text-bear">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{orderError}</span>
                </div>
              )}

              {/* Primary Escrow State Transition Buttons */}
              {activeOrder.escrowState === 'awaiting_payment' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleConfirmPaid}
                    data-force-white={activeOrder.side === 'buy' ? 'true' : undefined}
                    className={`tabular flex flex-1 items-center justify-center gap-2 rounded px-4 py-2.5 text-xs font-bold transition-opacity hover:opacity-90 active:scale-[0.99] ${
                      activeOrder.side === 'buy' ? 'bg-bull text-white' : 'bg-brand text-onBrand'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {activeOrder.side === 'buy'
                      ? `Confirm Paid — Lock ${activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 4)} ${activeOrder.crypto}`
                      : `Lock Escrow (${activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 4)} ${activeOrder.crypto})`}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelOrder}
                    className="rounded border border-line bg-bg-input px-3.5 py-2.5 text-xs font-semibold text-muted transition-colors hover:border-bear/40 hover:text-bear dark:border-[#22252C] dark:bg-[#1E2026]"
                  >
                    Cancel Order
                  </button>
                </div>
              )}

              {activeOrder.escrowState === 'escrow_locked_paid' && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={settling}
                      onClick={handleReleaseEscrow}
                      data-force-white="true"
                      className={`tabular flex flex-1 items-center justify-center gap-2 rounded px-4 py-2.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50 ${
                        activeOrder.side === 'buy' ? 'bg-bull' : 'bg-bear'
                      }`}
                    >
                      {settling ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {activeOrder.side === 'buy'
                        ? `Release Escrow (+${activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 4)} ${activeOrder.crypto})`
                        : `Confirm Payout & Release ${activeCryptoQty.toFixed(activeOrder.crypto === 'USDT' ? 2 : 4)} ${activeOrder.crypto}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisputeOpen((v) => !v)}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-bold text-amber-400 transition-colors hover:bg-amber-500/20"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Raise Dispute
                    </button>
                  </div>
                </div>
              )}

              {/* Formal Dispute Inline Form */}
              {disputeOpen && activeOrder.escrowState === 'escrow_locked_paid' && (
                <form
                  onSubmit={handleSubmitDispute}
                  className="space-y-2.5 rounded-xl border border-amber-400/35 bg-bg-elevate p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                      <Gavel className="h-3.5 w-3.5" /> Formal Escrow Arbitration
                    </span>
                    <button
                      type="button"
                      onClick={() => setDisputeOpen(false)}
                      className="text-muted hover:text-white"
                      aria-label="Close dispute form"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Dispute Reason
                    </label>
                    <select
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      {DISPUTE_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Evidence Note
                    </label>
                    <textarea
                      rows={2}
                      value={disputeNote}
                      onChange={(e) => setDisputeNote(e.target.value)}
                      placeholder="Describe bank/UPI reference, exact timestamp, and merchant response..."
                      className="mt-1 w-full rounded-lg border border-line bg-bg-input p-2.5 text-xs text-white placeholder:text-muted focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-90"
                  >
                    Freeze Escrow & Create Arbitration Ticket
                  </button>
                </form>
              )}
            </div>

            {/* Right Column: In-Order Live Chat Pane */}
            <div className="flex h-[420px] flex-col overflow-hidden rounded-xl border border-line bg-bg-card">
              <div className="flex items-center justify-between border-b border-line bg-bg-elevate px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex h-7 w-7 items-center justify-center rounded-full bg-brand/15 text-xs font-bold text-brand">
                    {activeOrder.offer.merchant.charAt(0)}
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg-elevate bg-bull" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      {activeOrder.offer.merchant}
                      {activeOrder.offer.verified && (
                        <ShieldCheck className="h-3.5 w-3.5 text-bull" />
                      )}
                    </div>
                    <div className="text-[10px] text-muted">
                      In-Order Escrow Chat · ~{activeOrder.offer.avgReleaseMin}m avg release
                    </div>
                  </div>
                </div>
                <MessageSquare className="h-4 w-4 text-muted" />
              </div>

              <div
                ref={chatScrollRef}
                className="thin-scroll ios-scroll flex-1 space-y-2 overflow-y-auto p-3"
              >
                {chatMessages.map((msg) => {
                  if (msg.sender === 'system') {
                    return (
                      <div
                        key={msg.id}
                        className="rounded-lg border border-line/70 bg-bg-elevate/80 px-2.5 py-1.5 text-center text-[11px] text-muted"
                      >
                        <span>{msg.text}</span>
                        <span className="ml-1.5 text-[9px] opacity-70">{msg.timeLabel}</span>
                      </div>
                    );
                  }
                  const isUser = msg.sender === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                          isUser
                            ? 'rounded-br-sm bg-brand text-onBrand'
                            : 'rounded-bl-sm border border-line bg-bg-elevate text-white'
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="mt-0.5 px-1 text-[9px] text-muted">{msg.timeLabel}</span>
                    </div>
                  );
                })}
              </div>

              {/* Quick Replies + Message Composer */}
              <div className="border-t border-line bg-bg-elevate p-2.5">
                <div className="mb-2 flex flex-wrap gap-1">
                  {[
                    'Payment sent via UPI',
                    'Please verify UTR & release',
                    'Confirm bank details',
                  ].map((quick) => (
                    <button
                      key={quick}
                      type="button"
                      onClick={() => handleQuickChat(quick)}
                      className="rounded-md border border-line bg-bg-card px-2 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-white"
                    >
                      {quick}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message counterparty in escrow..."
                    className="h-9 flex-1 rounded-xl border border-line bg-bg-input px-3 text-xs text-white placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-onBrand transition-opacity hover:opacity-90"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════════
           P2P MARKETPLACE: OKX-STYLE COMPACT FILTER BAR & MERCHANT TABLE
        ═══════════════════════════════════════════════════════════════════ */
        <>
          {/* Compact OKX P2P Primary Toolbar: Buy/Sell + Asset + Fiat + Post Ad Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-bg-elevate px-2.5 py-2 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex flex-wrap items-center gap-2">
              {/* Buy / Sell Segmented Toggle */}
              <div className="grid grid-cols-2 rounded-sm border border-line bg-bg-input p-0.5 dark:border-[#22252C] dark:bg-[#0A0B0D]">
                <button
                  type="button"
                  onClick={() => setSide('buy')}
                  data-force-white={side === 'buy' ? 'true' : undefined}
                  className={`rounded-sm px-3.5 py-1 text-xs font-bold transition-colors ${
                    side === 'buy' ? 'bg-bull text-white' : 'text-muted hover:text-white'
                  }`}
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setSide('sell')}
                  data-force-white={side === 'sell' ? 'true' : undefined}
                  className={`rounded-sm px-3.5 py-1 text-xs font-bold transition-colors ${
                    side === 'sell' ? 'bg-bear text-white' : 'text-muted hover:text-white'
                  }`}
                >
                  Sell
                </button>
              </div>

              {/* Crypto Asset Tabs */}
              <div className="flex items-center gap-1">
                {CRYPTOS.map((c) => {
                  const active = crypto === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCrypto(c)}
                      className={`flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs font-bold transition-colors ${
                        active
                          ? 'border-brand bg-brand text-onBrand'
                          : 'border-line bg-bg-card text-muted hover:border-brand/45 hover:text-white dark:border-[#22252C] dark:bg-[#0A0B0D]'
                      }`}
                    >
                      <CoinIcon base={c} size={14} />
                      {c}
                    </button>
                  );
                })}
              </div>

              {/* Fiat Selector (INR Default / USD) */}
              <div className="flex items-center gap-0.5 rounded-sm border border-line bg-bg-input p-0.5 dark:border-[#22252C] dark:bg-[#0A0B0D]">
                {FIATS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setFiat(f);
                      setAmountFilter('');
                    }}
                    className={`rounded-sm px-2.5 py-1 text-xs font-bold transition-colors ${
                      fiat === f
                        ? 'bg-bg-card text-white dark:bg-[#1E2026]'
                        : 'text-muted hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-sm border border-line bg-bg-input px-2.5 py-1 text-[11px] dark:border-[#22252C] dark:bg-[#0A0B0D] sm:flex">
                <span className="text-muted">Funding:</span>
                <span className="tabular font-bold text-white">
                  {fundingBalance.toFixed(crypto === 'USDT' ? 2 : 4)} {crypto}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPostAd((v) => !v);
                  setAdError(null);
                }}
                className={`flex items-center gap-1 rounded-sm border px-3 py-1 text-xs font-bold transition-colors ${
                  showPostAd
                    ? 'border-brand bg-brand/15 text-brand'
                    : 'border-brand bg-brand text-onBrand hover:bg-brand-400'
                }`}
              >
                {showPostAd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showPostAd ? 'Close Ad Form' : 'Post New P2P Ad'}
              </button>
            </div>
          </div>

          {adNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-bull/35 bg-bull/10 px-3.5 py-2 text-xs font-medium text-bull">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {adNotice}
              </span>
              <button
                type="button"
                onClick={() => setAdNotice(null)}
                className="text-bull hover:opacity-75"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Inline Post New P2P Ad Form */}
          {showPostAd && (
            <form
              onSubmit={handlePublishAd}
              className="modal-panel-in space-y-3 rounded-xl border border-brand/35 bg-bg-elevate p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand" />
                  <h4 className="font-display text-sm font-bold text-white">
                    Publish Local P2P INR/USD Ad
                  </h4>
                </div>
                <span className="rounded border border-bull/30 bg-bull/10 px-2 py-0.5 text-[10px] font-bold text-bull">
                  0% Merchant Fee
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Ad Side
                  </label>
                  <div className="mt-1 grid grid-cols-2 rounded-lg border border-line bg-bg-input p-0.5">
                    {(['buy', 'sell'] as P2pSide[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setAdSide(s)}
                        data-force-white={adSide === s ? 'true' : undefined}
                        className={`rounded-sm py-1 text-xs font-bold capitalize ${
                          adSide === s
                            ? s === 'buy'
                              ? 'bg-bull text-white'
                              : 'bg-bear text-white'
                            : 'text-muted hover:text-white'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Asset / Fiat
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <select
                      value={adCrypto}
                      onChange={(e) => setAdCrypto(e.target.value as P2pCrypto)}
                      className="h-8 rounded-lg border border-line bg-bg-input px-2 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                    >
                      {CRYPTOS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={adFiat}
                      onChange={(e) => {
                        const nextFiat = e.target.value as P2pFiat;
                        setAdFiat(nextFiat);
                        setAdUnitPrice(nextFiat === 'INR' ? '84.35' : '1.00');
                      }}
                      className="h-8 rounded-lg border border-line bg-bg-input px-2 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                    >
                      {FIATS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Fixed Price ({quotePrefix(adFiat)})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={adUnitPrice}
                    onChange={(e) => setAdUnitPrice(e.target.value)}
                    className="tabular mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Available Qty ({adCrypto})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={adAvailCrypto}
                    onChange={(e) => setAdAvailCrypto(e.target.value)}
                    className="tabular mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs font-semibold text-white focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Merchant Alias
                  </label>
                  <input
                    type="text"
                    value={adMerchantName}
                    onChange={(e) => setAdMerchantName(e.target.value)}
                    className="mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Min Limit ({adFiat})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={adMinFiat}
                    onChange={(e) => setAdMinFiat(e.target.value)}
                    className="tabular mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Max Limit ({adFiat})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={adMaxFiat}
                    onChange={(e) => setAdMaxFiat(e.target.value)}
                    className="tabular mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    UPI / Bank Handle
                  </label>
                  <input
                    type="text"
                    value={adHandle}
                    onChange={(e) => setAdHandle(e.target.value)}
                    placeholder="merchant@okicici"
                    className="mt-1 h-8 w-full rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted">Payment Rails:</span>
                  {PAY_METHOD_OPTIONS.map((m) => {
                    const active = adMethods.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleToggleAdMethod(m)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          active
                            ? 'border-brand/50 bg-brand/15 text-brand'
                            : 'border-line bg-bg-input text-muted hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={adTerms}
                  onChange={(e) => setAdTerms(e.target.value)}
                  placeholder="Short trade terms..."
                  className="h-8 min-w-[220px] flex-1 rounded-lg border border-line bg-bg-input px-2.5 text-xs text-white focus:border-brand focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-brand px-4 py-1.5 text-xs font-bold text-onBrand transition-opacity hover:opacity-90"
                >
                  Publish Ad
                </button>
              </div>

              {adError && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-bear">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{adError}</span>
                </div>
              )}
            </form>
          )}

          {/* Second Filter Row: Amount Filter Input + Quick Preset Chips + Payment Methods + Verified Only */}
          <div className="space-y-2 rounded border border-line bg-bg-card p-2.5 dark:border-[#22252C] dark:bg-[#121316]">
            <div className="flex flex-wrap items-center gap-2">
              {/* Fiat Amount Filter Input */}
              <div className="relative flex min-w-[180px] flex-1 items-center sm:max-w-[230px]">
                <span className="pointer-events-none absolute left-2.5 text-xs font-bold text-muted">
                  {fiatSymbol}
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amountFilter}
                  onChange={(e) => setAmountFilter(e.target.value)}
                  placeholder={`Enter ${fiat} amount`}
                  className="tabular h-8 w-full rounded border border-line bg-bg-input pl-6 pr-7 text-xs font-semibold text-white placeholder:text-muted focus:border-brand focus:outline-none dark:border-[#22252C] dark:bg-[#1E2026]"
                />
                {amountFilter && (
                  <button
                    type="button"
                    onClick={() => setAmountFilter('')}
                    aria-label="Clear amount filter"
                    className="absolute right-2 text-muted hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Quick Preset Amount Chips */}
              <div className="flex flex-wrap items-center gap-1">
                {AMOUNT_PRESETS[fiat].map((preset) => {
                  const isActive = parsedAmountFilter === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() =>
                        setAmountFilter(isActive ? '' : String(preset.value))
                      }
                      className={`tabular rounded-sm border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        isActive
                          ? 'border-brand bg-brand text-onBrand'
                          : 'border-line bg-bg-input text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#1E2026]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {/* Verified Only Filter */}
                <button
                  type="button"
                  onClick={() => setVerifiedOnly((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    verifiedOnly
                      ? 'border-bull/50 bg-bull/15 text-bull'
                      : 'border-line bg-bg-elevate text-muted hover:text-white dark:border-[#22252C] dark:bg-[#0A0B0D]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Only
                </button>

                {/* Sort Select */}
                <div className="flex items-center gap-1 rounded-sm border border-line bg-bg-elevate px-2 py-1 dark:border-[#22252C] dark:bg-[#1E2026]">
                  <SlidersHorizontal className="h-3 w-3 text-muted" />
                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Sort P2P offers"
                    className="bg-transparent text-[11px] font-semibold text-white focus:outline-none"
                  >
                    <option value="price">Best Price</option>
                    <option value="completion">Completion %</option>
                    <option value="speed">Fastest Release</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Payment Method Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 dark:border-[#22252C]">
              <div className="flex flex-wrap items-center gap-1.5">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`rounded-sm border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                      method === m
                        ? 'border-brand bg-brand text-onBrand'
                        : 'border-line bg-bg-elevate text-muted hover:border-brand/40 hover:text-white dark:border-[#22252C] dark:bg-[#0A0B0D]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <span className="tabular text-[11px] text-muted">
                Showing <strong className="text-white">{offers.length}</strong>{' '}
                {offers.length === 1 ? 'merchant' : 'merchants'}
              </span>
            </div>
          </div>

          {/* Merchant Offers List */}
          {offers.length === 0 ? (
            <div className="space-y-2 rounded border border-line bg-bg-card p-6 text-center dark:border-[#22252C] dark:bg-[#121316]">
              <div className="font-display text-sm font-bold text-white">
                No P2P offers match your current filters
              </div>
              <p className="text-xs text-muted">
                Try adjusting your {fiat} amount, switching payment methods, or turning off Verified Only.
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded border border-line bg-bg-elevate px-4 py-1.5 text-xs font-bold text-white hover:border-brand/50 dark:border-[#22252C] dark:bg-[#1E2026]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded border border-line bg-bg-card dark:divide-[#22252C] dark:border-[#22252C] dark:bg-[#121316]">
              {/* OKX Desktop Column Header */}
              <div className="hidden grid-cols-[1.5fr_0.9fr_1.15fr_0.9fr_0.75fr] items-center gap-3 bg-bg-elevate px-3.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted dark:bg-[#0A0B0D] md:grid">
                <span>Advertiser</span>
                <span>Price ({fiat})</span>
                <span>Available / Limits</span>
                <span>Payment</span>
                <span className="text-right">Trade</span>
              </div>

              {offers.map((offer, idx) => (
                <div
                  key={offer.id}
                  className="grid grid-cols-1 items-center gap-3 px-3.5 py-3 transition-colors hover:bg-bg-hover dark:hover:bg-[#1E2026]/65 md:grid-cols-[1.5fr_0.9fr_1.15fr_0.9fr_0.75fr]"
                >
                  {/* Advertiser */}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/15 text-[11px] font-bold text-brand">
                        {offer.merchant.charAt(0).toUpperCase()}
                        {offer.online && (
                          <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-bg-card bg-bull dark:border-[#121316]" />
                        )}
                      </div>
                      <span className="text-xs font-bold text-white sm:text-[13px]">
                        {offer.merchant}
                      </span>
                      {offer.verified && (
                        <span
                          title="Verified P2P Merchant"
                          className="inline-flex items-center gap-0.5 rounded-sm border border-bull/30 bg-bull/10 px-1.5 py-0.5 text-[9px] font-bold text-bull"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" /> Verified
                        </span>
                      )}
                      {offer.isLocalUserAd && (
                        <span className="rounded-sm border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[9px] font-bold text-brand">
                          Your Ad
                        </span>
                      )}
                      {idx === 0 && sortMode === 'price' && (
                        <span className="rounded-sm bg-bull/15 px-1.5 py-0.5 text-[9px] font-bold text-bull">
                          Best Rate
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-7.5 text-[11px] text-muted">
                      <span className="tabular inline-flex items-center gap-1 font-semibold text-amber-400">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {offer.rating.toFixed(2)}
                      </span>
                      <span className="tabular">
                        <strong className="text-white">{offer.completionRate.toFixed(1)}%</strong>{' '}
                        completion
                      </span>
                      <span className="tabular">
                        <strong className="text-white">{offer.orders.toLocaleString()}</strong>{' '}
                        orders
                      </span>
                      <span className="tabular">
                        ~<strong className="text-white">{offer.avgReleaseMin}m</strong>
                      </span>
                    </div>
                  </div>

                  {/* Price */}
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-wider text-muted md:hidden">
                      Price ({fiat})
                    </div>
                    <div className="tabular text-base font-bold text-white">
                      {fiatSymbol}
                      {formatPrice(offer.unitFiatPrice, fiat)}
                    </div>
                  </div>

                  {/* Available / Limits */}
                  <div className="space-y-0.5 text-[11px] text-muted">
                    <div>
                      Avail:{' '}
                      <strong className="tabular text-white">
                        {offer.availableCrypto.toFixed(crypto === 'USDT' ? 0 : 4)} {crypto}
                      </strong>
                    </div>
                    <div>
                      Limit:{' '}
                      <strong className="tabular text-white">
                        {fiatSymbol}
                        {offer.minFiat[fiat].toLocaleString()} – {fiatSymbol}
                        {offer.maxFiat[fiat].toLocaleString()}
                      </strong>
                    </div>
                  </div>

                  {/* Payment Badges */}
                  <div className="flex flex-wrap items-center gap-1">
                    {offer.methods.map((m) => (
                      <span
                        key={m}
                        className={`rounded-sm border border-line border-l-2 ${METHOD_ACCENT[m]} bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-white dark:border-[#22252C] dark:bg-[#0A0B0D]`}
                      >
                        {m}
                      </span>
                    ))}
                  </div>

                  {/* Action CTA */}
                  <div className="flex items-center justify-end gap-1.5">
                    {offer.isLocalUserAd && (
                      <button
                        type="button"
                        onClick={() => handleDeleteLocalAd(offer.id)}
                        aria-label="Remove your local P2P ad"
                        className="rounded border border-line bg-bg-input p-2 text-muted transition-colors hover:border-bear/40 hover:text-bear dark:border-[#22252C] dark:bg-[#1E2026]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openOrderRoom(offer)}
                      data-force-white="true"
                      className={`rounded px-4 py-1.5 text-xs font-bold text-white transition-colors active:scale-[0.98] ${
                        side === 'buy'
                          ? 'bg-bull hover:bg-bullDim'
                          : 'bg-bear hover:bg-bearDim'
                      }`}
                    >
                      {side === 'buy' ? `Buy ${crypto}` : `Sell ${crypto}`}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!embedded && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-bg-elevate/70 px-3 py-2 text-[10px] text-muted">
              <span className="flex items-center gap-1.5">
                <Lock className="h-3 w-3 text-bull" />
                Escrow holds crypto for 15:00 during INR settlement.
              </span>
              <span>Only transfer from a KYC-matched bank/UPI account.</span>
            </div>
          )}
        </>
      )}
    </div>
  );
});
