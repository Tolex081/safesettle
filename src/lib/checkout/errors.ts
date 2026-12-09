import "server-only";
import { jsonError } from "@/lib/api/response";
import { CoinGeckoApiError } from "@/lib/coingecko/client";
import { MissingEnvError } from "@/lib/env/server";
import { InvoiceStoreNotConfiguredError } from "@/lib/invoice";
import { JupiterApiError, JupiterSchemaError } from "@/lib/jupiter/client";
import type { ApiErrorCode, ApiValidationIssue } from "@/types/api";

/** A business-rule failure with a user-facing message, raised by checkout services. */
export class CheckoutError extends Error {
  override readonly name = "CheckoutError";
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly issues?: ApiValidationIssue[],
  ) {
    super(message);
  }
}

/** Maps anything a checkout service can throw onto the API envelope. */
export function checkoutErrorResponse(error: unknown, scope: string) {
  if (error instanceof CheckoutError) return jsonError(error.code, error.message, error.issues);
  if (error instanceof MissingEnvError) {
    return jsonError("MISCONFIGURED", `Server is missing ${error.key}. Add it to .env.local.`);
  }
  if (error instanceof InvoiceStoreNotConfiguredError) {
    console.error(`[${scope}] ${error.message}`);
    return jsonError("MISCONFIGURED", "Invoices are unavailable: this deployment has no invoice storage configured.");
  }
  if (error instanceof JupiterApiError) {
    if (error.status === 429) return jsonError("RATE_LIMITED", "Jupiter rate limit reached. Wait a few seconds and try again.");
    if (error.isNoRoute) {
      return jsonError(
        "UNSAFE_TOKEN",
        "Jupiter found no route that delivers the exact invoice amount from this token. Exact-output swaps only route through some pools, so pick another token.",
      );
    }
    if (error.status === 401 || error.status === 403) {
      return jsonError("UPSTREAM_ERROR", "Jupiter rejected the API key. Check JUPITER_API_KEY.");
    }
    if (error.status >= 400 && error.status < 500) {
      return jsonError("INVALID_REQUEST", `Jupiter rejected the request: ${error.message}`);
    }
    return jsonError("UPSTREAM_ERROR", `Jupiter error (${error.status}). Try again shortly.`);
  }
  if (error instanceof JupiterSchemaError) {
    console.error(`[${scope}] ${error.message}`, error.issues);
    return jsonError("UPSTREAM_ERROR", "Jupiter returned data in an unexpected format.");
  }
  if (error instanceof CoinGeckoApiError && error.status === 429) {
    return jsonError("RATE_LIMITED", "CoinGecko rate limit reached. Try again in a minute.");
  }
  if (error instanceof Error && /\b429\b|Too Many Requests/i.test(error.message)) {
    return jsonError("RATE_LIMITED", "The Solana RPC node is rate-limiting requests. Try again shortly, or set NEXT_PUBLIC_SOLANA_RPC_URL to a dedicated RPC.");
  }
  if (error instanceof Error && /failed to get|failed to send|fetch failed|ECONNRESET|ETIMEDOUT/i.test(error.message)) {
    console.error(`[${scope}] RPC failure`, error.message);
    return jsonError("UPSTREAM_ERROR", "Could not reach the Solana RPC node. Try again shortly.");
  }
  console.error(`[${scope}] unexpected failure`, error);
  return jsonError("INTERNAL_ERROR", "Something went wrong. Please try again.");
}
