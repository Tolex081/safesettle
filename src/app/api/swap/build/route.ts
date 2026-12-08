import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { buildInvoicePayment } from "@/lib/checkout/service";
import { SwapBuildRequestSchema } from "@/types/swap";

/**
 * POST /api/swap/build → ApiResponse<SwapBuildResult>
 * Builds an unsigned v0 transaction whose USDC output lands in the merchant's ATA
 * (Jupiter `destinationTokenAccount`), creating that ATA if needed and tagging the
 * payment with an SPL memo. The payer signs client-side.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, SwapBuildRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await buildInvoicePayment(body.data), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "swap/build");
  }
}
