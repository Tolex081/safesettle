import { PublicKey } from "@solana/web3.js";
import { BASE58_ADDRESS_REGEX } from "@/types/common";

/** Format check plus a real 32-byte base58 decode. */
export function isValidSolanaAddress(value: string): boolean {
  if (!BASE58_ADDRESS_REGEX.test(value)) return false;
  try {
    return new PublicKey(value).toBytes().length === 32;
  } catch {
    return false;
  }
}

/** True for keys that a wallet can sign for (on the ed25519 curve), false for PDAs. */
export function isOnCurveAddress(value: string): boolean {
  return isValidSolanaAddress(value) && PublicKey.isOnCurve(new PublicKey(value).toBytes());
}

export function toPublicKey(value: string | PublicKey): PublicKey {
  return typeof value === "string" ? new PublicKey(value) : value;
}

export function shortenAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}
