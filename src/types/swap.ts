import { z } from "zod";
import { LiquidityCheckSchema } from "@/lib/risk/liquidity";
import { SolanaAddressSchema, U64StringSchema } from "./common";
import { InvoiceIdSchema } from "./invoice";
import { SafetyStatusSchema } from "./wallet";

// ── Jupiter Swap API v1 contracts ─────────────────────────────
// Objects are "loose": unknown fields are preserved, because the quote must be
// sent back to /swap byte-for-byte as Jupiter returned it.

export const SWAP_MODES = ["ExactIn", "ExactOut"] as const;
export const SwapModeSchema = z.enum(SWAP_MODES);
export type SwapMode = z.infer<typeof SwapModeSchema>;

export const JupiterRoutePlanStepSchema = z.looseObject({
  swapInfo: z.looseObject({
    ammKey: SolanaAddressSchema,
    label: z.string().optional(),
    inputMint: SolanaAddressSchema,
    outputMint: SolanaAddressSchema,
    inAmount: U64StringSchema,
    outAmount: U64StringSchema,
  }),
  percent: z.number().nullable().optional(),
  /** Live API returns `"bps": null` on single-route plans (verified 2026-12-03). */
  bps: z.number().nullable().optional(),
});
export type JupiterRoutePlanStep = z.infer<typeof JupiterRoutePlanStepSchema>;

export const JupiterQuoteResponseSchema = z.looseObject({
  inputMint: SolanaAddressSchema,
  inAmount: U64StringSchema,
  outputMint: SolanaAddressSchema,
  outAmount: U64StringSchema,
  /** ExactOut: the max input that may be spent after slippage. */
  otherAmountThreshold: U64StringSchema,
  swapMode: SwapModeSchema,
  slippageBps: z.number().int().nonnegative(),
  /** Decimal string, e.g. "0.0012" (fraction, not percent). */
  priceImpactPct: z.string(),
  routePlan: z.array(JupiterRoutePlanStepSchema).min(1),
  contextSlot: z.number().optional(),
});
export type JupiterQuoteResponse = z.infer<typeof JupiterQuoteResponseSchema>;

export const JUPITER_PRIORITY_LEVELS = ["medium", "high", "veryHigh"] as const;
export type JupiterPriorityLevel = (typeof JUPITER_PRIORITY_LEVELS)[number];

/**
 * Body of POST {JUPITER_BASE}/swap and /swap-instructions — built server-side only.
 * Fields verified against the live API and developers.jup.ag docs on 2026-12-03.
 */
export interface JupiterSwapRequest {
  userPublicKey: string;
  quoteResponse: JupiterQuoteResponse;
  /** Merchant's USDC ATA: output lands here, not in the payer's wallet. Must already exist. */
  destinationTokenAccount: string;
  wrapAndUnwrapSol: boolean;
  /** Jupiter simulates the swap to size the compute unit limit. */
  dynamicComputeUnitLimit: boolean;
  prioritizationFeeLamports?:
    | number
    | { priorityLevelWithMaxLamports: { maxLamports: number; priorityLevel: JupiterPriorityLevel; global?: boolean } };
}

/** One serialized instruction from /swap-instructions. `data` is base64. */
export const JupiterInstructionSchema = z.looseObject({
  programId: SolanaAddressSchema,
  accounts: z.array(
    z.looseObject({
      pubkey: SolanaAddressSchema,
      isSigner: z.boolean(),
      isWritable: z.boolean(),
    }),
  ),
  data: z.string(),
});
export type JupiterInstruction = z.infer<typeof JupiterInstructionSchema>;

/** POST {JUPITER_BASE}/swap-instructions — the pieces of /swap, for composing our own transaction. */
export const JupiterSwapInstructionsResponseSchema = z.looseObject({
  tokenLedgerInstruction: JupiterInstructionSchema.nullable().optional(),
  computeBudgetInstructions: z.array(JupiterInstructionSchema),
  setupInstructions: z.array(JupiterInstructionSchema),
  swapInstruction: JupiterInstructionSchema,
  cleanupInstruction: JupiterInstructionSchema.nullable().optional(),
  otherInstructions: z.array(JupiterInstructionSchema).optional(),
  addressLookupTableAddresses: z.array(SolanaAddressSchema),
  /** Total priority fee Jupiter priced in, in lamports. */
  prioritizationFeeLamports: z.number().nonnegative().optional(),
  /** From Jupiter's simulation when dynamicComputeUnitLimit is on. */
  computeUnitLimit: z.number().int().positive().optional(),
  simulationError: z.unknown().optional(),
});
export type JupiterSwapInstructionsResponse = z.infer<typeof JupiterSwapInstructionsResponseSchema>;

export const JupiterSwapResponseSchema = z.looseObject({
  /** Base64-encoded unsigned VersionedTransaction. */
  swapTransaction: z.string().min(1),
  lastValidBlockHeight: z.number().int().nonnegative(),
  prioritizationFeeLamports: z.number().optional(),
});
export type JupiterSwapResponse = z.infer<typeof JupiterSwapResponseSchema>;

/** Jupiter error body, e.g. `{ "error": "...", "errorCode": "COULD_NOT_FIND_ANY_ROUTE" }`. */
export const JupiterErrorBodySchema = z.looseObject({
  error: z.string().optional(),
  errorCode: z.string().optional(),
  message: z.string().optional(),
});

// ── SafeSettle API contracts ──────────────────────────────────

export const DEFAULT_SLIPPAGE_BPS = 50;
export const MAX_SLIPPAGE_BPS = 1_000;

export const SlippageBpsSchema = z.number().int().min(1).max(MAX_SLIPPAGE_BPS);

/**
 * How an invoice gets paid:
 *  - "swap":   Jupiter ExactOut swap from `inputMint` straight into the merchant's USDC ATA.
 *  - "direct": the payer already holds USDC — a plain TransferChecked, no swap.
 */
export const SETTLEMENT_KINDS = ["swap", "direct"] as const;
export type SettlementKind = (typeof SETTLEMENT_KINDS)[number];

/** POST /api/swap/quote — ExactOut quote for paying an invoice with `inputMint`. */
export const SwapQuoteRequestSchema = z.object({
  invoiceId: InvoiceIdSchema,
  payerWallet: SolanaAddressSchema,
  inputMint: SolanaAddressSchema,
  slippageBps: SlippageBpsSchema.default(DEFAULT_SLIPPAGE_BPS),
});
export type SwapQuoteRequest = z.input<typeof SwapQuoteRequestSchema>;
export type ParsedSwapQuoteRequest = z.output<typeof SwapQuoteRequestSchema>;

const quoteResultBase = {
  invoiceId: InvoiceIdSchema,
  inputMint: SolanaAddressSchema,
  /** Expected input spend in base units. */
  inputAmountRaw: U64StringSchema,
  /** Worst-case input spend after slippage. Equals inputAmountRaw for direct USDC. */
  maxInputAmountRaw: U64StringSchema,
  /** Price impact in percent (quote.priceImpactPct × 100); 0 for direct USDC. */
  priceImpactPct: z.number(),
  safetyStatus: SafetyStatusSchema,
  safetyReasons: z.array(z.string()),
  /** GeckoTerminal pool check (depth against the floor, price spread); null when not run. */
  liquidity: LiquidityCheckSchema.nullable().optional(),
};

export const SwapQuoteResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("swap"), ...quoteResultBase, quote: JupiterQuoteResponseSchema }),
  z.object({ kind: z.literal("direct"), ...quoteResultBase }),
]);
export type SwapQuoteResult = z.infer<typeof SwapQuoteResultSchema>;

const buildRequestBase = {
  invoiceId: InvoiceIdSchema,
  payerWallet: SolanaAddressSchema,
};

/** POST /api/swap/build — turn an accepted quote into an unsigned transaction. */
export const SwapBuildRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("swap"),
    ...buildRequestBase,
    quote: JupiterQuoteResponseSchema,
    /** Required when the input token scores HIGH_SLIPPAGE; the server re-scores and enforces it. */
    acceptHighSlippage: z.boolean().default(false),
  }),
  z.object({ kind: z.literal("direct"), ...buildRequestBase }),
]);
export type SwapBuildRequest = z.input<typeof SwapBuildRequestSchema>;
export type ParsedSwapBuildRequest = z.output<typeof SwapBuildRequestSchema>;

export const SwapBuildResultSchema = z.object({
  invoiceId: InvoiceIdSchema,
  kind: z.enum(SETTLEMENT_KINDS),
  /** Base64 VersionedTransaction for the payer's wallet to sign and send. */
  swapTransactionBase64: z.string().min(1),
  /** The blockhash baked into the transaction, for client-side confirmation. */
  recentBlockhash: z.string().min(1),
  lastValidBlockHeight: z.number().int().nonnegative(),
  /** Whether the transaction creates the merchant's USDC account first. */
  createsMerchantAta: z.boolean(),
});
export type SwapBuildResult = z.infer<typeof SwapBuildResultSchema>;
