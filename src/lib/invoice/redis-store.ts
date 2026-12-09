import "server-only";
import { createClient } from "redis";
import { PaymentInvoiceSchema, PaymentReceiptSchema, type PaymentInvoice, type PaymentReceipt } from "@/types/invoice";
import { InvoiceConflictError, type InvoiceStore } from "./store";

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

export class RedisInvoiceStore implements InvoiceStore {
  constructor(private readonly command: RedisCommand) {}

  private key(id: string): string {
    return `safesettle:invoice:${id}`;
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
  }

  async get(id: string): Promise<PaymentInvoice | null> {
    return this.parse(await this.command(["GET", this.key(id)]));
  }

  async markPaid(id: string, settlementSignature: string, receipt: PaymentReceipt | null): Promise<PaymentInvoice | null> {
    const receiptJson = receipt ? JSON.stringify(PaymentReceiptSchema.parse(receipt)) : "";
    return this.parse(await this.command(["EVAL", PAID_SCRIPT, "1", this.key(id), settlementSignature, receiptJson]));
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
