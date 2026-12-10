/**
 * Wallet session expiry.
 *
 * The wallet adapter remembers the last wallet forever, and Phantom silently reconnects
 * any site it trusts, so without this a wallet stays connected days after its last use.
 * Like a banking or exchange login, SafeSettle keeps the connection only while it is in
 * use: it ends after IDLE_TIMEOUT_MS without activity, whether the tab stayed open or was
 * closed. Reconnecting is one click on "Connect".
 */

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
