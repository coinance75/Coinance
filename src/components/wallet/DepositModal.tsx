import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check, Download, AlertCircle, Loader2 } from 'lucide-react';
import { useWallet, type Network } from '@/context/WalletContext';

interface DepositModalProps {
  open: boolean;
  onClose: () => void;
  defaultAsset?: string;
}

const SUPPORTED: { base: string; networks: Network[] }[] = [
  { base: 'USDT', networks: ['TRC20', 'ERC20', 'BEP20', 'SOL'] },
  { base: 'BTC', networks: ['TRC20', 'BEP20'] },
  { base: 'ETH', networks: ['ERC20'] },
  { base: 'SOL', networks: ['SOL'] },
];

export function DepositModal({ open, onClose, defaultAsset = 'USDT' }: DepositModalProps) {
  const [selectedBase, setSelectedBase] = useState(defaultAsset);
  const [network, setNetwork] = useState<Network>('TRC20');
  const [amount, setAmount] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const { recordDeposit } = useWallet();

  useEffect(() => {
    if (open) {
      const match = SUPPORTED.find((s) => s.base === defaultAsset) ?? SUPPORTED[0];
      setSelectedBase(match.base);
      setNetwork(match.networks[0]);
      setAmount('');
      setToast(null);
    }
  }, [open, defaultAsset]);

  const config = SUPPORTED.find((s) => s.base === selectedBase) ?? SUPPORTED[0];
  const networks = config.networks;

  // Deterministic mock deposit address.
  const address = useMemo(() => {
    const seed = selectedBase + network;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    const hex = Math.abs(hash).toString(16).padStart(8, '0');
    if (network === 'TRC20') return `T${hex}${randomHex(30)}`;
    if (network === 'SOL') return `${randomHex(32)}`;
    return `0x${hex}${randomHex(32)}`;
  }, [selectedBase, network]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(address).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirm = async () => {
    const amt = parseFloat(amount) || 0;
    if (amt <= 0) {
      setToast({ kind: 'err', msg: 'Enter a valid amount' });
      return;
    }
    setLoading(true);
    const res = await recordDeposit(selectedBase, network, amt, address);
    setLoading(false);
    if (res.ok) {
      setToast({ kind: 'ok', msg: `Deposited ${amt} ${selectedBase} to funding wallet` });
      setAmount('');
      setTimeout(() => {
        setToast(null);
        onClose();
      }, 1500);
    } else {
      setToast({ kind: 'err', msg: res.error ?? 'Deposit failed' });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Deposit crypto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
          >
            {/* Subtle top coral hairline glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
            />
            {/* Mobile sheet handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-bull/30 bg-bull/10 text-bull">
                  <Download className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Deposit Crypto
                  </h3>
                  <p className="text-[11px] text-muted">Instant credit to Funding Wallet</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close deposit modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-5 safe-bottom">
              {/* Coin selector */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Select Coin
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {SUPPORTED.map((s) => (
                    <button
                      key={s.base}
                      type="button"
                      onClick={() => {
                        setSelectedBase(s.base);
                        setNetwork(s.networks[0]);
                      }}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        selectedBase === s.base
                          ? 'bg-brand text-onBrand shadow-glow'
                          : 'border border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {s.base}
                    </button>
                  ))}
                </div>
              </div>

              {/* Network selector */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Network
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {networks.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setNetwork(n)}
                      className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        network === n
                          ? 'border-brand/50 bg-brand/15 text-brand'
                          : 'border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {/* Warning */}
              <div className="flex items-start gap-2 rounded-xl border border-bear/25 bg-bear/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-bear">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Only send {selectedBase} via the {network} network. Sending other assets or using a
                  different network may result in permanent loss.
                </span>
              </div>

              {/* Deposit address + QR */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Deposit Address
                </label>
                <div className="mt-1.5 flex flex-col items-center gap-3 rounded-2xl border border-line/80 bg-bg-input/70 p-4">
                  <DepositQR address={address} network={network} />
                  <div className="flex w-full items-center gap-2">
                    <div className="tabular flex-1 truncate rounded-xl border border-line/80 bg-bg-card px-3 py-2 text-xs font-medium text-white">
                      {address}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      aria-label="Copy deposit address"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line/80 bg-bg-card text-muted transition-colors hover:border-brand/50 hover:bg-bg-hover hover:text-white"
                    >
                      {copied ? <Check className="h-4 w-4 text-bull" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Amount to confirm (simulated) */}
              <div className="rounded-xl border border-line bg-bg-input px-3.5 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted">Amount ({selectedBase})</span>
                  <span className="tabular text-[11px] font-semibold text-bull">0.00 Fee</span>
                </div>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="tabular mt-1 w-full bg-transparent text-base font-semibold text-white placeholder:text-muted focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl bg-bull py-3 text-sm font-semibold text-onBrand transition-all hover:bg-bullDim active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                Confirm Deposit
              </button>
            </div>

            {toast && (
              <div
                className={`absolute inset-x-5 bottom-5 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md ${
                  toast.kind === 'ok'
                    ? 'border-bull/30 bg-bull/15 text-bull'
                    : 'border-bear/30 bg-bear/15 text-bear'
                }`}
              >
                {toast.kind === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {toast.msg}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function randomHex(len: number): string {
  const chars = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * 16)];
  return s;
}

/** Visual QR mock derived from the address string. */
function DepositQR({ address, network }: { address: string; network: string }) {
  const size = 13;
  const cells: boolean[] = [];
  for (let i = 0; i < size * size; i++) {
    const ch = address.charCodeAt(i % address.length) + network.charCodeAt(i % network.length);
    cells.push((ch + i * 7) % 3 !== 0);
  }
  // Position markers (corners).
  const isMarker = (r: number, c: number) => {
    const inBox = (br: number, bc: number) => r >= br && r < br + 3 && c >= bc && c < bc + 3;
    return inBox(0, 0) || inBox(0, size - 3) || inBox(size - 3, 0);
  };
  return (
    <div
      className="grid gap-0 rounded-xl border border-line/80 bg-white p-2.5 shadow-sm"
      style={{ gridTemplateColumns: `repeat(${size}, 1fr)`, width: 132, height: 132 }}
    >
      {cells.map((on, i) => {
        const r = Math.floor(i / size);
        const c = i % size;
        const marker = isMarker(r, c);
        return <div key={i} className={marker ? 'bg-black' : on ? 'bg-black' : 'bg-white'} />;
      })}
    </div>
  );
}

export { randomHex };
