"use client";

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { WalletError } from "@solana/wallet-adapter-base";
import { ConnectionProvider, WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { DEFAULT_COMMITMENT } from "@/lib/solana/constants";
import { getRpcEndpoint } from "@/lib/solana/connection";
import { isWalletSessionFresh, markWalletActive } from "@/lib/wallet/session";

import "@solana/wallet-adapter-react-ui/styles.css";

/** A wallet picked in the modal this recently was chosen by the user, not restored. */
const USER_PICK_WINDOW_MS = 5000;
/** Write activity to storage at most this often. */
const ACTIVITY_WRITE_INTERVAL_MS = 30_000;
const SESSION_CHECK_INTERVAL_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

/**
 * Ends the connection after the idle timeout (see lib/wallet/session). While connected,
 * user activity keeps the session alive; the timeout is checked every minute and when
 * the tab comes back into view. The session is shared by all open SafeSettle tabs.
 */
function WalletSessionGuard() {
  const { connected, disconnect } = useWallet();

  useEffect(() => {
    if (!connected) return;
    markWalletActive();
    let lastWrite = Date.now();

    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite < ACTIVITY_WRITE_INTERVAL_MS) return;
      lastWrite = now;
      markWalletActive(now);
    };
    const check = () => {
      if (!isWalletSessionFresh()) disconnect().catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") check();
    };

    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(check, SESSION_CHECK_INTERVAL_MS);
    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [connected, disconnect]);

  return null;
}

/**
 * Wallet support:
 *  - Wallet Standard wallets (Backpack, Phantom, Solflare, Glow, OKX, …) are
 *    discovered automatically by WalletProvider — no adapter needed.
 *  - Phantom and Solflare legacy adapters are added as fallbacks (Solflare's also
 *    enables its web/QR flow when the extension isn't installed). When the Standard
 *    version of the same wallet is present, WalletProvider prefers it and dedupes.
 *
 * Reconnection: the remembered wallet reconnects on its own only while the session is
 * fresh. After that the nav shows "Connect" and the user reconnects with one click.
 */
export function WalletContextProvider({ children }: { children: ReactNode }) {
  const endpoint = useMemo(() => getRpcEndpoint(), []);
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  const lastGestureAt = useRef(0);

  useEffect(() => {
    const onGesture = () => {
      lastGestureAt.current = Date.now();
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, []);

  // The adapter also routes a wallet picked in its modal through autoConnect, so a
  // click moments ago means the user chose it: connect then, whatever the session.
  const autoConnect = useCallback(
    async () => isWalletSessionFresh() || Date.now() - lastGestureAt.current < USER_PICK_WINDOW_MS,
    [],
  );

  const onError = useCallback((error: WalletError) => {
    console.error(`[wallet] ${error.name}: ${error.message}`);
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: DEFAULT_COMMITMENT }}>
      <WalletProvider wallets={wallets} onError={onError} autoConnect={autoConnect}>
        <WalletSessionGuard />
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
