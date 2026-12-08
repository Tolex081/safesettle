import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { quoteInvoicePayment } from "@/lib/checkout/service";
import { SwapQuoteRequestSchema } from "@/types/swap";

/**
 * POST /api/swap/quote → ApiResponse<SwapQuoteResult>
 * Jupiter ExactOut quote for the exact invoice USDC amount, safety-scored.
 * Paying in USDC returns a "direct" result (plain transfer, no swap).
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, SwapQuoteRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await quoteInvoicePayment(body.data), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "swap/quote");
  }
}
