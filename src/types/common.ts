import { z } from "zod";

/** Base58 alphabet (no 0, O, I, l). Solana public keys are 32 bytes → 32–44 chars. */
export const BASE58_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Transaction signatures are 64 bytes → 64–88 base58 chars. */
export const BASE58_SIGNATURE_REGEX = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

const U64_MAX = 18_446_744_073_709_551_615n;

/**
 * A Solana address string. Format-checked only — use `isValidSolanaAddress`
 * from `@/lib/solana/address` when you also need a real `PublicKey` decode.
 */
export const SolanaAddressSchema = z
  .string()
  .trim()
  .regex(BASE58_ADDRESS_REGEX, { error: "Invalid Solana address" });
export type SolanaAddress = z.infer<typeof SolanaAddressSchema>;

export const TransactionSignatureSchema = z
  .string()
  .regex(BASE58_SIGNATURE_REGEX, { error: "Invalid transaction signature" });
export type TransactionSignature = z.infer<typeof TransactionSignatureSchema>;

/**
 * An on-chain u64 amount in base units, as a decimal string.
 * Never a JS number: token supplies routinely exceed Number.MAX_SAFE_INTEGER.
 */
export const U64StringSchema = z
  .string()
  .regex(/^(0|[1-9]\d*)$/, { error: "Expected a non-negative integer string" })
  .refine((v) => BigInt(v) <= U64_MAX, { error: "Value exceeds u64 range" });
export type U64String = z.infer<typeof U64StringSchema>;

/** ISO-8601 UTC timestamp, e.g. 2026-12-03T10:15:00.000Z */
export const IsoTimestampSchema = z.iso.datetime();
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;

/** Percentage in the closed range [0, 100]. */
export const PercentSchema = z.number().min(0).max(100);

/** Finite, non-negative USD figure. (Zod 4 rejects ±Infinity by default.) */
export const UsdAmountSchema = z.number().nonnegative();
