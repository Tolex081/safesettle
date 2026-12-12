/**
 * "Sign in with Solana" message, shared by the browser (which asks the wallet to sign it)
 * and the server (which checks it before showing a wallet's private history).
 *
 * Signing it is free and sends no transaction. It proves the person holds the wallet,
 * which a bare connection does not: Phantom reconnects trusted sites silently.
 * Format after EIP-4361 / the Solana sign-in spec, so wallets display it cleanly.
 */

/** How long a sign-in proves ownership for. The wallet session itself ends sooner when idle. */
export const SIGN_IN_TTL_MS = 24 * 60 * 60 * 1000;

export interface SignInFields {
  domain: string;
  address: string;
  issuedAt: string;
  expirationTime: string;
}

/** A signed sign-in message: what the browser keeps and sends to the server. */
export interface SignInProof {
  address: string;
  message: string;
  /** Base64 ed25519 signature of the UTF-8 message. */
  signature: string;
}

const STATEMENT = "Sign in to SafeSettle. This is free: it only proves you own this wallet and sends no transaction.";

export function buildSignInMessage({ domain, address, issuedAt, expirationTime }: SignInFields): string {
  return [
    `${domain} wants you to sign in with your Solana account:`,
    address,
    "",
    STATEMENT,
    "",
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join("\n");
}

export function newSignInFields(domain: string, address: string, now = Date.now()): SignInFields {
  return {
    domain,
    address,
    issuedAt: new Date(now).toISOString(),
    expirationTime: new Date(now + SIGN_IN_TTL_MS).toISOString(),
  };
}

/** Reads a message back into its fields; null unless it is exactly our format. */
export function parseSignInMessage(message: string): SignInFields | null {
  const lines = message.split("\n");
  const head = /^(.+) wants you to sign in with your Solana account:$/.exec(lines[0] ?? "");
  const issued = /^Issued At: (.+)$/.exec(lines[5] ?? "");
  const expires = /^Expiration Time: (.+)$/.exec(lines[6] ?? "");
  if (!head?.[1] || !issued?.[1] || !expires?.[1] || lines.length !== 7) return null;
  const fields: SignInFields = {
    domain: head[1],
    address: lines[1] ?? "",
    issuedAt: issued[1],
    expirationTime: expires[1],
  };
  return buildSignInMessage(fields) === message ? fields : null;
}

/** Still within its validity window (issued no later than now, not yet expired). */
export function isSignInCurrent(fields: SignInFields, now = Date.now()): boolean {
  const issued = Date.parse(fields.issuedAt);
  const expires = Date.parse(fields.expirationTime);
  return (
    Number.isFinite(issued) &&
    Number.isFinite(expires) &&
    issued <= now + 60_000 &&
    expires > now &&
    expires - issued <= SIGN_IN_TTL_MS
  );
}
