import { z } from "zod";
import { jsonError, jsonOk, parseJsonBody } from "@/lib/api/response";
import { getWalletActivity } from "@/lib/history/activity";
import { getInvoiceStore, InvoiceStoreNotConfiguredError } from "@/lib/invoice";
import { requestHost, SignInProofSchema, verifySignInProof } from "@/lib/wallet/verify-signin";
import type { WalletHistoryResult } from "@/types/history";

const INVOICE_LIMIT = 50;
const ACTIVITY_LIMIT = 20;

const HistoryRequestSchema = z.object({ proof: SignInProofSchema });

/**
 * POST /api/wallet/history { proof } → ApiResponse<WalletHistoryResult>
 * The signed-in wallet's invoices (created and paid) and its recent transactions. A POST
 * with the wallet's signed sign-in message, so nobody can list another wallet's invoices.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, HistoryRequestSchema);
  if (!body.ok) return body.response;

  const wallet = verifySignInProof(body.data.proof, requestHost(request));
  if (!wallet) return jsonError("UNAUTHORIZED", "Your wallet sign-in has expired or is not valid. Reconnect your wallet to sign in again.");

  const warnings: string[] = [];
  const [invoices, activity] = await Promise.all([
    getInvoiceStore()
      .listByWallet(wallet, INVOICE_LIMIT)
      .catch((error: unknown) => {
        console.warn("[history] invoices unavailable", error instanceof Error ? error.message : error);
        warnings.push(
          error instanceof InvoiceStoreNotConfiguredError
            ? "Invoice history is unavailable: no invoice storage is configured."
            : "Your invoices could not be loaded just now. Try again in a moment.",
        );
        return { created: [], paid: [] };
      }),
    getWalletActivity(wallet, ACTIVITY_LIMIT).catch((error: unknown) => {
      console.warn("[history] activity unavailable", error instanceof Error ? error.message : error);
      warnings.push("Recent transactions could not be read from Solana just now. Try again in a moment.");
      return [];
    }),
  ]);

  const result: WalletHistoryResult = { wallet, ...invoices, activity, warnings };
  return jsonOk(result, { headers: { "cache-control": "no-store" } });
}
