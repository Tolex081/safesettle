/**
 * Wallet session expiry.
 *
 * The wallet adapter remembers the last wallet forever, and Phantom silently reconnects
 * any site it trusts, so without this a wallet stays connected days after its last use.
 * Like a banking or exchange login, SafeSettle keeps the connection only while it is in
 * use: it ends after IDLE_TIMEOUT_MS without activity, whether the tab stayed open or was
 * closed. Reconnecting is one click on "Connect".
 */

import { isSignInCurrent, parseSignInMessage, type SignInProof } from "./signin";

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

const STORAGE_KEY = "safesettle:wallet-last-active";

function read(): number | null {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Records activity now, which keeps the session alive for another IDLE_TIMEOUT_MS. */
export function markWalletActive(now = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(now));
  } catch {
    // Storage blocked (private mode): the session then simply never auto-reconnects.
  }
}

/** True while the last recorded activity is within IDLE_TIMEOUT_MS. */
export function isWalletSessionFresh(now = Date.now()): boolean {
  const last = read();
  return last !== null && now - last < IDLE_TIMEOUT_MS;
}

// ── Sign-in proof ─────────────────────────────────────────────

const SIGN_IN_KEY = "safesettle:wallet-sign-in";

/** The stored sign-in for this wallet, if it is still current. */
export function readSignIn(address: string): SignInProof | null {
  try {
    const raw = localStorage.getItem(SIGN_IN_KEY);
    if (!raw) return null;
    const proof = JSON.parse(raw) as Partial<SignInProof>;
    if (typeof proof.message !== "string" || typeof proof.signature !== "string" || proof.address !== address) return null;
    const fields = parseSignInMessage(proof.message);
    if (!fields || fields.address !== address || !isSignInCurrent(fields)) return null;
    return { address, message: proof.message, signature: proof.signature };
  } catch {
    return null;
  }
}

export function saveSignIn(proof: SignInProof): void {
  try {
    localStorage.setItem(SIGN_IN_KEY, JSON.stringify(proof));
  } catch {
    // Storage blocked: the sign-in lasts for this page only.
  }
}

export function clearSignIn(): void {
  try {
    localStorage.removeItem(SIGN_IN_KEY);
  } catch {
    // Nothing stored.
  }
}
