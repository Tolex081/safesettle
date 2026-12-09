import { jsonOk, parseJsonBody } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { buildConversion } from "@/lib/convert/service";
import { ConvertBuildRequestSchema } from "@/types/convert";

/**
 * POST /api/convert/build → ApiResponse<ConvertBuildResult>
 * Builds an unsigned v0 transaction that sells the quoted amount into the owner's own
 * USDC account. The owner signs client-side; SafeSettle never holds funds.
 */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, ConvertBuildRequestSchema);
  if (!body.ok) return body.response;

  try {
    return jsonOk(await buildConversion(body.data), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "convert/build");
  }
}
