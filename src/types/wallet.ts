import { z } from "zod";
import { VERIFIED_KINDS } from "@/lib/risk/token-class";
import {
  IsoTimestampSchema,
  PercentSchema,
  SolanaAddressSchema,
  U64StringSchema,
  UsdAmountSchema,
} from "./common";

// ── Spendability & Safety ─────────────────────────────────────

export const SAFETY_STATUSES = ["SAFE", "HIGH_SLIPPAGE", "RISKY_ILLIQUID"] as const;
export const SafetyStatusSchema = z.enum(SAFETY_STATUSES);
export type SafetyStatus = z.infer<typeof SafetyStatusSchema>;

/** Which SPL program owns the mint. Tokenized stocks (e.g. xStocks) are Token-2022. */
export const TOKEN_PROGRAMS = ["spl-token", "token-2022"] as const;
export const TokenProgramSchema = z.enum(TOKEN_PROGRAMS);
export type TokenProgram = z.infer<typeof TokenProgramSchema>;

// ── Holdings ──────────────────────────────────────────────────

/** Per-token trading performance from the wallet PnL endpoint. */
export const TokenPnlSchema = z.object({
  realizedUsd: z.number(),
  /** Null when the token has no open position or no price. */
  unrealizedUsd: z.number().nullable(),
  avgBuyPriceUsd: z.number().nonnegative().nullable(),
  totalBuyUsd: z.number().nonnegative(),
  totalSellUsd: z.number().nonnegative(),
});
export type TokenPnl = z.infer<typeof TokenPnlSchema>;

/**
 * One fungible token position in a wallet.
 * Market fields are nullable: long-tail tokens often have no price or pool data,
 * and we must represent "unknown" honestly rather than as 0.
 */
export const TokenHoldingSchema = z.object({
  mint: SolanaAddressSchema,
  symbol: z.string().min(1).max(64),
  name: z.string().max(128),
  logoUrl: z.url({ protocol: /^https$/ }).nullable(),
  /** SPL mint decimals (u8). */
  decimals: z.number().int().min(0).max(255),
  /** Null when the mint owner could not be read from RPC; checkout re-resolves on-chain. */
  tokenProgram: TokenProgramSchema.nullable(),
  /** Raw on-chain balance in base units. */
  balanceRaw: U64StringSchema,
  /** balanceRaw / 10^decimals — display only, never use for transaction math. */
  balanceUi: z.number().nonnegative(),
  priceUsd: UsdAmountSchema.nullable(),
  valueUsd: UsdAmountSchema.nullable(),
  /** 24h price change in percent (e.g. -12.5 means -12.5%). */
  priceChange24h: z.number().nullable(),
  /** USD reserve of the deepest liquidity pool for this token. */
  poolReserveUsd: UsdAmountSchema.nullable(),
  /** Share of supply held by the top 10 holders, in percent. */
  top10HolderPct: PercentSchema.nullable(),
  isTokenizedStock: z.boolean(),
  /**
   * Set when the mint is an official token (SOL, USDC, wrapped BTC/ETH, …), matched by
   * address. Optional so reports saved before it existed still parse.
   */
  verifiedKind: z.enum(VERIFIED_KINDS).nullable().optional(),
  safetyStatus: SafetyStatusSchema,
  safetyReasons: z.array(z.string()),
  /** Null when the wallet has no recorded trades for this token. */
  pnl: TokenPnlSchema.nullable(),
});
export type TokenHolding = z.infer<typeof TokenHoldingSchema>;

// ── Audit report ──────────────────────────────────────────────

export const LOSS_SEVERITIES = ["low", "medium", "high"] as const;
export const LossSeveritySchema = z.enum(LOSS_SEVERITIES);
export type LossSeverity = z.infer<typeof LossSeveritySchema>;

export const TokenLossExplanationSchema = z.object({
  symbol: z.string().min(1).max(64),
  /** Total (realized + unrealized) PnL for the token, when known. */
  lossUsd: z.number().nullable(),
  headline: z.string().min(1).max(160),
  reason: z.string().min(1).max(2000),
  severity: LossSeveritySchema,
});
export type TokenLossExplanation = z.infer<typeof TokenLossExplanationSchema>;

export const DIAGNOSIS_SOURCES = ["ai", "rules"] as const;
export const DiagnosisSourceSchema = z.enum(DIAGNOSIS_SOURCES);
export type DiagnosisSource = z.infer<typeof DiagnosisSourceSchema>;

export const WalletAuditReportSchema = z.object({
  walletAddress: SolanaAddressSchema,
  totalValueUsd: UsdAmountSchema,
  /** Null when the PnL endpoint has no history for this wallet. */
  realizedPnlUsd: z.number().nullable(),
  unrealizedPnlUsd: z.number().nullable(),
  holdings: z.array(TokenHoldingSchema),
  aiDiagnosisSummary: z.string(),
  /** "ai" when an LLM wrote the narrative; "rules" for the deterministic fallback. */
  diagnosisSource: DiagnosisSourceSchema,
  /**
   * Keyed by token mint address. May include tokens no longer held
   * (realized losses on positions that were sold).
   */
  tokenLossExplanations: z.record(SolanaAddressSchema, TokenLossExplanationSchema),
  /** Data that could not be fetched; the report is partial where these apply. */
  warnings: z.array(z.string()),
  timestamp: IsoTimestampSchema,
});
export type WalletAuditReport = z.infer<typeof WalletAuditReportSchema>;

// ── API contracts ─────────────────────────────────────────────

/** GET /api/wallet/audit?address=<wallet> */
export const WalletAuditQuerySchema = z.object({
  address: SolanaAddressSchema,
});
export type WalletAuditQuery = z.infer<typeof WalletAuditQuerySchema>;
