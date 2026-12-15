import "server-only";
import { createClient } from "redis";
import { PaymentInvoiceSchema, PaymentReceiptSchema, type PaymentInvoice, type PaymentReceipt } from "@/types/invoice";
import { InvoiceConflictError, type DeleteInvoiceOutcome, type InvoiceStore, type WalletInvoices } from "./store";

/**
 * Invoices in Redis, over either a standard `REDIS_URL` connection or Upstash's REST API.
 *
 * Why: serverless hosts such as Vercel have a read-only, per-instance filesystem, so the
 * JSON-file store cannot persist invoices there. One key per invoice; `SET NX` makes
 * creation atomic and a Lua script makes PENDING → PAID atomic across instances.
 */
const PAID_SCRIPT = `
local v = redis.call('GET', KEYS[1])
if not v then return nil end
local o = cjson.decode(v)
if o.status == 'PAID' then return v end
o.status = 'PAID'
o.settlementSignature = ARGV[1]
if ARGV[2] ~= '' then o.receipt = cjson.decode(ARGV[2]) end
local n = cjson.encode(o)
redis.call('SET', KEYS[1], n)
return n
`;

/**
 * Deletes an invoice only while it is PENDING and owned by ARGV[1], atomically with respect
 * to PAID_SCRIPT, so a payment settling at the same moment either wins (the invoice stays,
 * PAID) or finds the invoice gone.
 */
const DELETE_PENDING_SCRIPT = `
local v = redis.call('GET', KEYS[1])
if not v then return 'not-found' end
local o = cjson.decode(v)
if o.merchantWallet ~= ARGV[1] then return 'not-owner' end
if o.status == 'PAID' then return 'paid' end
redis.call('DEL', KEYS[1])
return 'deleted'
`;

const DELETE_OUTCOMES: readonly DeleteInvoiceOutcome[] = ["deleted", "not-found", "paid", "not-owner"];

/** Runs one Redis command and returns its reply. */
export type RedisCommand = (args: string[]) => Promise<unknown>;

export type RedisConfig = { kind: "url"; url: string } | { kind: "rest"; url: string; token: string };

const REST_TIMEOUT_MS = 8_000;

/** Upstash REST: a JSON array per command, no client dependency. */
function restCommand(url: string, token: string): RedisCommand {
  return async (args) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(REST_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({ error: `non-JSON response (${res.status})` }))) as {
      result?: unknown;
      error?: string;
    };
    if (!res.ok || body.error) throw new Error(`Invoice store request failed: ${body.error ?? res.status}`);
    return body.result ?? null;
  };
}

/** Standard Redis over TCP. One lazily-connected client per server instance, reused across requests. */
function urlCommand(url: string): RedisCommand {
  const client = createClient({ url, socket: { connectTimeout: 10_000 } });
  client.on("error", (error: unknown) => {
    console.warn("[invoice] Redis connection error", error instanceof Error ? error.message : error);
  });
  let connecting: Promise<unknown> | null = null;

  return async (args) => {
    if (!client.isOpen) {
      connecting ??= client.connect().finally(() => {
        connecting = null;
      });
      await connecting;
    }
    return client.sendCommand(args);
  };
}

const globalForRedis = globalThis as typeof globalThis & { __safesettleRedis?: RedisCommand | null };

/**
 * One Redis connection per server instance, shared by the invoice and report stores.
 * Null when no Redis is configured.
 */
export function getSharedRedisCommand(): RedisCommand | null {
  if (globalForRedis.__safesettleRedis === undefined) {
    const config = redisConfigFromEnv();
    globalForRedis.__safesettleRedis = config
      ? config.kind === "url"
        ? urlCommand(config.url)
        : restCommand(config.url, config.token)
      : null;
  }
  return globalForRedis.__safesettleRedis;
}

const INVOICE_KEY_PREFIX = "safesettle:invoice:";
const SIGNATURE_CLAIM_PREFIX = "safesettle:signature-claim:";
/** Bumped when the wallet indexes need rebuilding from the invoices themselves. */
const INDEX_VERSION = "1";
const INDEX_VERSION_KEY = "safesettle:wallet-index-version";
const SCAN_BATCH = 200;

const createdIndex = (wallet: string) => `safesettle:wallet-created:${wallet}`;
const paidIndex = (wallet: string) => `safesettle:wallet-paid:${wallet}`;

function timeOf(iso: string | null | undefined): number {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(ms) ? ms : Date.now();
}

/**
 * Per-wallet indexes, as sorted sets of invoice ids scored by time: one for invoices a
 * wallet created, one for invoices it paid. Invoices saved before the indexes existed are
 * indexed once, by a scan, the first time any history is read.
 */
export class RedisInvoiceStore implements InvoiceStore {
  constructor(private readonly command: RedisCommand) {}

  private key(id: string): string {
    return `${INVOICE_KEY_PREFIX}${id}`;
  }

  private async index(invoice: PaymentInvoice): Promise<void> {
    await this.command(["ZADD", createdIndex(invoice.merchantWallet), String(timeOf(invoice.createdAt)), invoice.id]);
    const payer = invoice.status === "PAID" ? invoice.receipt?.payerWallet : undefined;
    if (payer) {
      const paidAt = invoice.receipt?.paidAt ?? invoice.receipt?.verifiedAt;
      await this.command(["ZADD", paidIndex(payer), String(timeOf(paidAt)), invoice.id]);
    }
  }

  /** One-time scan that indexes invoices saved before the indexes existed. */
  private async ensureIndexed(): Promise<void> {
    if ((await this.command(["GET", INDEX_VERSION_KEY])) === INDEX_VERSION) return;
    let cursor = "0";
    do {
      const reply = (await this.command(["SCAN", cursor, "MATCH", `${INVOICE_KEY_PREFIX}*`, "COUNT", String(SCAN_BATCH)])) as [
        string,
        string[],
      ];
      cursor = String(reply[0]);
      const keys = reply[1] ?? [];
      if (keys.length === 0) continue;
      const values = (await this.command(["MGET", ...keys])) as unknown[];
      for (const raw of values) {
        try {
          const invoice = this.parse(raw);
          if (invoice) await this.index(invoice);
        } catch {
          // A malformed record is skipped, not fatal for everyone's history.
        }
      }
    } while (cursor !== "0");
    await this.command(["SET", INDEX_VERSION_KEY, INDEX_VERSION]);
  }

  private async readMany(ids: string[]): Promise<PaymentInvoice[]> {
    if (ids.length === 0) return [];
    const values = (await this.command(["MGET", ...ids.map((id) => this.key(id))])) as unknown[];
    const invoices: PaymentInvoice[] = [];
    for (const raw of values) {
      try {
        const invoice = this.parse(raw);
        if (invoice) invoices.push(invoice);
      } catch {
        // Skip a malformed record.
      }
    }
    return invoices;
  }

  async listByWallet(wallet: string, limit: number): Promise<WalletInvoices> {
    await this.ensureIndexed();
    const top = String(Math.max(0, limit - 1));
    const [createdIds, paidIds] = (await Promise.all([
      this.command(["ZREVRANGE", createdIndex(wallet), "0", top]),
      this.command(["ZREVRANGE", paidIndex(wallet), "0", top]),
    ])) as [string[], string[]];
    const [created, paid] = await Promise.all([this.readMany(createdIds ?? []), this.readMany(paidIds ?? [])]);
    return {
      created: created.filter((i) => i.merchantWallet === wallet),
      paid: paid.filter((i) => i.receipt?.payerWallet === wallet),
    };
  }

  private parse(raw: unknown): PaymentInvoice | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== "string") throw new Error("Invoice store returned a non-string value");
    return PaymentInvoiceSchema.parse(JSON.parse(raw));
  }

  async create(invoice: PaymentInvoice): Promise<void> {
    const valid = PaymentInvoiceSchema.parse(invoice);
    const result = await this.command(["SET", this.key(valid.id), JSON.stringify(valid), "NX"]);
    if (result !== "OK") throw new InvoiceConflictError(`Invoice ${valid.id} already exists`);
    // History is secondary: a failed index write must not fail the invoice.
    await this.index(valid).catch((error: unknown) => {
      console.warn("[invoice] wallet index write failed", error instanceof Error ? error.message : error);
    });
  }

  async get(id: string): Promise<PaymentInvoice | null> {
    return this.parse(await this.command(["GET", this.key(id)]));
  }

  async markPaid(id: string, settlementSignature: string, receipt: PaymentReceipt | null): Promise<PaymentInvoice | null> {
    const receiptJson = receipt ? JSON.stringify(PaymentReceiptSchema.parse(receipt)) : "";
    const updated = this.parse(await this.command(["EVAL", PAID_SCRIPT, "1", this.key(id), settlementSignature, receiptJson]));
    if (updated?.settlementSignature === settlementSignature) {
      await this.index(updated).catch((error: unknown) => {
        console.warn("[invoice] wallet index write failed", error instanceof Error ? error.message : error);
      });
    }
    return updated;
  }

  async deletePending(id: string, merchantWallet: string): Promise<DeleteInvoiceOutcome> {
    const reply = await this.command(["EVAL", DELETE_PENDING_SCRIPT, "1", this.key(id), merchantWallet]);
    const outcome = DELETE_OUTCOMES.find((o) => o === reply);
    if (!outcome) throw new Error("Invoice store returned an unexpected delete result");
    if (outcome === "deleted") {
      // The history index only lists ids; readMany already skips ids whose invoice is gone.
      await this.command(["ZREM", createdIndex(merchantWallet), id]).catch((error: unknown) => {
        console.warn("[invoice] wallet index cleanup failed", error instanceof Error ? error.message : error);
      });
    }
    return outcome;
  }

  async claimSignature(signature: string, invoiceId: string): Promise<string> {
    const key = `${SIGNATURE_CLAIM_PREFIX}${signature}`;
    if ((await this.command(["SET", key, invoiceId, "NX"])) === "OK") return invoiceId;
    const holder = await this.command(["GET", key]);
    if (typeof holder !== "string") throw new Error(`Signature claim for ${signature} could not be read`);
    return holder;
  }
}

/**
 * `REDIS_URL` (Vercel's Redis integration, Redis Cloud, any redis:// server), else
 * Upstash's REST pair under its own names or the KV_* names Vercel's KV integration injects.
 */
export function redisConfigFromEnv(): RedisConfig | null {
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) return { kind: "url", url: redisUrl };
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? { kind: "rest", url, token } : null;
}
