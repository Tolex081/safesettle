"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WalletError } from "@solana/wallet-adapter-base";
import { ConnectionProvider, WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { DEFAULT_COMMITMENT } from "@/lib/solana/constants";
import { getRpcEndpoint, getSolanaNetwork } from "@/lib/solana/connection";
import { createMobileWalletAdapter } from "@/lib/wallet/mobile";
import {
  clearSignIn,
  isWalletSessionFresh,
  markWalletActive,
  readSignIn,
  saveSignIn,
} from "@/lib/wallet/session";
import { buildSignInMessage, newSignInFields, type SignInProof } from "@/lib/wallet/signin";

import "@solana/wallet-adapter-react-ui/styles.css";

/** A wallet picked in the modal this recently was chosen by the user, not restored. */
const USER_PICK_WINDOW_MS = 5000;
/** Write activity to storage at most this often. */
const ACTIVITY_WRITE_INTERVAL_MS = 30_000;
const SESSION_CHECK_INTERVAL_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

/**
 * - signing: the wallet is asked to sign the sign-in message.
 * - signed-in: it did; `proof` unlocks the wallet's private history.
 * - unsupported: the wallet cannot sign messages, so it stays connected without a proof.
 * - declined: the person refused, so the wallet was disconnected.
 */
export type WalletSignInStatus = "idle" | "signing" | "signed-in" | "unsupported" | "declined";

interface WalletSignInState {
  address: string | null;
  status: WalletSignInStatus;
  proof: SignInProof | null;
}

const WalletSignInContext = createContext<WalletSignInState>({ address: null, status: "idle", proof: null });

/** The connected wallet's sign-in: its status and, once signed, the proof. */
export function useWalletSignIn(): WalletSignInState {
  return useContext(WalletSignInContext);
}

/**
 * The connected wallet, but only once it has signed in: its balances and tokens stay
 * hidden until then. A wallet that cannot sign messages ("unsupported") counts as ready,
 * since connecting is all it can do. `waiting` is true while a connected wallet has not
 * signed in yet, so a page can ask for the sign-in instead of a connection.
 */
export function useSignedInWallet(): { address: string | null; waiting: boolean } {
  const { address, status } = useWalletSignIn();
  const ready = status === "signed-in" || status === "unsupported";
  return { address: ready ? address : null, waiting: address !== null && !ready };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Sign-in and session expiry for the connected wallet.
 *
 * Sign-in: Phantom reconnects sites it trusts without asking, so connecting alone proves
 * nothing and feels like no login at all. Every new connection therefore asks the wallet
 * to sign a free sign-in message; refusing disconnects it. Reloading a page during a live
 * session (see lib/wallet/session) keeps the sign-in, so only a real reconnect asks again.
 *
 * Expiry: while connected, activity keeps the session alive; after the idle timeout the
 * wallet is disconnected. Checked every minute and when the tab comes back into view.
 */
function WalletSession({ children }: { children: ReactNode }) {
  const { publicKey, connected, disconnect, signMessage } = useWallet();
  const address = connected && publicKey ? publicKey.toBase58() : null;
  const [state, setState] = useState<WalletSignInState>({ address: null, status: "idle", proof: null });
  const unloading = useRef(false);
  const previous = useRef<string | null>(null);
  /** One signing request per address, shared if the effect re-runs while the wallet is open. */
  const pending = useRef<{ address: string; promise: Promise<Uint8Array>; message: string } | null>(null);

  useEffect(() => {
    const onUnload = () => {
      unloading.current = true;
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  // A disconnect (by the person or by the idle timeout) ends the sign-in, so the next
  // connection asks again. Closing the tab does not: the session may resume on reload.
  useEffect(() => {
    const before = previous.current;
    previous.current = address;
    if (before && before !== address && !unloading.current) clearSignIn();
  }, [address]);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    // Published from a microtask, like the wallet callbacks below, not during the effect.
    const publish = (next: WalletSignInState) =>
      queueMicrotask(() => {
        if (!cancelled) setState(next);
      });
    // A restored session (automatic reconnect while it is still alive) keeps its sign-in.
    const restored = isWalletSessionFresh() ? readSignIn(address) : null;
    markWalletActive();
    if (restored) {
      publish({ address, status: "signed-in", proof: restored });
      return () => {
        cancelled = true;
      };
    }
    if (!signMessage) {
      publish({ address, status: "unsupported", proof: null });
      return () => {
        cancelled = true;
      };
    }

    let current = pending.current?.address === address ? pending.current : null;
    if (!current) {
      const message = buildSignInMessage(newSignInFields(window.location.host, address));
      current = { address, message, promise: signMessage(new TextEncoder().encode(message)) };
      pending.current = current;
    }
    const request = current;
    publish({ address, status: "signing", proof: null });
    request.promise
      .then((signature) => {
        if (pending.current === request) pending.current = null;
        if (cancelled) return;
        const proof: SignInProof = { address, message: request.message, signature: bytesToBase64(signature) };
        saveSignIn(proof);
        setState({ address, status: "signed-in", proof });
      })
      .catch((error: unknown) => {
        if (pending.current === request) pending.current = null;
        if (cancelled) return;
        console.warn("[wallet] sign-in declined", error instanceof Error ? error.message : error);
        setState({ address, status: "declined", proof: null });
        disconnect().catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [address, signMessage, disconnect]);

  useEffect(() => {
    if (!connected) return;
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

  // Shown for the connected address only; a stale state from a previous wallet reads idle.
  const value = useMemo<WalletSignInState>(
    () =>
      address && state.address === address
        ? state
        : { address, status: !address && state.status === "declined" ? "declined" : "idle", proof: null },
    [address, state],
  );
  return <WalletSignInContext.Provider value={value}>{children}</WalletSignInContext.Provider>;
}

/**
 * Wallet support:
 *  - Wallet Standard wallets (Backpack, Phantom, Solflare, Glow, OKX, …) are
 *    discovered automatically by WalletProvider — no adapter needed.
 *  - Phantom and Solflare legacy adapters are added as fallbacks (Solflare's also
 *    enables its web/QR flow when the extension isn't installed). When the Standard
 *    version of the same wallet is present, WalletProvider prefers it and dedupes.
 *  - On Android (Chrome on a phone or a Solana Seeker), the Mobile Wallet Adapter 2.0
 *    connects to the installed wallet app, Seed Vault Wallet included, under SafeSettle's
 *    name and icon (lib/wallet/mobile). It is listed first; desktop never sees it.
 *
 * Reconnection: the remembered wallet reconnects on its own only while the session is
 * fresh. After that the nav shows "Connect" and the user reconnects with one click.
 */
export function WalletContextProvider({ children }: { children: ReactNode }) {
  const endpoint = useMemo(() => getRpcEndpoint(), []);
  const wallets = useMemo(() => {
    const mobile = createMobileWalletAdapter(getSolanaNetwork());
    return [...(mobile ? [mobile] : []), new PhantomWalletAdapter(), new SolflareWalletAdapter()];
  }, []);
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
    // Declining in the wallet is a normal choice, not a fault.
    const declined = /reject|cancel|denied|declined/i.test(error.message);
    (declined ? console.warn : console.error)(`[wallet] ${error.name}: ${error.message}`);
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: DEFAULT_COMMITMENT }}>
      <WalletProvider wallets={wallets} onError={onError} autoConnect={autoConnect}>
        <WalletSession>
          <WalletModalProvider>{children}</WalletModalProvider>
        </WalletSession>
      </WalletProvider>
    </ConnectionProvider>
  );
}
