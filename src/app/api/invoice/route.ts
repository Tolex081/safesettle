import { jsonError, jsonOk, parseJsonBody, parseSearchParams } from "@/lib/api/response";
import {
  getInvoiceStore,
  InvoiceConflictError,
  InvoiceStoreNotConfiguredError,
  newInvoiceId,
  type InvoiceStore,
} from "@/lib/invoice";
import { isOnCurveAddress } from "@/lib/solana/address";
import { deriveUsdcAta } from "@/lib/solana/ata";
import {
  CreateInvoiceRequestSchema,
  GetInvoiceQuerySchema,
  PaymentInvoiceSchema,
  type PaymentInvoice,
} from "@/types/invoice";

/** POST /api/invoice → ApiResponse<PaymentInvoice> */
export async function POST(request: Request) {
  const body = await parseJsonBody(request, CreateInvoiceRequestSchema);
  if (!body.ok) return body.response;

  const { merchantName, merchantWallet, amountUsdc, memo } = body.data;

  // Off-curve keys (PDAs) can't sign, and a typo'd wallet would strand the funds.
  if (!isOnCurveAddress(merchantWallet)) {
    return jsonError("INVALID_REQUEST", "Merchant wallet must be a regular Solana wallet address", [
      { path: "merchantWallet", message: "Not an on-curve wallet address (PDAs and program accounts are not accepted)" },
    ]);
  }

  let store: InvoiceStore;
  try {
    store = getInvoiceStore();
  } catch (error) {
    return storeFailure(error, "create");
  }
  // A collision on 96 random bits is practically impossible; one retry covers it anyway.
  for (let attempt = 0; attempt < 2; attempt++) {
    const invoice: PaymentInvoice = PaymentInvoiceSchema.parse({
      id: newInvoiceId(),
      merchantName,
      merchantWallet,
      merchantUsdcAta: deriveUsdcAta(merchantWallet).toBase58(),
      amountUsdc,
      memo: memo && memo.length > 0 ? memo : null,
      createdAt: new Date().toISOString(),
      status: "PENDING",
      settlementSignature: null,
    });
    try {
      await store.create(invoice);
      return jsonOk(invoice, { status: 201 });
    } catch (error) {
      if (error instanceof InvoiceConflictError) continue;
      return storeFailure(error, "create");
    }
  }
  return jsonError("INTERNAL_ERROR", "Could not allocate an invoice id.");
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
