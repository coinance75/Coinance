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
 * inside a Coral/Pink squircle badge with unique per-instance SVG IDs.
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
  const bgGradId = `coinance-bg-${uid}`;
  const edgeGradId = `coinance-edge-${uid}`;
  const sheenGradId = `coinance-sheen-${uid}`;
  const markGradId = `coinance-mark-${uid}`;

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
          <linearGradient id={bgGradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF4D6D" />
            <stop offset="100%" stopColor="#FF758F" />
          </linearGradient>
          <linearGradient id={edgeGradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={sheenGradId} x1="16" y1="0" x2="16" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={markGradId} x1="8" y1="6" x2="24" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#FFE5EC" />
          </linearGradient>
        </defs>

        {/* Rounded squircle badge */}
        <rect x="0" y="0" width="32" height="32" rx="8.5" fill={`url(#${bgGradId})`} />

        {/* Subtle top-left glass sheen */}
        <path
          d="M8.5 0 H23.5 A8.5 8.5 0 0 1 32 8.5 V12.5 C23 10.2 12 10.6 0 14 V8.5 A8.5 8.5 0 0 1 8.5 0 Z"
          fill={`url(#${sheenGradId})`}
        />

        {/* Inner specular highlight edge */}
        <rect
          x="0.6"
          y="0.6"
          width="30.8"
          height="30.8"
          rx="7.9"
          stroke={`url(#${edgeGradId})`}
          strokeWidth="1.2"
        />

        {/* Geometric "C" architectural ring opening into the prism */}
        <path
          d="M22.79 9.71 A9.4 9.4 0 1 0 22.79 22.29 L20.56 20.28 A6.4 6.4 0 1 1 20.56 11.72 Z"
          fill={`url(#${markGradId})`}
        />

        {/* Precision faceted diamond/prism coin emblem interlocking with the "C" jaws */}
        <path d="M17.6 11.6 L17.6 16 L11.8 16 Z" fill="#FFFFFF" />
        <path d="M11.8 16 L17.6 16 L17.6 20.4 Z" fill="#FFFFFF" fillOpacity="0.86" />
        <path d="M17.6 11.6 L25.4 16 L17.6 16 Z" fill="#FFFFFF" fillOpacity="0.92" />
        <path d="M17.6 16 L25.4 16 L17.6 20.4 Z" fill="#FFFFFF" fillOpacity="0.64" />
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display font-bold tracking-tight text-white ${textSizeClass} ${wordmarkClassName}`.trim()}
          >
            Coinance
            {wordmarkSuffix ? (
              <span className="ml-1.5 font-semibold text-brand">{wordmarkSuffix}</span>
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
