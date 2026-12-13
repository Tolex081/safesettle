import "server-only";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { ASSOCIATED_TOKEN_PROGRAM_ID, USDC_TOKEN_PROGRAM_ID } from "@/lib/solana/constants";
import type { JupiterInstruction } from "@/types/swap";
import { CheckoutError } from "./errors";

/** SPL Memo program v2 (v1 is also accepted when verifying). */
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const MEMO_V1_PROGRAM_ID = new PublicKey("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo");

const MAX_COMPUTE_UNITS = 1_400_000;
/** Solana's packet limit for a serialized transaction. */
const MAX_TRANSACTION_BYTES = 1232;
/** ComputeBudget instruction discriminators. */
const SET_COMPUTE_UNIT_PRICE = 3;

export function toInstruction(ix: JupiterInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data, "base64"),
  });
}

/** Reads microLamports from a Jupiter SetComputeUnitPrice instruction, if present. */
export function readComputeUnitPrice(ixs: readonly JupiterInstruction[]): number | null {
  for (const ix of ixs) {
    if (ix.programId !== ComputeBudgetProgram.programId.toBase58()) continue;
    const data = Buffer.from(ix.data, "base64");
    if (data.length >= 9 && data[0] === SET_COMPUTE_UNIT_PRICE) return Number(data.readBigUInt64LE(1));
  }
  return null;
}

export function memoInstruction(memo: string, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    // The payer co-signs the memo, binding it to the paying wallet.
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, "utf8"),
  });
}

/** Creates the merchant's USDC ATA if missing; a no-op when it already exists. */
export function createMerchantAtaInstruction(params: {
  payer: PublicKey;
  merchantAta: PublicKey;
  merchantWallet: PublicKey;
  usdcMint: PublicKey;
}): TransactionInstruction {
  return createAssociatedTokenAccountIdempotentInstruction(
    params.payer,
    params.merchantAta,
    params.merchantWallet,
    params.usdcMint,
    USDC_TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
}

export async function loadLookupTables(connection: Connection, addresses: readonly string[]) {
  if (addresses.length === 0) return [];
  const keys = addresses.map((a) => new PublicKey(a));
  const infos = await connection.getMultipleAccountsInfo(keys);
  return infos.map((info, i) => {
    const key = keys[i] as PublicKey;
    if (!info) throw new CheckoutError("UPSTREAM_ERROR", "A lookup table for this route no longer exists. Refresh the quote.");
    return new AddressLookupTableAccount({ key, state: AddressLookupTableAccount.deserialize(info.data) });
  });
}

/** Turns a failed simulation into a message a payer can act on. */
function describeSimulationFailure(err: unknown, logs: readonly string[]): string {
  const text = `${JSON.stringify(err)} ${logs.join(" ")}`;
  if (/AccountNotFound|no record of a prior credit/i.test(text)) {
    return "Your wallet needs a little SOL to pay network fees.";
  }
  if (/insufficient (funds|lamports)/i.test(text)) {
    return "Your wallet doesn't hold enough of this token (or SOL for fees) to cover the maximum spend.";
  }
  // SPL Token error 17 (0x11): an issuer (e.g. Circle for USDC) froze one of the accounts.
  if (/Account is frozen|custom program error: 0x11\b/i.test(text)) {
    return "A token account in this transaction is frozen by its issuer, so it cannot send or receive this token. Nothing was sent.";
  }
  // Jupiter v6 error 6001 (0x1771) is SlippageToleranceExceeded.
  if (/SlippageToleranceExceeded|custom program error: 0x1771|"Custom":6001/i.test(text)) {
    return "The price moved beyond your slippage tolerance. Refresh the quote and try again.";
  }
  return "The payment transaction failed simulation. Refresh the quote, or try another token.";
}

export type PriorityFee =
  /** Total priority fee budget in lamports (Jupiter's estimate), spread over the final CU limit. */
  | { kind: "total"; lamports: number }
  | { kind: "microLamports"; value: number };

export interface ComposeParams {
  connection: Connection;
  payer: PublicKey;
  /** Everything except compute-budget instructions, in execution order. */
  instructions: TransactionInstruction[];
  lookupTables?: AddressLookupTableAccount[];
  /** CU limit used if simulation is unavailable. */
  fallbackComputeUnits: number;
  priorityFee: PriorityFee;
  /** A blockhash request started earlier, so it can run alongside other lookups. */
  blockhash?: Promise<{ blockhash: string; lastValidBlockHeight: number }>;
}

export interface ComposedTransaction {
  base64: string;
  recentBlockhash: string;
  lastValidBlockHeight: number;
}

function compile(params: ComposeParams, blockhash: string, computeUnits: number, microLamports: number) {
  const message = new TransactionMessage({
    payerKey: params.payer,
    recentBlockhash: blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports }),
      ...params.instructions,
    ],
  }).compileToV0Message(params.lookupTables ?? []);
  return new VersionedTransaction(message);
}

function microLamportsFor(fee: PriorityFee, computeUnits: number): number {
  return fee.kind === "microLamports"
    ? Math.max(0, Math.floor(fee.value))
    : Math.max(0, Math.floor((fee.lamports * 1_000_000) / computeUnits));
}

/**
 * Builds the unsigned v0 transaction: simulate once at the max CU limit to measure real
 * usage (and catch failures before the wallet prompts), then size the CU limit at
 * usage + 15% and spread the priority fee over it.
 */
export async function composeTransaction(params: ComposeParams): Promise<ComposedTransaction> {
  const { connection } = params;
  const { blockhash, lastValidBlockHeight } = await (params.blockhash ?? connection.getLatestBlockhash("confirmed"));

  let computeUnits = Math.min(MAX_COMPUTE_UNITS, params.fallbackComputeUnits);
  const probe = compile(params, blockhash, MAX_COMPUTE_UNITS, microLamportsFor(params.priorityFee, MAX_COMPUTE_UNITS));

  let simulated: Awaited<ReturnType<Connection["simulateTransaction"]>> | null = null;
  try {
    simulated = await connection.simulateTransaction(probe, {
      sigVerify: false,
      replaceRecentBlockhash: true,
      commitment: "confirmed",
    });
  } catch (error) {
    // RPC hiccup: fall back to the estimate rather than blocking the payment.
    console.warn("[checkout] simulation unavailable, using fallback compute units", error);
  }

  if (simulated) {
    const { err, logs, unitsConsumed } = simulated.value;
    if (err) {
      console.warn("[checkout] simulation failed", JSON.stringify(err), logs?.slice(-8));
      throw new CheckoutError("INVALID_REQUEST", describeSimulationFailure(err, logs ?? []));
    }
    if (unitsConsumed) {
      computeUnits = Math.min(MAX_COMPUTE_UNITS, Math.ceil(unitsConsumed * 1.15) + 5_000);
    }
  }

  const tx = compile(params, blockhash, computeUnits, microLamportsFor(params.priorityFee, computeUnits));
  let bytes: Uint8Array;
  try {
    bytes = tx.serialize();
  } catch {
    bytes = new Uint8Array(MAX_TRANSACTION_BYTES + 1);
  }
  if (bytes.length > MAX_TRANSACTION_BYTES) {
    throw new CheckoutError(
      "UPSTREAM_ERROR",
      "This swap route is too large to fit in one transaction with the settlement memo. Refresh the quote or pick another token.",
    );
  }

  return { base64: Buffer.from(bytes).toString("base64"), recentBlockhash: blockhash, lastValidBlockHeight };
}
