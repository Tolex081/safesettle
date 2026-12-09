import { z } from "zod";
import { IsoTimestampSchema, PercentSchema, SolanaAddressSchema, UsdAmountSchema } from "./common";
import { DiagnosisSourceSchema, type WalletAuditReport } from "./wallet";

export const WALLET_GRADES = ["A", "B", "C", "D", "F"] as const;
export const WalletGradeSchema = z.enum(WALLET_GRADES);
export type WalletGrade = z.infer<typeof WalletGradeSchema>;

/** URL-safe id of a saved report card (same shape as invoice ids). */
export const ReportIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, { error: "Invalid report id" });

const ChannelSplitSchema = z.object({
  safe: z.number().nonnegative(),
  highSlippage: z.number().nonnegative(),
  risky: z.number().nonnegative(),
});
export type ChannelSplit = z.infer<typeof ChannelSplitSchema>;

/**
 * The public, shareable summary of one audit: written by the server when the audit runs,
 * never accepted from a client, so a shared card always shows what SafeSettle found.
 */
export const ReportSnapshotSchema = z.object({
  id: ReportIdSchema,
  walletAddress: SolanaAddressSchema,
  auditedAt: IsoTimestampSchema,
  /** Null when no holding had a price, so there is nothing to grade. */
  grade: WalletGradeSchema.nullable(),
  /** Weighted share of priced value in risky (full) and slippage (half) tokens. */
  riskSharePct: PercentSchema.nullable(),
  totalValueUsd: UsdAmountSchema,
  realizedPnlUsd: z.number().nullable(),
  unrealizedPnlUsd: z.number().nullable(),
  tokenCount: z.number().int().nonnegative(),
  counts: ChannelSplitSchema,
  valueUsd: ChannelSplitSchema,
  biggestLoss: z
    .object({ symbol: z.string().max(64), lossUsd: z.number(), headline: z.string().max(160) })
    .nullable(),
  riskiest: z
    .object({ symbol: z.string().max(64), valueUsd: UsdAmountSchema.nullable(), reason: z.string().max(300) })
    .nullable(),
  diagnosis: z.string().max(600),
  diagnosisSource: DiagnosisSourceSchema,
});
export type ReportSnapshot = z.infer<typeof ReportSnapshotSchema>;

/** GET /api/wallet/audit returns the report plus the id of its saved card (null if saving failed). */
export type WalletAuditResponse = WalletAuditReport & { shareId: string | null };
