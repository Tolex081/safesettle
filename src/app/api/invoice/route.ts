import { jsonError, jsonOk, parseJsonBody, parseSearchParams } from "@/lib/api/response";
import { CheckoutError } from "@/lib/checkout/errors";
import { getInvoiceStore, InvoiceStoreNotConfiguredError } from "@/lib/invoice";
import { createInvoice, priceInvoice } from "@/lib/invoice/create";
import { CreateInvoiceRequestSchema, GetInvoiceQuerySchema } from "@/types/invoice";

/** POST /api/invoice → ApiResponse<PaymentInvoice> */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, CreateInvoiceRequestSchema);
  if (!body.ok) return body.response;

  const { merchantName, merchantWallet, memo } = body.data;
  try {
    const amount = await priceInvoice(body.data);
    const invoice = await createInvoice({ merchantName, merchantWallet, memo }, amount);
    return jsonOk(invoice, { status: 201 });
  } catch (error) {
    if (error instanceof CheckoutError) return jsonError(error.code, error.message, error.issues);
    return storeFailure(error, "create");
  }
}

/** GET /api/invoice?id=<invoiceId> → ApiResponse<PaymentInvoice> */
export async function GET(request: Request) {
  const query = parseSearchParams(request, GetInvoiceQuerySchema);
  if (!query.ok) return query.response;

  try {
    const invoice = await getInvoiceStore().get(query.data.id);
    if (!invoice) return jsonError("NOT_FOUND", "Invoice not found.");
    return jsonOk(invoice, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return storeFailure(error, "read");
  }
}

/** Store errors: a missing configuration is named; anything else stays generic. */
function storeFailure(error: unknown, action: "create" | "read") {
  if (error instanceof InvoiceStoreNotConfiguredError) {
    console.error(`[invoice] ${error.message}`);
    return jsonError("MISCONFIGURED", "Invoices are unavailable: this deployment has no invoice storage configured.");
  }
  console.error(`[invoice] ${action} failed`, error);
  return jsonError("INTERNAL_ERROR", action === "create" ? "Could not save the invoice." : "Could not read the invoice.");
}
