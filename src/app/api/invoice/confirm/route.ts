import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { confirmInvoicePayment } from "@/lib/checkout/service";
import { ConfirmPaymentRequestSchema } from "@/types/invoice";

/**
 * POST /api/invoice/confirm → ApiResponse<ConfirmPaymentResult>
 * Verifies a payment transaction on-chain and only then marks the invoice PAID.
 * Returns state "PENDING" while the RPC node can't see the transaction yet.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, ConfirmPaymentRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await confirmInvoicePayment(body.data), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "invoice/confirm");
  }
}
