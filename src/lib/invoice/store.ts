import "server-only";
import type { PaymentInvoice, PaymentReceipt } from "@/types/invoice";

/**
 * Persistence boundary for invoices. Route handlers depend only on this interface,
 * so the JSON-file store can be swapped for Postgres/Redis/KV without touching them.
 */
export interface InvoiceStore {
  /** Fails with `InvoiceConflictError` if the id is already taken. */
  create(invoice: PaymentInvoice): Promise<void>;
  get(id: string): Promise<PaymentInvoice | null>;
  /**
   * Atomically flips PENDING → PAID. Returns the stored invoice afterwards.
   * If it is already PAID (by this or another signature), returns it unchanged —
   * callers compare `settlementSignature` to tell the two apart.
   */
  markPaid(id: string, settlementSignature: string, receipt: PaymentReceipt | null): Promise<PaymentInvoice | null>;
  /**
   * A wallet's invoices, newest first: those it created (as the merchant) and those it
   * paid (as the payer on a verified receipt), up to `limit` of each.
   */
  listByWallet(wallet: string, limit: number): Promise<WalletInvoices>;
}

export interface WalletInvoices {
  created: PaymentInvoice[];
  paid: PaymentInvoice[];
}

export class InvoiceConflictError extends Error {
  override readonly name = "InvoiceConflictError";
}
