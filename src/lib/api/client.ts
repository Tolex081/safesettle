import type { ApiFailure, ApiResponse } from "@/types/api";

const NETWORK_FAILURE: ApiFailure = {
  ok: false,
  error: { code: "UPSTREAM_ERROR", message: "Could not reach SafeSettle. Check your connection and try again." },
};

/**
 * Browser-side call to our own /api routes. Never throws for HTTP or network errors:
 * failures come back as an `ApiFailure` envelope. Aborts are re-thrown.
 */
export async function callApi<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<ApiResponse<T>> {
  const { json, ...rest } = init ?? {};
  try {
    const res = await fetch(url, {
      ...rest,
      ...(json !== undefined
        ? { method: rest.method ?? "POST", headers: { "content-type": "application/json", ...rest.headers }, body: JSON.stringify(json) }
        : {}),
    });
    const body = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return { ok: false, error: { code: "INTERNAL_ERROR", message: `Unexpected response (${res.status}).` } };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return NETWORK_FAILURE;
  }
}
