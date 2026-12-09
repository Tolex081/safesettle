import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { detectInvoicePayment } from "@/lib/checkout/service";
import { DetectPaymentRequestSchema } from "@/types/invoice";

/**
 * POST /api/invoice/detect → ApiResponse<ConfirmPaymentResult>
 * Looks for a Solana Pay (QR code) payment of the invoice on-chain and settles it once
 * verified. Returns state "PENDING" until one appears; the payment page polls this.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, DetectPaymentRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await detectInvoicePayment(body.data.invoiceId), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "invoice/detect");
  }
}
