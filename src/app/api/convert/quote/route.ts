import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { quoteConversion } from "@/lib/convert/service";
import { ConvertQuoteRequestSchema } from "@/types/convert";

/**
 * POST /api/convert/quote → ApiResponse<ConvertQuoteResult>
 * Jupiter ExactIn quote for selling a token the owner holds into USDC, safety-scored on
 * the live price impact. Refused above the price-impact cap.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, ConvertQuoteRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await quoteConversion(body.data), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "convert/quote");
  }
}
