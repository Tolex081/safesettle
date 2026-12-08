"use client";

import Image from "next/image";
import { useState } from "react";

/** Hosts listed in next.config.ts `images.remotePatterns`; others load unoptimized. */
const OPTIMIZED_HOSTS = new Set([
  "assets.coingecko.com",
  "coin-images.coingecko.com",
  "assets.geckoterminal.com",
  "static.jup.ag",
]);

function isOptimizable(src: string): boolean {
  try {
    return OPTIMIZED_HOSTS.has(new URL(src).hostname);
  } catch {
    return false;
  }
}

export function TokenLogo({ src, symbol, size = 28 }: { src: string | null; symbol: string; size?: number }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        aria-hidden
        style={{ width: size, height: size }}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-paper-sunk text-tag font-bold tracking-[0.02em] text-ink-2"
      >
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      unoptimized={!isOptimizable(src)}
      onError={() => setFailed(true)}
      className="shrink-0 rounded-full bg-paper-deep"
    />
  );
}
