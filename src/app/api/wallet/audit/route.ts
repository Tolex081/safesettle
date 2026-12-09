import { jsonError, jsonOk, parseSearchParams } from "@/lib/api/response";
import { runWalletAudit } from "@/lib/audit";
import { CoinGeckoApiError, CoinGeckoSchemaError, COINGECKO_TIMEOUT_STATUS } from "@/lib/coingecko/client";
import { MissingEnvError } from "@/lib/env/server";
import { saveReportSnapshot } from "@/lib/report/store";
import { isValidSolanaAddress } from "@/lib/solana/address";
import type { WalletAuditResponse } from "@/types/report";
import { WalletAuditQuerySchema } from "@/types/wallet";

/**
 * Upper bound for one audit. Upstream calls carry their own timeouts (CoinGecko 5-10s,
 * Gemini 20s in total), so a typical audit finishes well inside this.
 */
export const maxDuration = 60;

/** GET /api/wallet/audit?address=<wallet> → ApiResponse<WalletAuditResponse> */
export async function GET(request: Request) {
  const query = parseSearchParams(request, WalletAuditQuerySchema);
  if (!query.ok) return query.response;

  const { address } = query.data;
  if (!isValidSolanaAddress(address)) {
    return jsonError("INVALID_REQUEST", "Not a valid Solana address", [{ path: "address", message: "Invalid Solana address" }]);
  }

  try {
    const report = await runWalletAudit(address);
    // The shareable card is saved here, from the server's own result, so it can't be forged.
    const response: WalletAuditResponse = { ...report, shareId: await saveReportSnapshot(report) };
    return jsonOk(response);
  } catch (error) {
    if (error instanceof MissingEnvError) {
      return jsonError("MISCONFIGURED", `Server is missing ${error.key}. Add it to .env.local.`);
    }
    if (error instanceof CoinGeckoApiError) {
      if (error.status === 429) return jsonError("RATE_LIMITED", "CoinGecko rate limit reached. Try again in a minute.");
      if (error.status === 401 || error.status === 403) {
        return jsonError(
          "UPSTREAM_ERROR",
          "CoinGecko rejected the request. Wallet balances need an Analyst plan or above and COINGECKO_API_PLAN=pro.",
        );
      }
      if (error.status === 404) return jsonError("NOT_FOUND", "CoinGecko has no balance data for this wallet.");
      if (error.status === COINGECKO_TIMEOUT_STATUS) {
        return jsonError("UPSTREAM_ERROR", "CoinGecko took too long to return this wallet's balances. Try again in a moment.");
      }
      return jsonError("UPSTREAM_ERROR", `CoinGecko error (${error.status}): ${error.message}`);
    }
    if (error instanceof CoinGeckoSchemaError) {
      console.error(`[audit] ${error.message}`, error.issues);
      return jsonError("UPSTREAM_ERROR", "CoinGecko returned data in an unexpected format.");
    }
    console.error("[audit] unexpected failure", error);
    return jsonError("INTERNAL_ERROR", "The audit failed unexpectedly.");
  }
}
