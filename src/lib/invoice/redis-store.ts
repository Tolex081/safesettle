import "server-only";
import { PaymentInvoiceSchema, type PaymentInvoice } from "@/types/invoice";
import { InvoiceConflictError, type InvoiceStore } from "./store";

/**
 * Invoices in Upstash Redis over its REST API (no client dependency).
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
local n = cjson.encode(o)
redis.call('SET', KEYS[1], n)
return n
`;

export class RedisInvoiceStore implements InvoiceStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private key(id: string): string {
    return `safesettle:invoice:${id}`;
  }

  private async command<T>(args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    const body = (await res.json()) as { result?: T; error?: string };
    if (!res.ok || body.error) throw new Error(`Invoice store request failed: ${body.error ?? res.status}`);
    return body.result as T;
  }

  private parse(raw: string | null): PaymentInvoice | null {
    return raw ? PaymentInvoiceSchema.parse(JSON.parse(raw)) : null;
  }

  async create(invoice: PaymentInvoice): Promise<void> {
    const valid = PaymentInvoiceSchema.parse(invoice);
    const result = await this.command<string | null>(["SET", this.key(valid.id), JSON.stringify(valid), "NX"]);
    if (result !== "OK") throw new InvoiceConflictError(`Invoice ${valid.id} already exists`);
  }

  async get(id: string): Promise<PaymentInvoice | null> {
    return this.parse(await this.command<string | null>(["GET", this.key(id)]));
  }

  async markPaid(id: string, settlementSignature: string): Promise<PaymentInvoice | null> {
    return this.parse(await this.command<string | null>(["EVAL", PAID_SCRIPT, 1, this.key(id), settlementSignature]));
  }
}

/** Upstash's own variable names, or the ones Vercel's Redis/KV integration injects. */
export function redisConfigFromEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}
