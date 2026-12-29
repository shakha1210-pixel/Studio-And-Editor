import { useId } from 'react';

/**
 * The My Studio mark: an open book with a gold quill on a glass tile.
 * Drawn inline so it stays sharp at any size and picks up the current theme.
 */
export function BrandMark({
  size = 28,
  className,
  animated = false
}: {
  size?: number;
  className?: string;
  /** Draws the mark in for the boot screen. */
  animated?: boolean;
}) {
  const raw = useId();
  const id = `bm${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`brand-logo ${animated ? 'brand-logo-animated' : ''} ${className ?? ''}`}
      role="img"
      aria-label="My Studio"
    >
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6a917b" />
          <stop offset="0.5" stopColor="#44604f" />
          <stop offset="1" stopColor="#24382f" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="0.1" y1="1" x2="0.9" y2="0">
          <stop offset="0" stopColor="#c39a5f" />
          <stop offset="0.55" stopColor="#e7c691" />
          <stop offset="1" stopColor="#f9e9c8" />
        </linearGradient>
        <linearGradient id={`${id}-paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fdfaf3" />
          <stop offset="1" stopColor="#e4d9c2" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0.18" cy="0.08" r="0.95">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.42" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-spark`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe9bf" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffe9bf" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}-bg)`} />
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}-glow)`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="16.25"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.3"
        strokeWidth="1.5"
      />

      <circle cx="48" cy="42" r="13" fill={`url(#${id}-spark)`} />

      {/* Open book */}
      <path
        d="M13.5 39.5c6.3-2.4 12.7-2 18.6 1 6-3 12.4-3.4 18.4-1v12c-6-2.4-12.4-2-18.4 1-5.9-3-12.3-3.4-18.6-1z"
        fill={`url(#${id}-paper)`}
      />
      <path d="M19 43.4c3.6-.7 7.2-.3 10.6 1.2M19 47.2c3.6-.7 7.2-.3 10.6 1.2" stroke="#b7a688" strokeWidth="1.1" strokeLinecap="round" fill="none" opacity="0.7" />
      <path d="M32.2 40.6v12.2" stroke="#b9a88b" strokeWidth="1.5" strokeLinecap="round" />

      {/* Quill */}
      <path
        d="M31.6 41.4C30.4 29.6 35.6 18.6 47.2 12.4c2.2 8.8-1.4 20.2-12.6 27.2-1.2.7-2.4 1.3-3 1.8z"
        fill={`url(#${id}-gold)`}
      />
      <path d="M45.8 15.2C39.4 21.8 35 29.4 32.6 38.4" stroke="#6a4e28" strokeOpacity="0.5" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <path d="M39.6 23.6c2.4-.3 4.6-1.5 6.2-3.4M36.8 29.2c2.1.1 4.4-.6 6.2-2.2" stroke="#6a4e28" strokeOpacity="0.42" strokeWidth="1.15" strokeLinecap="round" fill="none" />
      <path d="M30.6 42.6 27 49.4l5.2-2.6z" fill="#e7c691" stroke="#c39a5f" strokeWidth="0.8" strokeLinejoin="round" />

      {/* Spark */}
      <path d="M49.6 43.2l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="#fbe7bf" />
    </svg>
  );
}
