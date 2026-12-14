import { z } from "zod";
import {
  IsoTimestampSchema,
  PercentSchema,
  SolanaAddressSchema,
  TransactionSignatureSchema,
  UsdAmountSchema,
} from "./common";
import { DISPLAY_CURRENCIES, FIAT_AMOUNT_REGEX } from "@/lib/fx/currencies";
import { RATE_SOURCES } from "./fx";
import { SafetyStatusSchema } from "./wallet";

/** USDC has 6 decimals; amounts beyond that cannot be settled exactly. */
export const USDC_AMOUNT_REGEX = /^(0|[1-9]\d{0,11})(\.\d{1,6})?$/;

/**
 * A USDC amount as a decimal string ("25", "19.99", "0.000001").
 * Strings, not numbers, so the value converts to base units without float error.
 * Upper bound: < 1 trillion USDC.
 */
export const UsdcAmountSchema = z
  .string()
  .trim()
  .regex(USDC_AMOUNT_REGEX, { error: "Amount must be a positive number with at most 6 decimals" })
  .refine((v) => /[1-9]/.test(v), { error: "Amount must be greater than zero" });
export type UsdcAmount = z.infer<typeof UsdcAmountSchema>;

/** URL-safe invoice id (e.g. a UUID or nanoid). */
export const InvoiceIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/, { error: "Invalid invoice id" });
export type InvoiceId = z.infer<typeof InvoiceIdSchema>;

/** SPL Memo program accepts up to ~566 bytes; keep invoices well under. */
export const INVOICE_MEMO_MAX_LENGTH = 140;

export const INVOICE_STATUSES = ["PENDING", "PAID"] as const;
export const InvoiceStatusSchema = z.enum(INVOICE_STATUSES);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

/**
 * What the payment looked like, read from the settling transaction when it was verified.
 * Amounts are exact decimal strings; the USD figure is CoinGecko's price at verification.
 */
export const PAYMENT_SAFETY_SOURCES = ["market-data", "base-asset", "quote-only", "direct"] as const;

/**
 * How safe the token the payer spent was, kept on the receipt. "checkout": captured by the
 * server from the live quote it built the payment on. "verification": the quote was not on
 * record (paid elsewhere, or the record expired), so CoinGecko data was read when the payment
 * was verified, without a price impact. No arrays: the Redis store round-trips receipts
 * through Lua's cjson, which turns an empty array into an object.
 */
export const PaymentSafetySnapshotSchema = z.object({
  basis: z.enum(["checkout", "verification"]),
  status: SafetyStatusSchema,
  source: z.enum(PAYMENT_SAFETY_SOURCES),
  /** The main reason behind the rating; null when every check passed. */
  topReason: z.string().max(300).nullable(),
  /** Jupiter's quoted price impact, in percent; 0 for a direct USDC transfer. */
  priceImpactPct: z.number().nonnegative().nullable(),
  priceUsd: UsdAmountSchema.nullable(),
  poolReserveUsd: UsdAmountSchema.nullable(),
  top10HolderPct: PercentSchema.nullable(),
  isTokenizedStock: z.boolean(),
  checkedAt: IsoTimestampSchema,
});
export type PaymentSafetySnapshot = z.infer<typeof PaymentSafetySnapshotSchema>;

export const PaymentReceiptSchema = z.object({
  payerWallet: SolanaAddressSchema,
  /** The token the payer spent; null if it could not be read from the transaction. */
  paidWith: z
    .object({ mint: SolanaAddressSchema, symbol: z.string().min(1).max(64), amount: z.string().max(48) })
    .nullable(),
  /** USD value of `paidWith` when the payment was verified; null without a price. */
  paidWithUsd: z.number().nonnegative().nullable(),
  usdcDelivered: z.string().max(48),
  networkFeeSol: z.string().max(24),
  /** Block time of the transaction; null if the node did not report one. */
  paidAt: IsoTimestampSchema.nullable(),
  verifiedAt: IsoTimestampSchema,
  /** Safety of the token spent; absent on receipts written before snapshots were added. */
  safety: PaymentSafetySnapshotSchema.nullable().optional(),
});
export type PaymentReceipt = z.infer<typeof PaymentReceiptSchema>;

/** A price in a display currency, as entered by the merchant ("15000", "49.99"). */
export const FiatAmountSchema = z
  .string()
  .trim()
  .regex(FIAT_AMOUNT_REGEX, { error: "Price must be a positive number with at most 2 decimals" })
  .refine((v) => /[1-9]/.test(v), { error: "Price must be greater than zero" });

/**
 * How an invoice priced in another currency became its USDC amount. The rate is locked
 * when the invoice is created; `amountUsdc` stays the only figure a payment is checked
 * against. Absent on invoices priced in USDC.
 */
export const InvoicePricingSchema = z.object({
  currency: z.enum(DISPLAY_CURRENCIES),
  amount: FiatAmountSchema,
  /** Units of `currency` per 1 USDC when the invoice was created. */
  perUsdc: z.number().positive(),
  source: z.enum(RATE_SOURCES),
  lockedAt: IsoTimestampSchema,
});
export type InvoicePricing = z.infer<typeof InvoicePricingSchema>;

export const PaymentInvoiceSchema = z
  .object({
    id: InvoiceIdSchema,
    merchantName: z.string().trim().min(1).max(80),
    merchantWallet: SolanaAddressSchema,
    /** USDC Associated Token Account of merchantWallet — the Jupiter destinationTokenAccount. */
    merchantUsdcAta: SolanaAddressSchema,
    amountUsdc: UsdcAmountSchema,
    /** The merchant's price in another currency, if the invoice was not priced in USDC. */
    pricing: InvoicePricingSchema.nullable().optional(),
    memo: z.string().max(INVOICE_MEMO_MAX_LENGTH).nullable(),
    createdAt: IsoTimestampSchema,
    status: InvoiceStatusSchema,
    /** Signature of the settling transaction; required once PAID. */
    settlementSignature: TransactionSignatureSchema.nullable(),
    /** Set with PAID by payments verified since receipts were added; absent on older invoices. */
    receipt: PaymentReceiptSchema.nullable().optional(),
  })
  .refine((inv) => inv.status !== "PAID" || inv.settlementSignature !== null, {
    error: "A PAID invoice must carry its settlement signature",
    path: ["settlementSignature"],
  });
export type PaymentInvoice = z.infer<typeof PaymentInvoiceSchema>;

// ── API contracts ─────────────────────────────────────────────

/**
 * POST /api/invoice — the server derives merchantUsdcAta, id and timestamps. Exactly one
 * of `amountUsdc` (priced in USDC) or `price` (priced in a display currency, converted to
 * USDC on the server at the current rate) is given.
 */
export const CreateInvoiceRequestSchema = z
  .object({
    merchantName: z.string().trim().min(1).max(80),
    merchantWallet: SolanaAddressSchema,
    amountUsdc: UsdcAmountSchema.optional(),
    price: z.object({ currency: z.enum(DISPLAY_CURRENCIES), amount: FiatAmountSchema }).optional(),
    memo: z.string().trim().max(INVOICE_MEMO_MAX_LENGTH).optional(),
  })
  .refine((req) => (req.amountUsdc === undefined) !== (req.price === undefined), {
    error: "Give either a USDC amount or a price in another currency",
    path: ["amountUsdc"],
  });
export type CreateInvoiceRequest = z.infer<typeof CreateInvoiceRequestSchema>;

/** GET /api/invoice?id=<invoiceId> */
export const GetInvoiceQuerySchema = z.object({
  id: InvoiceIdSchema,
});
export type GetInvoiceQuery = z.infer<typeof GetInvoiceQuerySchema>;

/** POST /api/invoice/confirm — the server verifies the transaction on-chain before marking PAID. */
export const ConfirmPaymentRequestSchema = z.object({
  invoiceId: InvoiceIdSchema,
  signature: TransactionSignatureSchema,
});
export type ConfirmPaymentRequest = z.infer<typeof ConfirmPaymentRequestSchema>;

export const ConfirmPaymentResultSchema = z.discriminatedUnion("state", [
  /** Verified on-chain; `invoice.status` is PAID. */
  z.object({ state: z.literal("PAID"), invoice: PaymentInvoiceSchema }),
  /** The RPC node does not see the transaction yet; retry shortly. */
  z.object({ state: z.literal("PENDING"), invoice: PaymentInvoiceSchema, reason: z.string() }),
]);
export type ConfirmPaymentResult = z.infer<typeof ConfirmPaymentResultSchema>;

/** POST /api/invoice/detect — looks for a Solana Pay (QR code) payment of the invoice. */
export const DetectPaymentRequestSchema = z.object({
  invoiceId: InvoiceIdSchema,
});
export type DetectPaymentRequest = z.infer<typeof DetectPaymentRequestSchema>;
