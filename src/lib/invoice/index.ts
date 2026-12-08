import "server-only";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileInvoiceStore } from "./file-store";
import { RedisInvoiceStore, redisConfigFromEnv } from "./redis-store";
import type { InvoiceStore } from "./store";

export { InvoiceConflictError, type InvoiceStore } from "./store";

const globalForStore = globalThis as typeof globalThis & { __safesettleInvoiceStore?: InvoiceStore };

function createStore(): InvoiceStore {
  const redis = redisConfigFromEnv();
  if (redis) return new RedisInvoiceStore(redis.url, redis.token);
  // Vercel's project directory is read-only; /tmp is writable but per-instance and
  // ephemeral, so invoices there can vanish. Configure Redis for real deployments.
  const root = process.env.VERCEL ? tmpdir() : process.cwd();
  return new FileInvoiceStore(path.join(root, ".data", "invoices"));
}

/**
 * Process-wide store singleton. Kept on `globalThis` so every route bundle (and dev
 * hot reloads) share one instance and therefore one set of per-invoice locks.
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
