import { jsonError, jsonOk, parseSearchParams } from "@/lib/api/response";
import { checkoutErrorResponse } from "@/lib/checkout/errors";
import { solanaPayUrl } from "@/lib/checkout/solana-pay";
import { getInvoiceStore } from "@/lib/invoice";
import { GetInvoiceQuerySchema } from "@/types/invoice";

/**
 * GET /api/invoice/solana-pay?id=<invoiceId> → ApiResponse<{ url: string }>
 * The Solana Pay transfer request for an unpaid invoice, for the point-of-sale QR code.
 */
export async function GET(request: Request) {
  const query = parseSearchParams(request, GetInvoiceQuerySchema);
  if (!query.ok) return query.response;
  try {
    const invoice = await getInvoiceStore().get(query.data.id);
    if (!invoice) return jsonError("NOT_FOUND", "Invoice not found.");
    if (invoice.status !== "PENDING") return jsonError("CONFLICT", "This invoice has already been paid.");
    return jsonOk({ url: solanaPayUrl(invoice) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return checkoutErrorResponse(error, "invoice/solana-pay");
  }
}
