import { z } from "zod";
import { SolanaAddressSchema, U64StringSchema, UsdAmountSchema } from "./common";
import { SafetyStatusSchema, TokenProgramSchema } from "./wallet";

/**
 * A token the payer could spend at checkout. Lighter than `TokenHolding`: balances come
 * straight from Solana RPC (no paid CoinGecko wallet endpoint), and market data is
 * best-effort. `safetyStatus` is null when no market data was available — the
 * authoritative safety check always runs again on the live quote.
 */
export const CheckoutTokenSchema = z.object({
  mint: SolanaAddressSchema,
  symbol: z.string().min(1).max(64),
  name: z.string().max(128),
  logoUrl: z.url({ protocol: /^https$/ }).nullable(),
  decimals: z.number().int().min(0).max(255),
  tokenProgram: TokenProgramSchema,
  /** Native SOL is listed under the wrapped-SOL mint; Jupiter wraps it in the swap. */
  isNativeSol: z.boolean(),
  isUsdc: z.boolean(),
  /** Spendable balance in base units (the ATA only — Jupiter does not draw from other accounts). */
  balanceRaw: U64StringSchema,
  balanceUi: z.number().nonnegative(),
  priceUsd: UsdAmountSchema.nullable(),
  valueUsd: UsdAmountSchema.nullable(),
  /** USD reserve of the deepest pool (CoinGecko); null when unknown. Ranks Smart Pay picks. */
  poolReserveUsd: UsdAmountSchema.nullable(),
  /** 24h price change of the deepest pool, in percent; null when unknown. */
  priceChange24h: z.number().nullable(),
  /** xStocks, Ondo Global Markets and other tokenized equities. */
  isTokenizedStock: z.boolean(),
  safetyStatus: SafetyStatusSchema.nullable(),
  safetyReasons: z.array(z.string()),
});
export type CheckoutToken = z.infer<typeof CheckoutTokenSchema>;

/** GET /api/checkout/holdings?wallet=<payer> */
export const CheckoutHoldingsQuerySchema = z.object({
  wallet: SolanaAddressSchema,
  /** A mint to load ahead of the rest (the convert page's token), so caps never hide it. */
  mint: SolanaAddressSchema.optional(),
  /** "1": list the whole SOL balance, not just what is spendable after the fee reserve. */
  full: z.literal("1").optional(),
});

export const CheckoutHoldingsResultSchema = z.object({
  wallet: SolanaAddressSchema,
  tokens: z.array(CheckoutTokenSchema),
  /** Partial-data notes (e.g. "market data unavailable"). */
  warnings: z.array(z.string()),
});
export type CheckoutHoldingsResult = z.infer<typeof CheckoutHoldingsResultSchema>;
