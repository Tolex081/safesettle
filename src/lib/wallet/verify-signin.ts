import "server-only";
import { createPublicKey, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { SolanaAddressSchema } from "@/types/common";
import { isSignInCurrent, parseSignInMessage } from "./signin";

/** DER header of an Ed25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it. */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export const SignInProofSchema = z.object({
  address: SolanaAddressSchema,
  message: z.string().min(1).max(1_000),
  signature: z.string().min(1).max(200),
});

/**
 * Checks a sign-in proof from the browser and returns the wallet it proves, or null.
 * The message must be our sign-in format, for this wallet and this site, still current,
 * and signed by the wallet's own key (a Solana address is its Ed25519 public key).
 */
export function verifySignInProof(proof: unknown, host: string | null): string | null {
  const parsed = SignInProofSchema.safeParse(proof);
  if (!parsed.success) return null;
  const { address, message, signature } = parsed.data;

  const fields = parseSignInMessage(message);
  if (!fields || fields.address !== address || !isSignInCurrent(fields)) return null;
  if (host && fields.domain !== host) return null;

  const signatureBytes = Buffer.from(signature, "base64");
  if (signatureBytes.length !== 64) return null;
  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, new PublicKey(address).toBuffer()]),
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(message, "utf8"), key, signatureBytes) ? address : null;
  } catch {
    return null;
  }
}

/** The host the browser used, as it appears in the sign-in message's domain line. */
export function requestHost(request: Request): string | null {
  return request.headers.get("x-forwarded-host") ?? request.headers.get("host");
}
