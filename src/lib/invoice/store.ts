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
   * Atomically reserves a transaction for one invoice, first come first served, and returns
   * the id of the invoice that holds it. Used for payments matched by amount alone, so one
   * transfer can never settle two invoices.
   */
  claimSignature(signature: string, invoiceId: string): Promise<string>;
  /**
   * A wallet's invoices, newest first: those it created (as the merchant) and those it
   * paid (as the payer on a verified receipt), up to `limit` of each.
   */
  listByWallet(wallet: string, limit: number): Promise<WalletInvoices>;
  /**
   * Atomically deletes an invoice only if it is still PENDING and was created by
   * `merchantWallet`. A PAID invoice is never deleted: its receipt is the record of a
   * payment that happened on-chain.
   */
  deletePending(id: string, merchantWallet: string): Promise<DeleteInvoiceOutcome>;
}

export type DeleteInvoiceOutcome = "deleted" | "not-found" | "paid" | "not-owner";

export interface WalletInvoices {
  created: PaymentInvoice[];
  paid: PaymentInvoice[];
}

export class InvoiceConflictError extends Error {
  override readonly name = "InvoiceConflictError";
}
