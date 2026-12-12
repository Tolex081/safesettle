import { jsonError, jsonOk, parseSearchParams } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { getCheckoutHoldings } from "@/lib/checkout/holdings";
import { isValidSolanaAddress } from "@/lib/solana/address";
import { CheckoutHoldingsQuerySchema } from "@/types/checkout";

/** GET /api/checkout/holdings?wallet=<payer>[&mint=<loaded first>][&full=1] → ApiResponse<CheckoutHoldingsResult> */
export async function GET(request: Request) {
  const query = parseSearchParams(request, CheckoutHoldingsQuerySchema);
  if (!query.ok) return query.response;

  const { wallet, mint, full } = query.data;
  if (!isValidSolanaAddress(wallet)) {
    return jsonError("INVALID_REQUEST", "Not a valid Solana address", [{ path: "wallet", message: "Invalid Solana address" }]);
  }

  try {
    return jsonOk(await getCheckoutHoldings(wallet, mint, { fullBalance: full === "1" }), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "checkout/holdings");
  }
}
