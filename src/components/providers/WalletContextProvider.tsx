"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import type { WalletError } from "@solana/wallet-adapter-base";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { DEFAULT_COMMITMENT } from "@/lib/solana/constants";
import { getRpcEndpoint } from "@/lib/solana/connection";

import "@solana/wallet-adapter-react-ui/styles.css";

/**
 * Wallet support:
 *  - Wallet Standard wallets (Backpack, Phantom, Solflare, Glow, OKX, …) are
 *    discovered automatically by WalletProvider — no adapter needed.
 *  - Phantom and Solflare legacy adapters are added as fallbacks (Solflare's also
 *    enables its web/QR flow when the extension isn't installed). When the Standard
 *    version of the same wallet is present, WalletProvider prefers it and dedupes.
 */
export function WalletContextProvider({ children }: { children: ReactNode }) {
  const endpoint = useMemo(() => getRpcEndpoint(), []);
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);

  const onError = useCallback((error: WalletError) => {
    console.error(`[wallet] ${error.name}: ${error.message}`);
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: DEFAULT_COMMITMENT }}>
      <WalletProvider wallets={wallets} onError={onError} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
