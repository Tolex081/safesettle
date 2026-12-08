import "server-only";
import type { z } from "zod";
import { getServerEnv, requireServerEnv } from "@/lib/env/server";
import { COINGECKO_PLAN_CONFIG, type CoinGeckoRequestOptions } from "@/types/coingecko";
import { coingeckoErrorBodySchema } from "./schemas";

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

/**
 * Typed GET against the CoinGecko API. Every response is validated with `schema`;
 * a shape mismatch throws `CoinGeckoSchemaError` instead of leaking `any` downstream.
 * Server-only: the API key never reaches the browser.
 */
export async function coingeckoGet<S extends z.ZodType>(
  path: string,
  schema: S,
  { searchParams, revalidateSeconds = 60, signal }: CoinGeckoRequestOptions = {},
): Promise<z.output<S>> {
  const { COINGECKO_API_PLAN } = getServerEnv();
  const { baseUrl, apiKeyHeader } = COINGECKO_PLAN_CONFIG[COINGECKO_API_PLAN];
  const apiKey = requireServerEnv("COINGECKO_API_KEY");

  const res = await fetch(buildUrl(baseUrl, path, searchParams), {
    headers: { accept: "application/json", [apiKeyHeader]: apiKey },
    signal,
    ...(revalidateSeconds > 0 ? { next: { revalidate: revalidateSeconds } } : { cache: "no-store" as const }),
  });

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
