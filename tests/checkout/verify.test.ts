import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { MEMO_PROGRAM_ID } from "@/lib/checkout/transaction";
import { verifyPaymentTransaction, verifyPlainTransfer } from "@/lib/checkout/verify";
import { deriveUsdcAta } from "@/lib/solana/ata";
import { getUsdcMint } from "@/lib/solana/connection";
import type { PaymentInvoice } from "@/types/invoice";

const MERCHANT = "5Ej9BNCjvh62EUE9ETgeEGWSdz7t1B2Yq36jZq69xyxf";
const PAYER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const USDC = getUsdcMint().toBase58();
const MERCHANT_ATA = deriveUsdcAta(MERCHANT).toBase58();

const invoice: PaymentInvoice = {
  id: "inv_verify_0001",
  merchantName: "Mock Kitchen",
  merchantWallet: MERCHANT,
  merchantUsdcAta: MERCHANT_ATA,
  amountUsdc: "25",
  pricing: null,
  memo: null,
  createdAt: "2026-12-14T10:00:00.000Z",
  status: "PENDING",
  settlementSignature: null,
};
const createdSec = Date.parse(invoice.createdAt) / 1000;

/** A jsonParsed transaction that moves `received` USDC base units into the merchant's ATA. */
function paymentTx(opts: {
  memos?: string[];
  received?: string;
  err?: unknown;
  owner?: string;
  mint?: string;
  blockTime?: number;
}): ParsedTransactionWithMeta {
  const balance = (amount: string) => ({
    accountIndex: 1,
    mint: opts.mint ?? USDC,
    owner: opts.owner ?? MERCHANT,
    uiTokenAmount: { amount, decimals: 6, uiAmount: Number(amount) / 1e6, uiAmountString: String(Number(amount) / 1e6) },
  });
  return {
    slot: 1,
    blockTime: opts.blockTime ?? createdSec + 30,
    meta: {
      err: opts.err ?? null,
      fee: 5000,
      preBalances: [],
      postBalances: [],
      innerInstructions: [],
      preTokenBalances: [balance("1000000")],
      postTokenBalances: [balance(String(1_000_000 + Number(opts.received ?? "25000000")))],
      logMessages: [],
    },
    transaction: {
      signatures: ["sig"],
      message: {
        accountKeys: [
          { pubkey: new PublicKey(PAYER), signer: true, writable: true, source: "transaction" },
          { pubkey: new PublicKey(MERCHANT_ATA), signer: false, writable: true, source: "transaction" },
        ],
        instructions: (opts.memos ?? [`safesettle:${invoice.id}`]).map((parsed) => ({
          programId: MEMO_PROGRAM_ID,
          program: "spl-memo",
          parsed,
          stackHeight: null,
        })),
        recentBlockhash: "11111111111111111111111111111111",
      },
    },
  } as unknown as ParsedTransactionWithMeta;
}

describe("verifyPaymentTransaction", () => {
  it("accepts the exact invoice amount carrying this invoice's memo", () => {
    expect(verifyPaymentTransaction(paymentTx({}), invoice, USDC)).toMatchObject({ kind: "verified", receivedRaw: 25_000_000n });
  });

  it("rejects a memo naming a different invoice (no replaying another payment)", () => {
    const r = verifyPaymentTransaction(paymentTx({ memos: ["safesettle:someOtherInv1"] }), invoice, USDC);
    expect(r).toMatchObject({ kind: "rejected", reason: expect.stringMatching(/memo/) });
  });

  it("rejects a payment with no memo, or two SafeSettle memos", () => {
    expect(verifyPaymentTransaction(paymentTx({ memos: [] }), invoice, USDC).kind).toBe("rejected");
    expect(
      verifyPaymentTransaction(paymentTx({ memos: [`safesettle:${invoice.id}`, "safesettle:someOtherInv1"] }), invoice, USDC).kind,
    ).toBe("rejected");
  });

  it("rejects an underfunded payment, even by one base unit", () => {
    const r = verifyPaymentTransaction(paymentTx({ received: "24999999" }), invoice, USDC);
    expect(r).toMatchObject({ kind: "rejected", reason: expect.stringMatching(/less than/) });
  });

  it("rejects a failed transaction", () => {
    expect(verifyPaymentTransaction(paymentTx({ err: { InstructionError: [0, "Custom"] } }), invoice, USDC).kind).toBe("rejected");
  });

  it("rejects USDC landing in an account another wallet owns, or a non-USDC mint", () => {
    expect(verifyPaymentTransaction(paymentTx({ owner: PAYER }), invoice, USDC)).toMatchObject({
      kind: "rejected",
      reason: expect.stringMatching(/different wallet/),
    });
    expect(
      verifyPaymentTransaction(paymentTx({ mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" }), invoice, USDC).kind,
    ).toBe("rejected");
  });
});

describe("verifyPlainTransfer (memo-less Solana Pay scans)", () => {
  it("accepts only the exact amount after the invoice was created", () => {
    expect(verifyPlainTransfer(paymentTx({ memos: [] }), invoice, USDC).kind).toBe("verified");
    expect(verifyPlainTransfer(paymentTx({ memos: [], received: "25000001" }), invoice, USDC).kind).toBe("rejected");
    expect(verifyPlainTransfer(paymentTx({ memos: [], received: "24000000" }), invoice, USDC).kind).toBe("rejected");
    expect(verifyPlainTransfer(paymentTx({ memos: [], blockTime: createdSec - 3600 }), invoice, USDC).kind).toBe("rejected");
  });

  it("leaves a transfer that names an invoice to the memo check", () => {
    expect(verifyPlainTransfer(paymentTx({}), invoice, USDC).kind).toBe("rejected");
  });
});
