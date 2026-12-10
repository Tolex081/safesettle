import "server-only";
import type { z } from "zod";
import { getServerEnv } from "@/lib/env/server";
import {
  JupiterErrorBodySchema,
  JupiterQuoteResponseSchema,
  JupiterSwapInstructionsResponseSchema,
  type JupiterQuoteResponse,
  type JupiterSwapInstructionsResponse,
  type JupiterSwapRequest,
} from "@/types/swap";
import {
  CHECKOUT_MAX_ACCOUNTS,
  CHECKOUT_SWAP_MODE,
  JUPITER_API_BASE_URL,
  JUPITER_API_KEY_HEADER,
} from "./constants";

const REQUEST_TIMEOUT_MS = 15_000;

export class JupiterApiError extends Error {
  override readonly name = "JupiterApiError";
  constructor(
    message: string,
    readonly status: number,
    /** Jupiter's machine-readable code, e.g. COULD_NOT_FIND_ANY_ROUTE. */
    readonly errorCode: string | null,
  ) {
    super(message);
  }

  /** No route can produce the requested output (common for ExactOut on long-tail tokens). */
  get isNoRoute(): boolean {
    return /ROUTE|NO_ROUTES|TOKEN_NOT_TRADABLE/i.test(this.errorCode ?? "") || /route/i.test(this.message);
  }
}

export class JupiterSchemaError extends Error {
  override readonly name = "JupiterSchemaError";
  constructor(
    readonly path: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(`Unexpected Jupiter response shape for ${path}`);
  }
}

async function jupiterFetch<S extends z.ZodType>(path: string, schema: S, init: RequestInit = {}): Promise<z.output<S>> {
  const apiKey = getServerEnv().JUPITER_API_KEY;
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (apiKey) headers.set(JUPITER_API_KEY_HEADER, apiKey);

  const res = await fetch(`${JUPITER_API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const parsed = JupiterErrorBodySchema.safeParse(body);
    const message = parsed.success ? (parsed.data.error ?? parsed.data.message) : undefined;
    throw new JupiterApiError(
      message ?? `Jupiter request failed (${res.status})`,
      res.status,
      parsed.success ? (parsed.data.errorCode ?? null) : null,
    );
  }

  const result = schema.safeParse(body);
  if (!result.success) throw new JupiterSchemaError(path, result.error.issues);
  return result.data;
}

export interface ExactOutQuoteParams {
  inputMint: string;
  outputMint: string;
  /** Exact output, in output base units. */
  outAmount: bigint;
  slippageBps: number;
}

/** GET /quote in ExactOut mode: `amount` is the output amount; slippage applies to the input. */
export function getExactOutQuote({ inputMint, outputMint, outAmount, slippageBps }: ExactOutQuoteParams) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: outAmount.toString(),
    swapMode: CHECKOUT_SWAP_MODE,
    slippageBps: String(slippageBps),
    maxAccounts: String(CHECKOUT_MAX_ACCOUNTS),
  });
  return jupiterFetch(`/quote?${params}`, JupiterQuoteResponseSchema) as Promise<JupiterQuoteResponse>;
}

export interface ExactInQuoteParams {
  inputMint: string;
  outputMint: string;
  /** Exact input, in input base units. */
  inAmount: bigint;
  slippageBps: number;
}

/**
 * GET /quote in ExactIn mode: sells exactly `inAmount`; slippage applies to the output
 * (`otherAmountThreshold` is the minimum received). Used by Convert to USDC.
 */
export function getExactInQuote({ inputMint, outputMint, inAmount, slippageBps }: ExactInQuoteParams) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: inAmount.toString(),
    swapMode: "ExactIn",
    slippageBps: String(slippageBps),
    maxAccounts: String(CHECKOUT_MAX_ACCOUNTS),
  });
  return jupiterFetch(`/quote?${params}`, JupiterQuoteResponseSchema) as Promise<JupiterQuoteResponse>;
}

/** POST /swap-instructions — the swap as raw instructions, so we can add our own. */
export function getSwapInstructions(request: JupiterSwapRequest): Promise<JupiterSwapInstructionsResponse> {
  return jupiterFetch("/swap-instructions", JupiterSwapInstructionsResponseSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
}
