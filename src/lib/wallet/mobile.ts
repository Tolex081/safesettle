import {
  createDefaultAddressSelector,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
  SolanaMobileWalletAdapter,
} from "@solana-mobile/wallet-adapter-mobile";
import type { SolanaNetwork } from "@/lib/env/public";

/**
 * Solana Mobile Wallet Adapter (MWA 2.0) for Android browsers, including the Solana
 * Seeker. On a phone there is no browser extension: the dApp opens a local session to the
 * installed wallet app (Phantom, Solflare, Seed Vault Wallet, …), which asks the person to
 * approve, and on a Seeker the keys stay in the Seed Vault secure element. SafeSettle only
 * receives the public key and signatures; private keys never reach the page or the server.
 *
 * WalletProvider would add a bare adapter on its own; this one carries SafeSettle's name and
 * icon, so the wallet's approval sheet says who is asking, and pins the chain.
 */

/** MWA chain identifiers (solana:mainnet / solana:devnet), from the configured network. */
export function mobileWalletChain(network: SolanaNetwork): "solana:mainnet" | "solana:devnet" {
  return network === "devnet" ? "solana:devnet" : "solana:mainnet";
}

/**
 * MWA works only in a mobile browser on Android, not inside a wallet's in-app browser
 * (an Android WebView), where the wallet injects itself and connects directly.
 */
export function isMobileWalletAdapterSupported(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return /android/i.test(userAgent) && !/; wv\)/i.test(userAgent);
}

/** The adapter for this page, or null where MWA cannot run (desktop, iOS, server). */
export function createMobileWalletAdapter(network: SolanaNetwork): SolanaMobileWalletAdapter | null {
  if (typeof window === "undefined" || !isMobileWalletAdapterSupported(window.navigator.userAgent)) return null;
  return new SolanaMobileWalletAdapter({
    addressSelector: createDefaultAddressSelector(),
    appIdentity: {
      name: "SafeSettle",
      uri: window.location.origin,
      // Relative to `uri`: the app icon Next serves from src/app/icon.svg.
      icon: "icon.svg",
    },
    // Remembers the wallet's authorization, so reconnecting reuses it instead of asking again.
    authorizationResultCache: createDefaultAuthorizationResultCache(),
    chain: mobileWalletChain(network),
    // No MWA wallet installed: points the person to the wallet list on solanamobile.com.
    onWalletNotFound: createDefaultWalletNotFoundHandler(),
  });
}
