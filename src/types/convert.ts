import { z } from "zod";
import { SolanaAddressSchema, U64StringSchema } from "./common";
import { JupiterQuoteResponseSchema, SlippageBpsSchema } from "./swap";
import { SafetyStatusSchema } from "./wallet";

// ── Convert to Safe USDC ──────────────────────────────────────
// The audit's exit: a wallet sells a token it holds for USDC that lands in its own USDC
// account. ExactIn (sell exactly this much), unlike checkout's ExactOut (deliver exactly
// the invoice amount). Risky tokens may be sold, since leaving them is the point, but
// only after the owner confirms the risk, and never past the price-impact cap.

export const CONVERT_SLIPPAGE_OPTIONS_BPS = [50, 100, 300, 500] as const;
export const CONVERT_DEFAULT_SLIPPAGE_BPS = 100;
/** A quote moving the price more than this is refused: sell a smaller amount. */
export const MAX_CONVERT_PRICE_IMPACT_PCT = 15;

const PositiveU64Schema = U64StringSchema.refine((v) => v !== "0", { error: "Amount must be greater than zero" });

/** POST /api/convert/quote */
export const ConvertQuoteRequestSchema = z.object({
  owner: SolanaAddressSchema,
  inputMint: SolanaAddressSchema,
  /** Exact amount to sell, in the token's base units. */
  amountRaw: PositiveU64Schema,
  slippageBps: SlippageBpsSchema.default(CONVERT_DEFAULT_SLIPPAGE_BPS),
});
export type ConvertQuoteRequest = z.input<typeof ConvertQuoteRequestSchema>;
export type ParsedConvertQuoteRequest = z.output<typeof ConvertQuoteRequestSchema>;

export const ConvertQuoteResultSchema = z.object({
  inputMint: SolanaAddressSchema,
  inputAmountRaw: U64StringSchema,
  /** USDC out at the quoted price, in base units. */
  expectedUsdcRaw: U64StringSchema,
  /** USDC out at worst within the slippage limit, in base units. */
  minUsdcRaw: U64StringSchema,
  /** Price impact in percent (quote.priceImpactPct × 100). */
  priceImpactPct: z.number(),
  safetyStatus: SafetyStatusSchema,
  safetyReasons: z.array(z.string()),
  quote: JupiterQuoteResponseSchema,
});
export type ConvertQuoteResult = z.infer<typeof ConvertQuoteResultSchema>;

/** POST /api/convert/build */
export const ConvertBuildRequestSchema = z.object({
  owner: SolanaAddressSchema,
  quote: JupiterQuoteResponseSchema,
  /** Required unless the token scores SAFE on the live quote; the server re-scores. */
  acceptRisk: z.boolean().default(false),
});
export type ConvertBuildRequest = z.input<typeof ConvertBuildRequestSchema>;
export type ParsedConvertBuildRequest = z.output<typeof ConvertBuildRequestSchema>;

export const ConvertBuildResultSchema = z.object({
  /** Base64 VersionedTransaction for the owner's wallet to sign and send. */
  swapTransactionBase64: z.string().min(1),
  recentBlockhash: z.string().min(1),
  lastValidBlockHeight: z.number().int().nonnegative(),
  /** Whether the transaction opens the owner's USDC account first. */
  createsUsdcAccount: z.boolean(),
});
export type ConvertBuildResult = z.infer<typeof ConvertBuildResultSchema>;
