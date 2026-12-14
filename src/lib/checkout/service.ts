import "server-only";
import { PublicKey, type ConfirmedSignatureInfo } from "@solana/web3.js";
import { createTransferCheckedInstruction } from "@solana/spl-token";
import { getInvoiceStore, INVOICE_MEMO_PREFIX, invoiceMemo } from "@/lib/invoice";
import { getExactOutQuote, getSwapInstructions } from "@/lib/jupiter/client";
import {
  CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS,
  CHECKOUT_PRIORITY_LEVEL,
  CHECKOUT_SWAP_MODE,
} from "@/lib/jupiter/constants";
import { isCheckoutEligible } from "@/lib/risk/scorer";
import { isOnCurveAddress, isValidSolanaAddress } from "@/lib/solana/address";
import { usdcToBaseUnits } from "@/lib/solana/amounts";
import { accountExists, deriveUsdcAta } from "@/lib/solana/ata";
import { getConnection, getUsdcMint } from "@/lib/solana/connection";
import { USDC_DECIMALS, USDC_TOKEN_PROGRAM_ID } from "@/lib/solana/constants";
import type { ConfirmPaymentRequest, ConfirmPaymentResult, PaymentInvoice } from "@/types/invoice";
import {
  MAX_SLIPPAGE_BPS,
  type JupiterQuoteResponse,
  type ParsedSwapBuildRequest,
  type ParsedSwapQuoteRequest,
  type SwapBuildResult,
  type SwapQuoteResult,
} from "@/types/swap";
import { CheckoutError } from "./errors";
import { assessCheckoutToken } from "./safety";
import { isUsdcMint } from "./tokens";
import {
  composeTransaction,
  createMerchantAtaInstruction,
  loadLookupTables,
  memoInstruction,
  readComputeUnitPrice,
  toInstruction,
} from "./transaction";
import { buildReceipt } from "./receipt";
import { receiptSafety, recordCheckoutSafety } from "./receipt-safety";
import { invoiceReference } from "./solana-pay";
import { fetchAndVerifyPayment, verifyPlainTransfer, type PaymentVerification } from "./verify";

// ── Shared checks ─────────────────────────────────────────────

async function loadInvoice(invoiceId: string): Promise<PaymentInvoice> {
  const invoice = await getInvoiceStore().get(invoiceId);
  if (!invoice) throw new CheckoutError("NOT_FOUND", "Invoice not found.");
  return invoice;
}

/** The invoice exists, is unpaid, and the payer is a real wallet that isn't the merchant. */
async function loadPayableInvoice(invoiceId: string, payerWallet: string): Promise<PaymentInvoice> {
  const invoice = await loadInvoice(invoiceId);
  if (invoice.status !== "PENDING") throw new CheckoutError("CONFLICT", "This invoice has already been paid.");
  if (!isOnCurveAddress(payerWallet)) {
    throw new CheckoutError("INVALID_REQUEST", "Payer must be a regular Solana wallet address", [
      { path: "payerWallet", message: "Not an on-curve wallet address" },
    ]);
  }
  if (payerWallet === invoice.merchantWallet) {
    throw new CheckoutError("INVALID_REQUEST", "The merchant wallet cannot pay its own invoice.");
  }
  // Guards against an invoice file edited by hand: the ATA must match the wallet.
  if (deriveUsdcAta(invoice.merchantWallet).toBase58() !== invoice.merchantUsdcAta) {
    throw new CheckoutError("INTERNAL_ERROR", "Invoice settlement account is inconsistent.");
  }
  return invoice;
}

/** The quote must deliver exactly the invoice amount of USDC, in ExactOut mode. */
function assertQuoteMatchesInvoice(quote: JupiterQuoteResponse, invoice: PaymentInvoice): void {
  const expected = usdcToBaseUnits(invoice.amountUsdc).toString();
  const problems: string[] = [];
  if (quote.outputMint !== getUsdcMint().toBase58()) problems.push("output token is not USDC");
  if (quote.outAmount !== expected) problems.push(`output is ${quote.outAmount}, invoice needs ${expected}`);
  if (quote.swapMode !== CHECKOUT_SWAP_MODE) problems.push("quote is not ExactOut");
  if (quote.slippageBps > MAX_SLIPPAGE_BPS) problems.push("slippage is above the allowed maximum");
  if (BigInt(quote.otherAmountThreshold) < BigInt(quote.inAmount)) problems.push("max input is below expected input");
  if (problems.length > 0) {
    throw new CheckoutError("INVALID_REQUEST", "Quote does not match this invoice. Refresh the quote.", [
      { path: "quote", message: problems.join("; ") },
    ]);
  }
}

export function priceImpactPercent(quote: JupiterQuoteResponse): number {
  const fraction = Number(quote.priceImpactPct);
  if (!Number.isFinite(fraction)) throw new CheckoutError("UPSTREAM_ERROR", "Jupiter returned an invalid price impact.");
  return Math.max(0, fraction * 100);
}

// ── Quote ─────────────────────────────────────────────────────

export async function quoteInvoicePayment(req: ParsedSwapQuoteRequest): Promise<SwapQuoteResult> {
  const invoice = await loadPayableInvoice(req.invoiceId, req.payerWallet);
  if (!isValidSolanaAddress(req.inputMint)) {
    throw new CheckoutError("INVALID_REQUEST", "Not a valid token mint", [{ path: "inputMint", message: "Invalid mint address" }]);
  }
  const amountRaw = usdcToBaseUnits(invoice.amountUsdc).toString();

  if (isUsdcMint(req.inputMint)) {
    return {
      kind: "direct",
      invoiceId: invoice.id,
      inputMint: req.inputMint,
      inputAmountRaw: amountRaw,
      maxInputAmountRaw: amountRaw,
      priceImpactPct: 0,
      safetyStatus: "SAFE",
      safetyReasons: [],
    };
  }

  const quote = await getExactOutQuote({
    inputMint: req.inputMint,
    outputMint: getUsdcMint().toBase58(),
    outAmount: BigInt(amountRaw),
    slippageBps: req.slippageBps,
  });
  assertQuoteMatchesInvoice(quote, invoice);
  if (quote.inputMint !== req.inputMint) {
    throw new CheckoutError("UPSTREAM_ERROR", "Jupiter quoted a different input token.");
  }

  const priceImpactPct = priceImpactPercent(quote);
  const safety = await assessCheckoutToken(req.inputMint, priceImpactPct);
  if (!isCheckoutEligible(safety.status)) {
    throw new CheckoutError(
      "UNSAFE_TOKEN",
      "This token is too risky or illiquid to pay with. Pick another token.",
      safety.reasons.map((message) => ({ path: "safety", message })),
    );
  }

  return {
    kind: "swap",
    invoiceId: invoice.id,
    inputMint: req.inputMint,
    quote,
    inputAmountRaw: quote.inAmount,
    maxInputAmountRaw: quote.otherAmountThreshold,
    priceImpactPct,
    safetyStatus: safety.status,
    safetyReasons: safety.reasons,
    liquidity: safety.liquidity,
  };
}

// ── Build ─────────────────────────────────────────────────────

/** Rough CU costs for the instructions we add, used only if simulation is unavailable. */
const CU_CREATE_ATA = 40_000;
const CU_MEMO = 15_000;
const CU_TRANSFER = 10_000;
const DIRECT_DEFAULT_MICROLAMPORTS = 10_000;
/** ~60s of slots (about 400ms each): twice the client's 30s quote refresh. */
const MAX_QUOTE_AGE_SLOTS = 150;

async function directPriorityMicroLamports(accounts: PublicKey[]): Promise<number> {
  try {
    const fees = await getConnection().getRecentPrioritizationFees({ lockedWritableAccounts: accounts });
    const nonZero = fees.map((f) => f.prioritizationFee).filter((f) => f > 0).sort((a, b) => a - b);
    const p75 = nonZero[Math.floor(nonZero.length * 0.75)];
    return Math.min(1_000_000, Math.max(1_000, p75 ?? DIRECT_DEFAULT_MICROLAMPORTS));
  } catch {
    return DIRECT_DEFAULT_MICROLAMPORTS;
  }
}

/**
 * Builds the payment transaction. Every lookup that does not depend on another runs at
 * the same time (RPC, CoinGecko, Jupiter, Redis): run one after another they added up to
 * several seconds before the wallet could open.
 */
export async function buildInvoicePayment(req: ParsedSwapBuildRequest): Promise<SwapBuildResult> {
  const invoice = await loadPayableInvoice(req.invoiceId, req.payerWallet);
  const connection = getConnection();
  const payer = new PublicKey(req.payerWallet);
  const usdcMint = getUsdcMint();
  const merchantWallet = new PublicKey(invoice.merchantWallet);
  const merchantAta = new PublicKey(invoice.merchantUsdcAta);
  const amountRaw = usdcToBaseUnits(invoice.amountUsdc);
  const memo = memoInstruction(invoiceMemo(invoice.id), payer);
  const blockhash = connection.getLatestBlockhash("confirmed");
  // Settled even if an earlier step throws, so it never becomes an unhandled rejection.
  blockhash.catch(() => undefined);

  // Jupiter assumes destinationTokenAccount exists, so create it first when it doesn't.
  const createAtaFor = (exists: boolean) =>
    exists ? [] : [createMerchantAtaInstruction({ payer, merchantAta, merchantWallet, usdcMint })];

  if (req.kind === "direct") {
    const payerAta = deriveUsdcAta(payer);
    const [merchantAtaExists, balance, microLamports] = await Promise.all([
      accountExists(connection, merchantAta),
      connection.getTokenAccountBalance(payerAta).catch(() => null),
      directPriorityMicroLamports([merchantAta, payerAta]),
    ]);
    if (!balance) throw new CheckoutError("INVALID_REQUEST", "This wallet has no USDC account to pay from.");
    if (BigInt(balance.value.amount) < amountRaw) {
      throw new CheckoutError("INVALID_REQUEST", `This wallet holds ${balance.value.uiAmountString ?? "0"} USDC, less than the ${invoice.amountUsdc} invoiced.`);
    }

    const [tx] = await Promise.all([
      composeTransaction({
        connection,
        payer,
        instructions: [
          ...createAtaFor(merchantAtaExists),
          createTransferCheckedInstruction(payerAta, usdcMint, merchantAta, payer, amountRaw, USDC_DECIMALS, [], USDC_TOKEN_PROGRAM_ID),
          memo,
        ],
        fallbackComputeUnits: CU_TRANSFER + CU_MEMO + (merchantAtaExists ? 0 : CU_CREATE_ATA) + 10_000,
        priorityFee: { kind: "microLamports", value: microLamports },
        blockhash,
      }),
      recordCheckoutSafety(invoice.id, { kind: "direct", inputMint: usdcMint.toBase58() }),
    ]);
    return {
      invoiceId: invoice.id,
      kind: "direct",
      swapTransactionBase64: tx.base64,
      recentBlockhash: tx.recentBlockhash,
      lastValidBlockHeight: tx.lastValidBlockHeight,
      createsMerchantAta: !merchantAtaExists,
    };
  }

  const { quote } = req;
  assertQuoteMatchesInvoice(quote, invoice);
  if (isUsdcMint(quote.inputMint)) {
    throw new CheckoutError("INVALID_REQUEST", "Pay with USDC directly — no swap needed.");
  }

  // The checks and the swap instructions are independent, so they are fetched together;
  // the instructions are only used once every check has passed.
  const swapInstructions = getSwapInstructions({
    userPublicKey: payer.toBase58(),
    quoteResponse: quote,
    destinationTokenAccount: merchantAta.toBase58(),
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: {
      priorityLevelWithMaxLamports: { maxLamports: CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS, priorityLevel: CHECKOUT_PRIORITY_LEVEL },
    },
  });
  swapInstructions.catch(() => undefined);

  const [merchantAtaExists, slot, safety] = await Promise.all([
    accountExists(connection, merchantAta),
    quote.contextSlot !== undefined ? connection.getSlot("confirmed").catch(() => null) : Promise.resolve(null),
    // Re-score server-side: the client's view of safety is never trusted.
    assessCheckoutToken(quote.inputMint, priceImpactPercent(quote)),
  ]);

  // A quote is a price at one slot. Refuse one that is far older than the 30s refresh,
  // so a stale tab cannot build a payment on a price the payer never saw updated.
  if (quote.contextSlot !== undefined && slot !== null && slot - quote.contextSlot > MAX_QUOTE_AGE_SLOTS) {
    throw new CheckoutError("INVALID_REQUEST", "This quote has expired. Refresh the quote and try again.");
  }
  if (!isCheckoutEligible(safety.status)) {
    throw new CheckoutError("UNSAFE_TOKEN", "This token is too risky or illiquid to pay with.", safety.reasons.map((message) => ({ path: "safety", message })));
  }
  if (safety.status === "HIGH_SLIPPAGE" && !req.acceptHighSlippage) {
    throw new CheckoutError("UNSAFE_TOKEN", "This token needs your explicit confirmation of the slippage risk before paying.", [
      { path: "acceptHighSlippage", message: "Must be true for HIGH_SLIPPAGE tokens" },
    ]);
  }

  const ixs = await swapInstructions;
  const lookupTables = await loadLookupTables(connection, ixs.addressLookupTableAddresses);
  const jupiterPrice = readComputeUnitPrice(ixs.computeBudgetInstructions);

  const composed = composeTransaction({
    connection,
    payer,
    blockhash,
    // Jupiter's compute-budget instructions are replaced: we re-size for the extra instructions.
    instructions: [
      ...createAtaFor(merchantAtaExists),
      ...ixs.setupInstructions.map(toInstruction),
      toInstruction(ixs.swapInstruction),
      ...(ixs.cleanupInstruction ? [toInstruction(ixs.cleanupInstruction)] : []),
      ...(ixs.otherInstructions ?? []).map(toInstruction),
      memo,
    ],
    lookupTables,
    fallbackComputeUnits: (ixs.computeUnitLimit ?? 400_000) + CU_MEMO + (merchantAtaExists ? 0 : CU_CREATE_ATA),
    priorityFee:
      ixs.prioritizationFeeLamports !== undefined
        ? { kind: "total", lamports: Math.min(ixs.prioritizationFeeLamports, CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS) }
        : { kind: "microLamports", value: jupiterPrice ?? DIRECT_DEFAULT_MICROLAMPORTS },
  });

  const [tx] = await Promise.all([
    composed,
    // For the receipt: the token, its quoted price impact and the figures it was scored on.
    recordCheckoutSafety(invoice.id, {
      kind: "swap",
      inputMint: quote.inputMint,
      priceImpactPct: priceImpactPercent(quote),
      safety,
    }),
  ]);

  return {
    invoiceId: invoice.id,
    kind: "swap",
    swapTransactionBase64: tx.base64,
    recentBlockhash: tx.recentBlockhash,
    lastValidBlockHeight: tx.lastValidBlockHeight,
    createsMerchantAta: !merchantAtaExists,
  };
}

// ── Confirm ───────────────────────────────────────────────────

const CONFIRM_ATTEMPTS = 3;
const CONFIRM_RETRY_MS = 1_500;

/**
 * Marks an invoice PAID only after reading the transaction from Solana and checking
 * it: success, this invoice's memo, and ≥ the invoice amount of USDC landing in the
 * merchant's ATA. The client's word is never enough.
 */
export async function confirmInvoicePayment({ invoiceId, signature }: ConfirmPaymentRequest): Promise<ConfirmPaymentResult> {
  const invoice = await loadInvoice(invoiceId);
  if (invoice.status === "PAID") {
    if (invoice.settlementSignature === signature) return { state: "PAID", invoice };
    throw new CheckoutError("CONFLICT", "This invoice was already settled by a different transaction.");
  }

  const connection = getConnection("confirmed");
  for (let attempt = 1; attempt <= CONFIRM_ATTEMPTS; attempt++) {
    const outcome = await fetchAndVerifyPayment(connection, signature, invoice, getUsdcMint().toBase58());
    if (outcome.kind === "rejected") throw new CheckoutError("INVALID_REQUEST", outcome.reason);
    if (outcome.kind === "verified") return settle(invoice, signature, outcome);
    if (attempt < CONFIRM_ATTEMPTS) await new Promise((r) => setTimeout(r, CONFIRM_RETRY_MS));
  }
  return {
    state: "PENDING",
    invoice,
    reason: "The transaction is not visible on Solana yet. It may still be confirming — check again in a few seconds.",
  };
}

/** Marks a verified payment PAID with its receipt; a different winning signature is a conflict. */
async function settle(
  invoice: PaymentInvoice,
  signature: string,
  outcome: Extract<PaymentVerification, { kind: "verified" }>,
): Promise<ConfirmPaymentResult> {
  const built = await buildReceipt(outcome.tx, outcome.receivedRaw).catch((error: unknown) => {
    console.warn("[confirm] receipt unavailable", error instanceof Error ? error.message : error);
    return null;
  });
  const safety = built
    ? await receiptSafety(invoice.id, built).catch((error: unknown) => {
        console.warn("[confirm] safety snapshot unavailable", error instanceof Error ? error.message : error);
        return null;
      })
    : null;
  const receipt = built ? { ...built, safety } : null;
  const updated = await getInvoiceStore().markPaid(invoice.id, signature, receipt);
  if (!updated) throw new CheckoutError("NOT_FOUND", "Invoice not found.");
  if (updated.settlementSignature !== signature) {
    throw new CheckoutError("CONFLICT", "This invoice was already settled by a different transaction.");
  }
  return { state: "PAID", invoice: updated };
}

// ── Detect (Solana Pay) ───────────────────────────────────────

/** Recent transactions carrying the invoice's reference key that are checked per poll. */
const DETECT_LOOKBACK = 10;
/** Recent transactions on the merchant's USDC account scanned for this invoice's memo. */
const DETECT_MERCHANT_LOOKBACK = 25;

/**
 * Finds a payment the page did not send itself and settles it, so the invoice turns Paid
 * wherever it was paid from. Two places are searched:
 *  - transactions carrying the invoice's Solana Pay reference key (a scanned QR code);
 *  - recent transactions on the merchant's USDC account whose memo names this invoice: a
 *    payment made through the checkout in another browser or on a phone, which has no
 *    reference key. The memo is listed with each signature, so only matches are fetched.
 * Every candidate passes the same checks as a confirmed checkout payment. Failures are
 * skipped, not fatal: anyone can attach a reference key or memo to an unrelated transfer.
 */
export async function detectInvoicePayment(invoiceId: string): Promise<ConfirmPaymentResult> {
  const invoice = await loadInvoice(invoiceId);
  if (invoice.status === "PAID") return { state: "PAID", invoice };

  const connection = getConnection("confirmed");
  const usdcMint = getUsdcMint().toBase58();
  const memo = invoiceMemo(invoice.id);
  const [byReference, byMerchant] = await Promise.all([
    connection.getSignaturesForAddress(invoiceReference(invoice.id), { limit: DETECT_LOOKBACK }, "confirmed"),
    connection
      .getSignaturesForAddress(new PublicKey(invoice.merchantUsdcAta), { limit: DETECT_MERCHANT_LOOKBACK }, "confirmed")
      .catch((error: unknown) => {
        console.warn("[detect] merchant account lookup failed", error instanceof Error ? error.message : error);
        return [];
      }),
  ]);

  const candidates = new Map<string, number>();
  for (const entry of byReference) if (!entry.err) candidates.set(entry.signature, entry.slot);
  for (const entry of byMerchant) {
    if (!entry.err && entry.memo?.includes(memo)) candidates.set(entry.signature, entry.slot);
  }
  // Oldest first, so the transaction that paid first settles the invoice.
  const ordered = [...candidates].sort((a, b) => a[1] - b[1]).map(([signature]) => signature);
  for (const signature of ordered) {
    const outcome = await fetchAndVerifyPayment(connection, signature, invoice, usdcMint);
    if (outcome.kind === "verified") return settle(invoice, signature, outcome);
  }
  const plain = await detectPlainTransfer(connection, invoice, usdcMint, [...byReference, ...byMerchant]);
  return plain ?? { state: "PENDING", invoice, reason: "No payment yet." };
}

/** Memo-less transfers fetched per poll when looking for a payment matched by amount. */
const DETECT_PLAIN_MAX_FETCH = 4;
/** The merchant's invoices looked at to decide which open invoice a plain transfer pays. */
const MERCHANT_INVOICE_LOOKBACK = 50;
/** Block times are estimates: an invoice created this soon after a transfer may still be its target. */
const CLOCK_GRACE_S = 15;

/**
 * The fallback for wallets that send a scanned QR code as a plain transfer, without the
 * memo or reference key (see verifyPlainTransfer). Such a transfer pays the newest of the
 * merchant's unpaid invoices for that exact amount created before it landed, whichever
 * page asks first, and a claim on its signature stops it from settling a second invoice.
 */
async function detectPlainTransfer(
  connection: ReturnType<typeof getConnection>,
  invoice: PaymentInvoice,
  usdcMint: string,
  entries: ConfirmedSignatureInfo[],
): Promise<ConfirmPaymentResult | null> {
  const createdSec = Math.floor(Date.parse(invoice.createdAt) / 1000);
  const seen = new Set<string>();
  const candidates = entries
    .filter((e) => !e.err && !e.memo?.includes(INVOICE_MEMO_PREFIX) && (e.blockTime ?? 0) >= createdSec - CLOCK_GRACE_S)
    .filter((e) => !seen.has(e.signature) && Boolean(seen.add(e.signature)))
    .sort((a, b) => a.slot - b.slot)
    .slice(0, DETECT_PLAIN_MAX_FETCH);
  if (candidates.length === 0) return null;

  const store = getInvoiceStore();
  const expected = usdcToBaseUnits(invoice.amountUsdc);
  let openInvoices: PaymentInvoice[] | null | undefined;
  for (const { signature } of candidates) {
    const outcome = await fetchAndVerifyPayment(connection, signature, invoice, usdcMint, verifyPlainTransfer);
    if (outcome.kind !== "verified") continue;

    openInvoices ??= await store
      .listByWallet(invoice.merchantWallet, MERCHANT_INVOICE_LOOKBACK)
      .then((list) => list.created.filter((i) => i.status === "PENDING" && usdcToBaseUnits(i.amountUsdc) === expected))
      .catch((error: unknown) => {
        console.warn("[detect] merchant invoices unavailable", error instanceof Error ? error.message : error);
        return null;
      });
    const landedMs = ((outcome.tx.blockTime ?? 0) + CLOCK_GRACE_S) * 1000;
    const target = (openInvoices ?? [invoice])
      .filter((i) => Date.parse(i.createdAt) <= landedMs)
      .reduce<PaymentInvoice | null>((newest, i) => (!newest || i.createdAt > newest.createdAt ? i : newest), null);
    // Unknown store state: this invoice is a fair target; the claim below still guards it.
    if (target && target.id !== invoice.id) continue;

    if ((await store.claimSignature(signature, invoice.id)) !== invoice.id) continue;
    return settle(invoice, signature, outcome);
  }
  return null;
}
