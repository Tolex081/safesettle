import "server-only";
import type { ParsedTransactionWithMeta, TokenBalance } from "@solana/web3.js";
import { getTokensMarketData } from "@/lib/coingecko/endpoints";
import { shortenAddress } from "@/lib/solana/address";
import { baseUnitsToDecimal, baseUnitsToUiNumber, baseUnitsToUsdc } from "@/lib/solana/amounts";
import type { PaymentReceipt } from "@/types/invoice";
import { isUsdcMint, knownTokenLabel, WSOL_ADDRESS } from "./tokens";

/** The receipt's USD figure is a nicety: never hold up settlement for it. */
const PRICE_TIMEOUT_MS = 4_000;

interface Spent {
  mint: string;
  raw: bigint;
  decimals: number;
}

export interface PaymentFacts {
  payerWallet: string;
  spent: Spent | null;
  feeLamports: bigint;
  blockTime: number | null;
}

/** Net change per mint across the token accounts \`owner\` holds in this transaction. */
function tokenDeltas(
  pre: readonly TokenBalance[] | null | undefined,
  post: readonly TokenBalance[] | null | undefined,
  owner: string,
): Map<string, { delta: bigint; decimals: number }> {
  const deltas = new Map<string, { delta: bigint; decimals: number }>();
  const add = (b: TokenBalance, sign: 1n | -1n) => {
    if (b.owner !== owner) return;
    const entry = deltas.get(b.mint) ?? { delta: 0n, decimals: b.uiTokenAmount.decimals };
    entry.delta += sign * BigInt(b.uiTokenAmount.amount);
    deltas.set(b.mint, entry);
  };
  for (const b of post ?? []) add(b, 1n);
  for (const b of pre ?? []) add(b, -1n);
  return deltas;
}

/**
 * What the payer gave up, read from balance changes: the fee payer is the payer, a token
 * whose balance fell is what they paid with, and failing that, SOL (native plus any
 * wrapped SOL, net of the network fee). Pure, so it can be tested against fixtures.
 */
export function extractPaymentFacts(tx: ParsedTransactionWithMeta): PaymentFacts | null {
  const meta = tx.meta;
  const payerKey = tx.transaction.message.accountKeys[0];
  if (!meta || !payerKey) return null;
  const payerWallet = payerKey.pubkey.toBase58();
  const feeLamports = BigInt(meta.fee);

  const deltas = tokenDeltas(meta.preTokenBalances, meta.postTokenBalances, payerWallet);
  const tokensSpent = [...deltas.entries()]
    .filter(([mint, d]) => mint !== WSOL_ADDRESS && d.delta < 0n)
    .map(([mint, d]) => ({ mint, raw: -d.delta, decimals: d.decimals }));
  // A payer rarely spends two tokens at once; if so, USDC (a direct payment) is the one.
  const token = tokensSpent.find((t) => isUsdcMint(t.mint)) ?? tokensSpent[0];

  let spent: Spent | null = token ?? null;
  if (!spent) {
    const lamportDelta = BigInt(meta.postBalances[0] ?? 0) - BigInt(meta.preBalances[0] ?? 0);
    const wrappedDelta = deltas.get(WSOL_ADDRESS)?.delta ?? 0n;
    const sol = -(lamportDelta + feeLamports) - wrappedDelta;
    if (sol > 0n) spent = { mint: WSOL_ADDRESS, raw: sol, decimals: 9 };
  }

  return { payerWallet, spent, feeLamports, blockTime: tx.blockTime ?? null };
}

async function priceOf(mint: string): Promise<{ symbol: string | null; priceUsd: number | null }> {
  try {
    const market = await Promise.race([
      getTokensMarketData([mint]),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), PRICE_TIMEOUT_MS)),
    ]);
    const attrs = market.get(mint)?.token.attributes;
    return { symbol: attrs?.symbol ?? null, priceUsd: attrs?.price_usd ?? null };
  } catch (error) {
    console.warn("[receipt] no CoinGecko price", error instanceof Error ? error.message : error);
    return { symbol: null, priceUsd: null };
  }
}

/**
 * The receipt for a verified payment. Returns null only when the transaction has no
 * metadata; a missing price leaves just the USD figure empty.
 */
export async function buildReceipt(tx: ParsedTransactionWithMeta, receivedRaw: bigint): Promise<PaymentReceipt | null> {
  const facts = extractPaymentFacts(tx);
  if (!facts) return null;

  let paidWith: PaymentReceipt["paidWith"] = null;
  let paidWithUsd: number | null = null;
  if (facts.spent) {
    const { mint, raw, decimals } = facts.spent;
    const amount = baseUnitsToDecimal(raw, decimals);
    const label = knownTokenLabel(mint);
    if (isUsdcMint(mint)) {
      paidWithUsd = baseUnitsToUiNumber(raw, decimals);
    } else {
      const market = await priceOf(mint);
      if (market.priceUsd !== null && market.priceUsd >= 0) paidWithUsd = baseUnitsToUiNumber(raw, decimals) * market.priceUsd;
      paidWith = { mint, symbol: (label?.symbol ?? market.symbol ?? shortenAddress(mint)).slice(0, 64), amount };
    }
    paidWith ??= { mint, symbol: label?.symbol ?? "USDC", amount };
  }

  return {
    payerWallet: facts.payerWallet,
    paidWith,
    paidWithUsd: paidWithUsd !== null && Number.isFinite(paidWithUsd) ? paidWithUsd : null,
    usdcDelivered: baseUnitsToUsdc(receivedRaw),
    networkFeeSol: baseUnitsToDecimal(facts.feeLamports, 9),
    paidAt: facts.blockTime ? new Date(facts.blockTime * 1000).toISOString() : null,
    verifiedAt: new Date().toISOString(),
  };
}
