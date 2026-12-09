import "server-only";
import type { Connection, ParsedTransactionWithMeta, TokenBalance } from "@solana/web3.js";
import { INVOICE_MEMO_PREFIX, invoiceMemo } from "@/lib/invoice";
import { usdcToBaseUnits } from "@/lib/solana/amounts";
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

  const index = accountKeysOf(tx).indexOf(invoice.merchantUsdcAta);
  if (index < 0) return { kind: "rejected", reason: "This transaction does not touch the merchant's USDC account." };

  const post = balanceAt(meta.postTokenBalances, index);
  if (!post || post.mint !== usdcMint) {
    return { kind: "rejected", reason: "The merchant account in this transaction is not a USDC account." };
  }
  // Legacy SPL Token accounts (USDC's program) can have their owner reassigned, so the
  // ATA address alone does not prove who controls the funds: require the owner to match.
  if (post.owner !== invoice.merchantWallet) {
    return {
      kind: "rejected",
      reason:
        post.owner === undefined
          ? "The RPC node did not report who owns the receiving USDC account; try verifying again."
          : "The USDC account in this transaction belongs to a different wallet.",
    };
  }

  const pre = balanceAt(meta.preTokenBalances, index);
  const received = BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? "0");
  const expected = usdcToBaseUnits(invoice.amountUsdc);
  if (received < expected) {
    return { kind: "rejected", reason: `The merchant received ${received} base units of USDC, less than the ${expected} invoiced.` };
  }
  return { kind: "verified", receivedRaw: received, tx };
}

export async function fetchAndVerifyPayment(
  connection: Connection,
  signature: string,
  invoice: PaymentInvoice,
  usdcMint: string,
): Promise<PaymentVerification> {
  let tx: ParsedTransactionWithMeta | null;
  try {
    tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
  } catch (error) {
    // The node refusing the signature itself is the payer's input, not an outage.
    if (error instanceof Error && /Invalid param/i.test(error.message)) {
      return { kind: "rejected", reason: "That is not a valid Solana transaction signature." };
    }
    throw error;
  }
  return tx ? verifyPaymentTransaction(tx, invoice, usdcMint) : { kind: "not_found" };
}
