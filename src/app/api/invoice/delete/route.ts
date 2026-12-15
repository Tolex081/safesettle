import { z } from "zod";
import { jsonError, jsonOk, parseJsonBody } from "@/lib/api/response";
import { detectInvoicePayment } from "@/lib/checkout/service";
import { getInvoiceStore, InvoiceStoreNotConfiguredError } from "@/lib/invoice";
import { requestHost, SignInProofSchema, verifySignInProof } from "@/lib/wallet/verify-signin";
import { InvoiceIdSchema } from "@/types/invoice";

const DeleteInvoiceRequestSchema = z.object({ proof: SignInProofSchema, invoiceId: InvoiceIdSchema });

const PAID_MESSAGE = "This invoice has been paid, so it can't be deleted. Its receipt stays as the record of the payment.";

/**
 * POST /api/invoice/delete { proof, invoiceId } → ApiResponse<{ invoiceId }>
 * Deletes one of the signed-in wallet's own invoices while it is still unpaid. Before
 * deleting, Solana is checked for a payment that has landed but not been recorded yet, so a
 * paid invoice (and its receipt) is never lost. The delete itself only succeeds if the
 * invoice is still PENDING at that instant.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, DeleteInvoiceRequestSchema);
  if (!body.ok) return body.response;

  const wallet = verifySignInProof(body.data.proof, requestHost(request));
  if (!wallet) return jsonError("UNAUTHORIZED", "Your wallet sign-in has expired or is not valid. Reconnect your wallet to sign in again.");

  const { invoiceId } = body.data;
  try {
    const store = getInvoiceStore();
    const invoice = await store.get(invoiceId);
    if (!invoice) return jsonError("NOT_FOUND", "Invoice not found. It may already have been deleted.");
    if (invoice.merchantWallet !== wallet) return jsonError("CONFLICT", "Only the wallet that created this invoice can delete it.");
    if (invoice.status === "PAID") return jsonError("CONFLICT", PAID_MESSAGE);

    // A client may have paid moments ago from a phone or a QR code: settle that first.
    try {
      const detected = await detectInvoicePayment(invoiceId);
      if (detected.state === "PAID") {
        return jsonError("CONFLICT", "A payment for this invoice just arrived, so it is now Paid and can't be deleted.");
      }
    } catch (error) {
      console.warn("[invoice/delete] payment check failed", error instanceof Error ? error.message : error);
      return jsonError(
        "UPSTREAM_ERROR",
        "Couldn't check Solana for a payment just now, so the invoice was not deleted. Try again in a moment.",
      );
    }

    const outcome = await store.deletePending(invoiceId, wallet);
    switch (outcome) {
      case "deleted":
        return jsonOk({ invoiceId }, { headers: { "cache-control": "no-store" } });
      case "paid":
        return jsonError("CONFLICT", PAID_MESSAGE);
      case "not-owner":
        return jsonError("CONFLICT", "Only the wallet that created this invoice can delete it.");
      case "not-found":
        return jsonError("NOT_FOUND", "Invoice not found. It may already have been deleted.");
    }
  } catch (error) {
    if (error instanceof InvoiceStoreNotConfiguredError) {
      return jsonError("MISCONFIGURED", "Invoices are unavailable: this deployment has no invoice storage configured.");
    }
    console.error("[invoice/delete] failed", error);
    return jsonError("INTERNAL_ERROR", "Could not delete the invoice.");
  }
}
