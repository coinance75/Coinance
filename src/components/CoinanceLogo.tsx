import { useId } from 'react';

export interface CoinanceLogoProps {
  /** Mark size preset ('sm' = 24px, 'md' = 32px, 'lg' = 44px) or custom pixel size. */
  size?: 'sm' | 'md' | 'lg' | number;
  /** Render the "Coinance" wordmark beside the emblem. Defaults to true. */
  showWordmark?: boolean;
  /** Optional suffix displayed next to the wordmark (e.g. "Admin"). */
  wordmarkSuffix?: string;
  /** Optional secondary line rendered beneath the wordmark. */
  subtitle?: string;
  /** Extra classes on the root container. */
  className?: string;
  /** Extra classes on the SVG emblem mark. */
  markClassName?: string;
  /** Extra classes on the wordmark text. */
  wordmarkClassName?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', number> = {
  sm: 24,
  md: 32,
  lg: 44,
};

function getTextSizeClass(px: number): string {
  if (px <= 26) return 'text-base';
  if (px >= 40) return 'text-2xl';
  return 'text-lg';
}

function getGapClass(px: number): string {
  if (px <= 26) return 'gap-2';
  if (px >= 40) return 'gap-3';
  return 'gap-2.5';
}

/**
 * Coinance institutional brand mark and wordmark.
 * Renders a geometric interlocking "C" and faceted diamond/prism coin emblem
 * inside an OKX Obsidian squircle badge with unique per-instance SVG IDs.
 */
export function CoinanceLogo({
  size = 'md',
  showWordmark = true,
  wordmarkSuffix,
  subtitle,
  className = '',
  markClassName = '',
  wordmarkClassName = '',
}: CoinanceLogoProps) {
  const uid = useId().replace(/:/g, '');
  const markGradId = `coinance-mark-${uid}`;
  const limeGradId = `coinance-lime-${uid}`;

  const px = typeof size === 'number' ? size : SIZE_MAP[size];
  const gapClass = getGapClass(px);
  const textSizeClass = getTextSizeClass(px);

  return (
    <span className={`inline-flex items-center ${showWordmark ? gapClass : ''} ${className}`.trim()}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 rounded-[26.5%] ${markClassName}`.trim()}
      >
        <defs>
          <linearGradient id={markGradId} x1="6" y1="6" x2="24" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E2E5EB" />
          </linearGradient>
          <linearGradient id={limeGradId} x1="11.8" y1="11.6" x2="17.6" y2="20.4" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B8FF00" />
            <stop offset="100%" stopColor="#8ACC00" />
          </linearGradient>
        </defs>

        {/* OKX Obsidian squircle badge */}
        <rect x="0" y="0" width="32" height="32" rx="8.5" fill="#121316" />

        {/* 1px hairline border */}
        <rect
          x="0.5"
          y="0.5"
          width="31"
          height="31"
          rx="8"
          stroke="#2B303A"
          strokeWidth="1"
        />

        {/* Geometric "C" architectural ring opening into the prism */}
        <path
          d="M22.79 9.71 A9.4 9.4 0 1 0 22.79 22.29 L20.56 20.28 A6.4 6.4 0 1 1 20.56 11.72 Z"
          fill={`url(#${markGradId})`}
        />

        {/* Precision faceted diamond/prism coin emblem interlocking with the "C" jaws */}
        <path d="M17.6 11.6 L17.6 16 L11.8 16 Z" fill={`url(#${limeGradId})`} />
        <path d="M11.8 16 L17.6 16 L17.6 20.4 Z" fill="#B8FF00" fillOpacity="0.72" />
        <path d="M17.6 11.6 L25.4 16 L17.6 16 Z" fill="#FFFFFF" />
        <path d="M17.6 16 L25.4 16 L17.6 20.4 Z" fill="#FFFFFF" fillOpacity="0.78" />
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display font-bold tracking-tight text-white ${textSizeClass} ${wordmarkClassName}`.trim()}
          >
            Coinance
            {wordmarkSuffix ? (
              <span className="ml-1.5 font-semibold text-[#B8FF00]">{wordmarkSuffix}</span>
            ) : null}
          </span>
          {subtitle ? (
            <span className="mt-0.5 text-[10px] font-medium tracking-wide text-muted">
              {subtitle}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}

export default CoinanceLogo;
