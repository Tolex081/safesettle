import { jsonOk } from "@/lib/api/response";
import { getUsdcRates } from "@/lib/fx/rates";

/**
 * GET /api/fx/rates → ApiResponse<UsdcRates>
 * The price of 1 USDC in each display currency, for the invoice form's live preview. The
 * invoice itself is priced on the server at creation, never from a rate the browser sends.
 */
export async function GET() {
  return jsonOk(await getUsdcRates(), { headers: { "cache-control": "public, max-age=60" } });
}
