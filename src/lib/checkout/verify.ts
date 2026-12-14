import "server-only";
import type { Connection, ParsedTransactionWithMeta, TokenBalance } from "@solana/web3.js";
import { INVOICE_MEMO_PREFIX, invoiceMemo } from "@/lib/invoice";
import { usdcToBaseUnits } from "@/lib/solana/amounts";
import { MAX_SUPPORTED_TRANSACTION_VERSION } from "@/lib/solana/constants";
import type { PaymentInvoice } from "@/types/invoice";
import { MEMO_PROGRAM_ID, MEMO_V1_PROGRAM_ID } from "./transaction";

export type PaymentVerification =
  | { kind: "not_found" }
  | { kind: "rejected"; reason: string }
  | { kind: "verified"; receivedRaw: bigint; tx: ParsedTransactionWithMeta };

const MEMO_PROGRAMS = new Set([MEMO_PROGRAM_ID.toBase58(), MEMO_V1_PROGRAM_ID.toBase58()]);

/** All memo strings in the transaction's top-level and inner instructions. */
export function extractMemos(tx: ParsedTransactionWithMeta): string[] {
  const all = [
    ...tx.transaction.message.instructions,
    ...(tx.meta?.innerInstructions ?? []).flatMap((inner) => inner.instructions),
  ];
  const memos: string[] = [];
  for (const ix of all) {
    if (!MEMO_PROGRAMS.has(ix.programId.toBase58())) continue;
    if ("parsed" in ix && typeof ix.parsed === "string") memos.push(ix.parsed);
  }
  return memos;
}

/** Full account list, including addresses loaded from lookup tables. */
function accountKeysOf(tx: ParsedTransactionWithMeta): string[] {
  const keys = tx.transaction.message.accountKeys;
  const list = keys.map((k) => k.pubkey.toBase58());
  // jsonParsed normally lists loaded addresses already (with source "lookupTable").
  const includesLoaded = keys.some((k) => k.source === "lookupTable");
  const loaded = tx.meta?.loadedAddresses;
  if (!includesLoaded && loaded) {
    list.push(...loaded.writable.map((k) => k.toBase58()), ...loaded.readonly.map((k) => k.toBase58()));
  }
  return list;
}

function balanceAt(balances: readonly TokenBalance[] | null | undefined, index: number) {
  return balances?.find((b) => b.accountIndex === index);
}

/**
 * Pure check of a fetched transaction against an invoice. Separate from the RPC call
 * so it can be tested against fixtures.
 *
 * Accepts only if: the transaction succeeded, it carries exactly one SafeSettle memo and
 * that memo names this invoice, and the merchant's USDC ATA (correct mint and owner)
 * gained at least the invoice amount.
 */
export function verifyPaymentTransaction(
  tx: ParsedTransactionWithMeta,
  invoice: PaymentInvoice,
  usdcMint: string,
): PaymentVerification {
  const meta = tx.meta;
  if (!meta) return { kind: "rejected", reason: "The RPC node returned no execution metadata for this transaction." };
  if (meta.err) return { kind: "rejected", reason: "This transaction failed on-chain, so no funds moved." };

  const ours = extractMemos(tx).filter((m) => m.startsWith(INVOICE_MEMO_PREFIX));
  if (ours.length !== 1 || ours[0] !== invoiceMemo(invoice.id)) {
    return { kind: "rejected", reason: "This transaction does not carry this invoice's payment memo." };
  }

  const received = merchantUsdcReceived(tx, invoice, usdcMint);
  if (typeof received === "string") return { kind: "rejected", reason: received };
  const expected = usdcToBaseUnits(invoice.amountUsdc);
  if (received < expected) {
    return { kind: "rejected", reason: `The merchant received ${received} base units of USDC, less than the ${expected} invoiced.` };
  }
  return { kind: "verified", receivedRaw: received, tx };
}

/**
 * Some wallets turn a scanned Solana Pay QR code into a plain transfer and drop its memo
 * and reference key (Phantom's scanner did, on mainnet, in December 2026). Such a payment
 * can only be recognised by what it did: accepted if it succeeded, carries no SafeSettle
 * memo (one naming an invoice belongs to that invoice), landed after the invoice was
 * created, and paid the merchant's USDC account (correct mint and owner) exactly the
 * invoice amount. The caller decides which open invoice it belongs to.
 */
export function verifyPlainTransfer(
  tx: ParsedTransactionWithMeta,
  invoice: PaymentInvoice,
  usdcMint: string,
): PaymentVerification {
  const meta = tx.meta;
  if (!meta || meta.err) return { kind: "rejected", reason: "The transaction failed or has no execution metadata." };
  if (extractMemos(tx).some((m) => m.startsWith(INVOICE_MEMO_PREFIX))) {
    return { kind: "rejected", reason: "This transaction names an invoice in its memo." };
  }
  const createdSec = Math.floor(Date.parse(invoice.createdAt) / 1000);
  if (!tx.blockTime || tx.blockTime < createdSec - PLAIN_TRANSFER_CLOCK_GRACE_S) {
    return { kind: "rejected", reason: "This transfer was made before the invoice existed." };
  }
  const received = merchantUsdcReceived(tx, invoice, usdcMint);
  if (typeof received === "string") return { kind: "rejected", reason: received };
  if (received !== usdcToBaseUnits(invoice.amountUsdc)) {
    return { kind: "rejected", reason: "The transfer is not exactly the invoice amount." };
  }
  return { kind: "verified", receivedRaw: received, tx };
}

/** Block times are estimates: allow this much before the invoice's creation time. */
const PLAIN_TRANSFER_CLOCK_GRACE_S = 15;

/** USDC base units the merchant's account gained in the transaction, or why it can't be trusted. */
function merchantUsdcReceived(tx: ParsedTransactionWithMeta, invoice: PaymentInvoice, usdcMint: string): bigint | string {
  const meta = tx.meta;
  if (!meta) return "The RPC node returned no execution metadata for this transaction.";
  const index = accountKeysOf(tx).indexOf(invoice.merchantUsdcAta);
  if (index < 0) return "This transaction does not touch the merchant's USDC account.";

  const post = balanceAt(meta.postTokenBalances, index);
  if (!post || post.mint !== usdcMint) return "The merchant account in this transaction is not a USDC account.";
  // Legacy SPL Token accounts (USDC's program) can have their owner reassigned, so the
  // ATA address alone does not prove who controls the funds: require the owner to match.
  if (post.owner !== invoice.merchantWallet) {
    return post.owner === undefined
      ? "The RPC node did not report who owns the receiving USDC account; try verifying again."
      : "The USDC account in this transaction belongs to a different wallet.";
  }

  const pre = balanceAt(meta.preTokenBalances, index);
  return BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? "0");
}

export async function fetchAndVerifyPayment(
  connection: Connection,
  signature: string,
  invoice: PaymentInvoice,
  usdcMint: string,
  verify: typeof verifyPaymentTransaction = verifyPaymentTransaction,
): Promise<PaymentVerification> {
  let tx: ParsedTransactionWithMeta | null;
  try {
    tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: MAX_SUPPORTED_TRANSACTION_VERSION,
    });
  } catch (error) {
    // The node refusing the signature itself is the payer's input, not an outage.
    if (error instanceof Error && /Invalid param/i.test(error.message)) {
      return { kind: "rejected", reason: "That is not a valid Solana transaction signature." };
    }
    throw error;
  }
  return tx ? verify(tx, invoice, usdcMint) : { kind: "not_found" };
}
