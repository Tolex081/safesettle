import "server-only";
import type { z } from "zod";
import { getServerEnv, requireServerEnv } from "@/lib/env/server";
import { COINGECKO_PLAN_CONFIG, type CoinGeckoRequestOptions } from "@/types/coingecko";
import { coingeckoErrorBodySchema } from "./schemas";

/** Default per-request budget. A hung upstream must not hold a whole audit hostage. */
const DEFAULT_TIMEOUT_MS = 10_000;
/** A 429 is retried once, and only if CoinGecko asks us to wait no longer than this. */
const MAX_RATE_LIMIT_WAIT_MS = 2_000;
const DEFAULT_RATE_LIMIT_WAIT_MS = 1_000;

/** Status used for a request that timed out (no HTTP response). */
export const COINGECKO_TIMEOUT_STATUS = 504;
/** Status used for a network failure (no HTTP response). */
export const COINGECKO_NETWORK_STATUS = 502;

export class CoinGeckoApiError extends Error {
  override readonly name = "CoinGeckoApiError";
  constructor(
    message: string,
    readonly status: number,
    readonly path: string,
  ) {
    super(message);
  }
}

export class CoinGeckoSchemaError extends Error {
  override readonly name = "CoinGeckoSchemaError";
  constructor(
    readonly path: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(`Unexpected CoinGecko response shape for ${path}`);
  }
}

function buildUrl(baseUrl: string, path: string, searchParams?: CoinGeckoRequestOptions["searchParams"]): URL {
  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url;
}

/** Retry-After in ms (seconds or an HTTP date), or null when absent/unparseable. */
function retryAfterMs(res: Response): number | null {
  const header = res.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Typed GET against the CoinGecko API. Every response is validated with `schema`;
 * a shape mismatch throws `CoinGeckoSchemaError` instead of leaking `any` downstream.
 * Each request has a timeout (`timeoutMs`), and a 429 is retried once when the wait is
 * short. Timeouts and network failures surface as `CoinGeckoApiError` (504 / 502) so
 * callers handle every upstream failure the same way.
 * Server-only: the API key never reaches the browser.
 */
export async function coingeckoGet<S extends z.ZodType>(
  path: string,
  schema: S,
  { searchParams, revalidateSeconds = 60, signal, timeoutMs = DEFAULT_TIMEOUT_MS }: CoinGeckoRequestOptions = {},
): Promise<z.output<S>> {
  const { COINGECKO_API_PLAN } = getServerEnv();
  const { baseUrl, apiKeyHeader } = COINGECKO_PLAN_CONFIG[COINGECKO_API_PLAN];
  const apiKey = requireServerEnv("COINGECKO_API_KEY");
  const url = buildUrl(baseUrl, path, searchParams);
  const deadline = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { accept: "application/json", [apiKeyHeader]: apiKey },
        signal: combined,
        ...(revalidateSeconds > 0 ? { next: { revalidate: revalidateSeconds } } : { cache: "no-store" as const }),
      });
    } catch (error) {
      if (signal?.aborted) throw error; // the caller cancelled: not an upstream failure
      if (deadline.aborted) {
        throw new CoinGeckoApiError(`CoinGecko did not respond within ${timeoutMs / 1000}s`, COINGECKO_TIMEOUT_STATUS, path);
      }
      throw new CoinGeckoApiError("Could not reach CoinGecko", COINGECKO_NETWORK_STATUS, path);
    }

    if (res.status === 429 && attempt === 0) {
      const wait = retryAfterMs(res) ?? DEFAULT_RATE_LIMIT_WAIT_MS;
      if (wait <= MAX_RATE_LIMIT_WAIT_MS) {
        await res.body?.cancel().catch(() => undefined);
        await sleep(wait);
        if (!combined.aborted) continue;
      }
    }

    const body: unknown = await res.json().catch(() => null);

    if (!res.ok) {
      const parsed = coingeckoErrorBodySchema.safeParse(body);
      const detail = parsed.success
        ? (parsed.data.status?.error_message ?? parsed.data.error)
        : undefined;
      throw new CoinGeckoApiError(detail ?? `CoinGecko request failed (${res.status})`, res.status, path);
    }

    const result = schema.safeParse(body);
    if (!result.success) throw new CoinGeckoSchemaError(path, result.error.issues);
    return result.data;
  }
}
