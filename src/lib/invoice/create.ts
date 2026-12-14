import "server-only";
import { CheckoutError } from "@/lib/checkout/errors";
import { usdcForPrice } from "@/lib/fx/currencies";
import { getUsdcRates } from "@/lib/fx/rates";
import { isOnCurveAddress } from "@/lib/solana/address";
import { deriveUsdcAta } from "@/lib/solana/ata";
import {
  PaymentInvoiceSchema,
  type CreateInvoiceRequest,
  type InvoicePricing,
  type PaymentInvoice,
} from "@/types/invoice";
import { getInvoiceStore, InvoiceConflictError, newInvoiceId } from "./index";

/** What an invoice will charge, before it is stored: the exact USDC amount and how it was priced. */
export interface InvoiceAmount {
  amountUsdc: string;
  pricing: InvoicePricing | null;
}

/**
 * A price in another currency becomes an exact USDC amount here, at the current rate.
 * From then on the invoice is settled and verified in USDC only.
 */
export async function priceInvoice(req: Pick<CreateInvoiceRequest, "amountUsdc" | "price">): Promise<InvoiceAmount> {
  if (req.price) {
    const { rates } = await getUsdcRates();
    const rate = rates[req.price.currency];
    return {
      amountUsdc: usdcForPrice(req.price.amount, rate.perUsdc),
      pricing: { ...req.price, perUsdc: rate.perUsdc, source: rate.source, lockedAt: new Date().toISOString() },
    };
  }
  if (!req.amountUsdc) throw new CheckoutError("INVALID_REQUEST", "Give either a USDC amount or a price in another currency.");
  return { amountUsdc: req.amountUsdc, pricing: null };
}

/**
 * Validates and stores a new invoice. Throws `CheckoutError` for bad input and store errors
 * (`InvoiceStoreNotConfiguredError` or the store's own) for persistence failures.
 */
export async function createInvoice(
  req: Omit<CreateInvoiceRequest, "amountUsdc" | "price">,
  amount: InvoiceAmount,
): Promise<PaymentInvoice> {
  // Off-curve keys (PDAs) can't sign, and a typo'd wallet would strand the funds.
  if (!isOnCurveAddress(req.merchantWallet)) {
    throw new CheckoutError("INVALID_REQUEST", "Merchant wallet must be a regular Solana wallet address", [
      { path: "merchantWallet", message: "Not an on-curve wallet address (PDAs and program accounts are not accepted)" },
    ]);
  }

  const store = getInvoiceStore();
  // A collision on 96 random bits is practically impossible; one retry covers it anyway.
  for (let attempt = 0; attempt < 2; attempt++) {
    const invoice: PaymentInvoice = PaymentInvoiceSchema.parse({
      id: newInvoiceId(),
      merchantName: req.merchantName,
      merchantWallet: req.merchantWallet,
      merchantUsdcAta: deriveUsdcAta(req.merchantWallet).toBase58(),
      amountUsdc: amount.amountUsdc,
      pricing: amount.pricing,
      memo: req.memo && req.memo.length > 0 ? req.memo : null,
      createdAt: new Date().toISOString(),
      status: "PENDING",
      settlementSignature: null,
    });
    try {
      await store.create(invoice);
      return invoice;
    } catch (error) {
      if (error instanceof InvoiceConflictError) continue;
      throw error;
    }
  }
  throw new CheckoutError("INTERNAL_ERROR", "Could not allocate an invoice id.");
}
