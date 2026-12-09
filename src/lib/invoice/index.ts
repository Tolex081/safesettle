import "server-only";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileInvoiceStore } from "./file-store";
import { getSharedRedisCommand, RedisInvoiceStore } from "./redis-store";
import type { InvoiceStore } from "./store";

export { InvoiceConflictError, type InvoiceStore } from "./store";

const globalForStore = globalThis as typeof globalThis & { __safesettleInvoiceStore?: InvoiceStore };

/** Thrown on a serverless host with no Redis configured: invoices would not persist. */
export class InvoiceStoreNotConfiguredError extends Error {
  override readonly name = "InvoiceStoreNotConfiguredError";
  constructor() {
    super(
      "Invoice storage is not configured. Set REDIS_URL (or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN) on this deployment.",
    );
  }
}

function createStore(): InvoiceStore {
  const redis = getSharedRedisCommand();
  if (redis) return new RedisInvoiceStore(redis);
  // Vercel's filesystem is read-only apart from a per-instance, ephemeral /tmp: an
  // invoice written there can 404 on the next request. Fail loudly instead, unless the
  // deployer explicitly accepts that for a throwaway preview.
  if (process.env.VERCEL) {
    if (process.env.ALLOW_EPHEMERAL_INVOICES !== "1") throw new InvoiceStoreNotConfiguredError();
    return new FileInvoiceStore(path.join(tmpdir(), ".data", "invoices"));
  }
  return new FileInvoiceStore(path.join(process.cwd(), ".data", "invoices"));
}

/**
 * Process-wide store singleton. Kept on `globalThis` so every route bundle (and dev
 * hot reloads) share one instance and therefore one set of per-invoice locks.
 * Throws `InvoiceStoreNotConfiguredError` when no persistent store is available.
 */
export function getInvoiceStore(): InvoiceStore {
  globalForStore.__safesettleInvoiceStore ??= createStore();
  return globalForStore.__safesettleInvoiceStore;
}

/** 16-char URL-safe id from 96 random bits — unguessable, so payment links aren't enumerable. */
export function newInvoiceId(): string {
  return randomBytes(12).toString("base64url");
}

/** On-chain memo that binds a payment transaction to one invoice. */
export const INVOICE_MEMO_PREFIX = "safesettle:";

export function invoiceMemo(invoiceId: string): string {
  return `${INVOICE_MEMO_PREFIX}${invoiceId}`;
}
