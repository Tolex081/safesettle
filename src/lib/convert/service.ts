import "server-only";
import { PublicKey } from "@solana/web3.js";
import { CheckoutError } from "@/lib/checkout/errors";
import { assessCheckoutToken } from "@/lib/checkout/safety";
import { priceImpactPercent } from "@/lib/checkout/service";
import { isUsdcMint } from "@/lib/checkout/tokens";
import {
  composeTransaction,
  createMerchantAtaInstruction,
  loadLookupTables,
  readComputeUnitPrice,
  toInstruction,
} from "@/lib/checkout/transaction";
import { getExactInQuote, getSwapInstructions, JupiterApiError } from "@/lib/jupiter/client";
import { CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS, CHECKOUT_PRIORITY_LEVEL } from "@/lib/jupiter/constants";
import { isOnCurveAddress, isValidSolanaAddress } from "@/lib/solana/address";
import { accountExists, deriveUsdcAta } from "@/lib/solana/ata";
import { getConnection, getUsdcMint } from "@/lib/solana/connection";
import {
  MAX_CONVERT_PRICE_IMPACT_PCT,
  type ConvertBuildResult,
  type ConvertQuoteResult,
  type ParsedConvertBuildRequest,
  type ParsedConvertQuoteRequest,
} from "@/types/convert";
import { MAX_SLIPPAGE_BPS, type JupiterQuoteResponse } from "@/types/swap";

/** ~60s of slots: twice the client's 30s quote refresh, as at checkout. */
const MAX_QUOTE_AGE_SLOTS = 150;
const CU_CREATE_ATA = 40_000;
const DEFAULT_MICROLAMPORTS = 10_000;

function assertOwner(owner: string): void {
  if (!isOnCurveAddress(owner)) {
    throw new CheckoutError("INVALID_REQUEST", "The owner must be a regular Solana wallet address", [
      { path: "owner", message: "Not an on-curve wallet address" },
    ]);
  }
}

/** Sells exactly the requested amount of `inputMint` for USDC, within the slippage cap. */
function assertConvertQuote(quote: JupiterQuoteResponse, inputMint: string, amountRaw?: string): void {
  const problems: string[] = [];
  if (quote.inputMint !== inputMint) problems.push("input token does not match");
  if (quote.outputMint !== getUsdcMint().toBase58()) problems.push("output token is not USDC");
  if (quote.swapMode !== "ExactIn") problems.push("quote is not ExactIn");
  if (amountRaw !== undefined && quote.inAmount !== amountRaw) problems.push(`input is ${quote.inAmount}, requested ${amountRaw}`);
  if (quote.slippageBps > MAX_SLIPPAGE_BPS) problems.push("slippage is above the allowed maximum");
  if (BigInt(quote.otherAmountThreshold) > BigInt(quote.outAmount)) problems.push("minimum output is above expected output");
  if (problems.length > 0) {
    throw new CheckoutError("INVALID_REQUEST", "Quote does not match this conversion. Refresh the quote.", [
      { path: "quote", message: problems.join("; ") },
    ]);
  }
}

function assertImpactWithinCap(priceImpactPct: number): void {
  if (priceImpactPct > MAX_CONVERT_PRICE_IMPACT_PCT) {
    throw new CheckoutError(
      "UNSAFE_TOKEN",
      `Selling this much would move the price by ${priceImpactPct.toFixed(1)}%, more than the ${MAX_CONVERT_PRICE_IMPACT_PCT}% SafeSettle allows. Try a smaller amount.`,
    );
  }
}

// ── Quote ─────────────────────────────────────────────────────

export async function quoteConversion(req: ParsedConvertQuoteRequest): Promise<ConvertQuoteResult> {
  assertOwner(req.owner);
  if (!isValidSolanaAddress(req.inputMint)) {
    throw new CheckoutError("INVALID_REQUEST", "Not a valid token mint", [{ path: "inputMint", message: "Invalid mint address" }]);
  }
  if (isUsdcMint(req.inputMint)) throw new CheckoutError("INVALID_REQUEST", "This token is already USDC.");

  let quote: JupiterQuoteResponse;
  try {
    quote = await getExactInQuote({
      inputMint: req.inputMint,
      outputMint: getUsdcMint().toBase58(),
      inAmount: BigInt(req.amountRaw),
      slippageBps: req.slippageBps,
    });
  } catch (error) {
    if (error instanceof JupiterApiError && error.isNoRoute) {
      throw new CheckoutError(
        "UNSAFE_TOKEN",
        "Jupiter found no route to sell this token for USDC. It may have no tradable pool right now.",
      );
    }
    throw error;
  }
  assertConvertQuote(quote, req.inputMint, req.amountRaw);

  const priceImpactPct = priceImpactPercent(quote);
  assertImpactWithinCap(priceImpactPct);
  const safety = await assessCheckoutToken(req.inputMint, priceImpactPct);

  return {
    inputMint: req.inputMint,
    inputAmountRaw: quote.inAmount,
    expectedUsdcRaw: quote.outAmount,
    minUsdcRaw: quote.otherAmountThreshold,
    priceImpactPct,
    safetyStatus: safety.status,
    safetyReasons: safety.reasons,
    quote,
  };
}

// ── Build ─────────────────────────────────────────────────────

/**
 * An unsigned v0 transaction that sells the quoted amount into the owner's own USDC
 * account, opening that account first if needed. The server re-scores the token on the
 * quote: anything short of SAFE needs the owner's explicit `acceptRisk`.
 */
export async function buildConversion(req: ParsedConvertBuildRequest): Promise<ConvertBuildResult> {
  assertOwner(req.owner);
  const { quote } = req;
  if (isUsdcMint(quote.inputMint)) throw new CheckoutError("INVALID_REQUEST", "This token is already USDC.");
  assertConvertQuote(quote, quote.inputMint);

  const connection = getConnection();
  if (quote.contextSlot !== undefined) {
    const slot = await connection.getSlot("confirmed").catch(() => null);
    if (slot !== null && slot - quote.contextSlot > MAX_QUOTE_AGE_SLOTS) {
      throw new CheckoutError("INVALID_REQUEST", "This quote has expired. Refresh the quote and try again.");
    }
  }

  const priceImpactPct = priceImpactPercent(quote);
  assertImpactWithinCap(priceImpactPct);
  const safety = await assessCheckoutToken(quote.inputMint, priceImpactPct);
  if (safety.status !== "SAFE" && !req.acceptRisk) {
    throw new CheckoutError("UNSAFE_TOKEN", "Confirm the slippage and liquidity risk before converting this token.", [
      { path: "acceptRisk", message: `Must be true for ${safety.status} tokens` },
      ...safety.reasons.map((message) => ({ path: "safety", message })),
    ]);
  }

  const owner = new PublicKey(req.owner);
  const usdcMint = getUsdcMint();
  const ownerUsdc = deriveUsdcAta(owner);
  const hasUsdcAccount = await accountExists(connection, ownerUsdc);

  const ixs = await getSwapInstructions({
    userPublicKey: owner.toBase58(),
    quoteResponse: quote,
    destinationTokenAccount: ownerUsdc.toBase58(),
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: {
      priorityLevelWithMaxLamports: { maxLamports: CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS, priorityLevel: CHECKOUT_PRIORITY_LEVEL },
    },
  });
  const lookupTables = await loadLookupTables(connection, ixs.addressLookupTableAddresses);
  const jupiterPrice = readComputeUnitPrice(ixs.computeBudgetInstructions);

  const tx = await composeTransaction({
    connection,
    payer: owner,
    instructions: [
      // Jupiter assumes destinationTokenAccount exists; the owner opens their own when it doesn't.
      ...(hasUsdcAccount
        ? []
        : [createMerchantAtaInstruction({ payer: owner, merchantAta: ownerUsdc, merchantWallet: owner, usdcMint })]),
      ...ixs.setupInstructions.map(toInstruction),
      toInstruction(ixs.swapInstruction),
      ...(ixs.cleanupInstruction ? [toInstruction(ixs.cleanupInstruction)] : []),
      ...(ixs.otherInstructions ?? []).map(toInstruction),
    ],
    lookupTables,
    fallbackComputeUnits: (ixs.computeUnitLimit ?? 400_000) + (hasUsdcAccount ? 0 : CU_CREATE_ATA),
    priorityFee:
      ixs.prioritizationFeeLamports !== undefined
        ? { kind: "total", lamports: Math.min(ixs.prioritizationFeeLamports, CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS) }
        : { kind: "microLamports", value: jupiterPrice ?? DEFAULT_MICROLAMPORTS },
  });

  return {
    swapTransactionBase64: tx.base64,
    recentBlockhash: tx.recentBlockhash,
    lastValidBlockHeight: tx.lastValidBlockHeight,
    createsUsdcAccount: !hasUsdcAccount,
  };
}
