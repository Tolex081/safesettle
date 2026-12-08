"use client";

import dynamic from "next/dynamic";

/**
 * Client-only: the button's label depends on wallet state restored from
 * localStorage (autoConnect), which would mismatch server-rendered HTML.
 */
export const WalletButton = dynamic(() => import("./WalletControl").then((m) => m.WalletControl), {
  ssr: false,
  loading: () => <div aria-hidden className="hall-pulse h-10 w-36 rounded-md bg-paper-sunk" />,
});
