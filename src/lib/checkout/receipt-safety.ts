import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isTokenizedStockToken, top10HolderPctOf } from "@/lib/audit/holdings";
import { getTokenInfo, getTokensMarketData } from "@/lib/coingecko/endpoints";
import { getSharedRedisCommand } from "@/lib/invoice/redis-store";
import { assessTokenSafety } from "@/lib/risk/scorer";
import { classifyToken, profileRiskInputs, type TokenProfile } from "@/lib/risk/token-class";
import { SolanaAddressSchema } from "@/types/common";
import {
  InvoiceIdSchema,
  PaymentSafetySnapshotSchema,
  type PaymentReceipt,
  type PaymentSafetySnapshot,
} from "@/types/invoice";
import { NO_MARKET_FACTS, type CheckoutSafety, type MarketFacts } from "./safety";
import { BASE_ASSET_MINTS, isUsdcMint } from "./tokens";

/**
 * Safety snapshots for receipts. When the server builds a payment it records the token,
 * the live quote's price impact and the CoinGecko figures it scored; when that payment is
 * verified the record is attached to the receipt. Everything here comes from the
 * server's own checks, never from the client.
 */

/** A built payment is usually signed within seconds; an hour covers slow wallets. */
const CONTEXT_TTL_SECONDS = 60 * 60;
/** Receipts and builds must never wait long on this. */
const LOOKUP_TIMEOUT_MS = 4_000;

const CheckoutContextSchema = z.object({ inputMint: SolanaAddressSchema, snapshot: PaymentSafetySnapshotSchema });
type CheckoutContext = z.infer<typeof CheckoutContextSchema>;

const key = (invoiceId: string) => `safesettle:checkout-context:${invoiceId}`;
const localDir = () => path.join(process.cwd(), ".data", "checkout-context");
/** Last resort on a serverless host without Redis: only this instance sees it. */
const memory = new Map<string, { json: string; expires: number }>();

function withTimeout<T>(promise: Promise<T>, ms = LOOKUP_TIMEOUT_MS): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), ms))]);
}

async function writeContext(invoiceId: string, context: CheckoutContext): Promise<void> {
  const json = JSON.stringify(CheckoutContextSchema.parse(context));
  const redis = getSharedRedisCommand();
  if (redis) {
    await redis(["SET", key(invoiceId), json, "EX", String(CONTEXT_TTL_SECONDS)]);
  } else if (process.env.VERCEL) {
    memory.set(invoiceId, { json, expires: Date.now() + CONTEXT_TTL_SECONDS * 1000 });
  } else {
    await mkdir(localDir(), { recursive: true });
    const file = path.join(localDir(), `${invoiceId}.json`);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, json, "utf8");
    await rename(tmp, file);
  }
}

async function readContext(invoiceId: string): Promise<CheckoutContext | null> {
  if (!InvoiceIdSchema.safeParse(invoiceId).success) return null;
  let raw: unknown = null;
  const redis = getSharedRedisCommand();
  if (redis) {
    raw = await redis(["GET", key(invoiceId)]);
  } else if (process.env.VERCEL) {
    const hit = memory.get(invoiceId);
    raw = hit && hit.expires > Date.now() ? hit.json : null;
  } else {
    raw = await readFile(path.join(localDir(), `${invoiceId}.json`), "utf8").catch(() => null);
  }
  if (typeof raw !== "string") return null;
  try {
    const parsed = CheckoutContextSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const nonNegative = (n: number | null | undefined): number | null =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;

/** CoinGecko figures for one mint, best-effort; nulls when unavailable. */
async function lookupFacts(
  mint: string,
): Promise<{ facts: MarketFacts; found: boolean; profile: TokenProfile | null; onCurve: boolean }> {
  const [marketResult, infoResult] = await Promise.allSettled([
    withTimeout(getTokensMarketData([mint])),
    withTimeout(getTokenInfo(mint)),
  ]);
  const market = marketResult.status === "fulfilled" ? marketResult.value.get(mint) : undefined;
  const info = infoResult.status === "fulfilled" ? infoResult.value : undefined;
  if (!market) return { facts: NO_MARKET_FACTS, found: false, profile: null, onCurve: false };
  const attrs = market.token.attributes;
  return {
    facts: {
      priceUsd: nonNegative(attrs.price_usd),
      poolReserveUsd: nonNegative(market.topPool?.attributes.reserve_in_usd ?? attrs.total_reserve_in_usd),
      top10HolderPct: top10HolderPctOf(info),
      isTokenizedStock: isTokenizedStockToken(attrs.name, info, attrs.symbol),
    },
    found: true,
    profile: classifyToken(mint, attrs.symbol, info),
    onCurve: (attrs.launchpad_details?.completed ?? info?.launchpad_details?.completed) === false,
  };
}

function clean(facts: MarketFacts): Pick<PaymentSafetySnapshot, "priceUsd" | "poolReserveUsd" | "top10HolderPct" | "isTokenizedStock"> {
  return {
    priceUsd: nonNegative(facts.priceUsd),
    poolReserveUsd: nonNegative(facts.poolReserveUsd),
    top10HolderPct: facts.top10HolderPct,
    isTokenizedStock: facts.isTokenizedStock,
  };
}

function directSnapshot(basis: PaymentSafetySnapshot["basis"]): PaymentSafetySnapshot {
  return {
    basis,
    status: "SAFE",
    source: "direct",
    topReason: null,
    priceImpactPct: 0,
    priceUsd: null,
    poolReserveUsd: null,
    top10HolderPct: null,
    isTokenizedStock: false,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Records what the server checked when it built a payment, for the receipt. Best-effort:
 * a failure here is logged and never blocks the payment.
 */
export async function recordCheckoutSafety(
  invoiceId: string,
  payment: { kind: "direct"; inputMint: string } | { kind: "swap"; inputMint: string; priceImpactPct: number; safety: CheckoutSafety },
): Promise<void> {
  try {
    let snapshot: PaymentSafetySnapshot;
    if (payment.kind === "direct") {
      snapshot = directSnapshot("checkout");
    } else {
      // SOL and USDT are scored on price impact alone; fetch their figures for the receipt.
      const facts =
        payment.safety.source === "base-asset" ? (await lookupFacts(payment.inputMint)).facts : payment.safety.facts;
      snapshot = {
        basis: "checkout",
        status: payment.safety.status,
        source: payment.safety.source,
        topReason: payment.safety.reasons[0]?.slice(0, 300) ?? null,
        priceImpactPct: Math.max(0, payment.priceImpactPct),
        ...clean(facts),
        checkedAt: new Date().toISOString(),
      };
    }
    await withTimeout(writeContext(invoiceId, { inputMint: payment.inputMint, snapshot }));
  } catch (error) {
    console.warn("[receipt] could not record checkout safety", error instanceof Error ? error.message : error);
  }
}

/**
 * The safety snapshot for a verified payment's receipt: the one recorded at checkout when
 * it is for the token actually spent, otherwise one read from CoinGecko now (no price
 * impact). Null when the token is unknown or no data is available.
 */
export async function receiptSafety(invoiceId: string, receipt: PaymentReceipt): Promise<PaymentSafetySnapshot | null> {
  const mint = receipt.paidWith?.mint;
  if (!mint) return null;

  const recorded = await withTimeout(readContext(invoiceId)).catch(() => null);
  if (recorded && recorded.inputMint === mint) return recorded.snapshot;
  if (isUsdcMint(mint)) return directSnapshot("verification");

  const { facts, found, profile, onCurve } = await lookupFacts(mint);
  if (BASE_ASSET_MINTS.has(mint)) {
    return {
      basis: "verification",
      status: "SAFE",
      source: "base-asset",
      topReason: null,
      priceImpactPct: null,
      ...clean(facts),
      checkedAt: new Date().toISOString(),
    };
  }
  if (!found) return null;
  const assessment = assessTokenSafety({
    ...facts,
    ...(profile ? profileRiskInputs(profile) : {}),
    onBondingCurve: onCurve,
  });
  return {
    basis: "verification",
    status: assessment.status,
    source: "market-data",
    topReason: assessment.reasons[0]?.slice(0, 300) ?? null,
    priceImpactPct: null,
    ...clean(facts),
    checkedAt: new Date().toISOString(),
  };
}
