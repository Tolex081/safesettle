import "server-only";
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { invoiceMemo } from "@/lib/invoice";
import { getUsdcMint } from "@/lib/solana/connection";
import type { PaymentInvoice } from "@/types/invoice";

/**
 * The Solana Pay reference key for an invoice: 32 bytes hashed from its id. Wallets add
 * it to the transfer as a read-only account, so the payment can be found with
 * getSignaturesForAddress without the payer pasting a signature. It is only a lookup
 * key: the payment is still verified by memo, mint, owner and amount.
 */
export function invoiceReference(invoiceId: string): PublicKey {
  return new PublicKey(createHash("sha256").update(`safesettle-reference:${invoiceId}`).digest());
}

/**
 * A Solana Pay transfer request (docs.solanapay.com/spec) for the exact invoice amount in
 * USDC, carrying the invoice memo the verifier requires. Any Solana Pay wallet can scan it.
 */
export function solanaPayUrl(invoice: PaymentInvoice): string {
  const params = new URLSearchParams({
    amount: invoice.amountUsdc,
    "spl-token": getUsdcMint().toBase58(),
    reference: invoiceReference(invoice.id).toBase58(),
    label: invoice.merchantName,
    message: invoice.memo ?? `Invoice ${invoice.id}`,
    memo: invoiceMemo(invoice.id),
  });
  // URLSearchParams encodes spaces as "+", which the spec does not treat as a space.
  return `solana:${invoice.merchantWallet}?${params.toString().replace(/\+/g, "%20")}`;
}
