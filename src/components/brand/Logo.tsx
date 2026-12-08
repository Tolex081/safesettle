"use client";

import { useId } from "react";

/**
 * The SafeSettle mark: a white shield with a settled tick on the brand gradient tile.
 * Same drawing as src/app/icon.svg (the favicon), with colours taken from the brand tokens.
 */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  const grad = `${id}-brand`;
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={grad} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "var(--brand-a)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--brand-b)" }} />
          <stop offset="1" style={{ stopColor: "var(--brand-c)" }} />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="13" fill={`url(#${grad})`} />
      <path d="M24 8.5 37 13.4v10c0 8-5.4 14-13 16.6C16.4 37.4 11 31.4 11 23.4v-10Z" fill="#fff" />
      <path
        d="m17.6 24.2 4.6 4.6 8.4-9.2"
        fill="none"
        style={{ stroke: "var(--brand-a)" }}
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Mark plus wordmark: "Safe" in ink, "Settle" in the brand gradient. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={32} />
      <span className="sign text-title leading-none">
        Safe<span className="text-brand">Settle</span>
      </span>
    </span>
  );
}
