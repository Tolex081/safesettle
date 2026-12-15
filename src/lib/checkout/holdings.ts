import "server-only";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getTokensMarketData, type TokenMarketData } from "@/lib/coingecko/endpoints";
import { MissingEnvError } from "@/lib/env/server";
import { assessTokenSafety } from "@/lib/risk/scorer";
import { classifyToken } from "@/lib/risk/token-class";
import { shortenAddress } from "@/lib/solana/address";
import { baseUnitsToUiNumber } from "@/lib/solana/amounts";
import { deriveAta } from "@/lib/solana/ata";
import { getConnection } from "@/lib/solana/connection";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@/lib/solana/constants";
import { isTokenizedStock } from "@/lib/tokenized-stock";
import type { CheckoutHoldingsResult, CheckoutToken } from "@/types/checkout";
import type { TokenProgram } from "@/types/wallet";
import { BASE_ASSET_MINTS, isUsdcMint, knownTokenLabel, SOL_FEE_RESERVE_LAMPORTS, WSOL_ADDRESS } from "./tokens";

/** Tokens returned to the picker, after sorting by value. */
const MAX_TOKENS = 50;
/** Positions sent to CoinGecko for prices (2 chunked calls); known tokens go first. */
const MAX_MARKET_LOOKUPS = 100;

const parsedTokenAccountSchema = z.looseObject({
  parsed: z.looseObject({
    info: z.looseObject({
      mint: z.string(),
      owner: z.string(),
      tokenAmount: z.looseObject({ amount: z.string().regex(/^\d+$/), decimals: z.number().int().min(0).max(255) }),
    }),
  }),
});

interface RawPosition {
  mint: string;
  program: TokenProgram;
  amount: bigint;
  decimals: number;
}

async function readPositions(owner: PublicKey) {
  const connection = getConnection();
  const programs: [TokenProgram, PublicKey][] = [
    ["spl-token", TOKEN_PROGRAM_ID],
    ["token-2022", TOKEN_2022_PROGRAM_ID],
  ];
  const [lamports, ...byProgram] = await Promise.all([
    connection.getBalance(owner),
    ...programs.map(([, programId]) => connection.getParsedTokenAccountsByOwner(owner, { programId })),
  ]);

  const positions: RawPosition[] = [];
  byProgram.forEach((res, i) => {
    const [program, programId] = programs[i] as [TokenProgram, PublicKey];
    for (const { pubkey, account } of res.value) {
      const parsed = parsedTokenAccountSchema.safeParse(account.data);
      if (!parsed.success) continue;
      const { mint, tokenAmount } = parsed.data.parsed.info;
      const amount = BigInt(tokenAmount.amount);
      if (amount === 0n || mint === WSOL_ADDRESS) continue;
      // Jupiter and TransferChecked spend from the associated token account only.
      if (!deriveAta({ owner, mint, tokenProgramId: programId }).equals(pubkey)) continue;
      positions.push({ mint, program, amount, decimals: tokenAmount.decimals });
    }
  });
  return { lamports: BigInt(lamports), positions };
}

function toCheckoutToken(pos: RawPosition, market: TokenMarketData | undefined, isNativeSol: boolean): CheckoutToken {
  const attrs = market?.token.attributes;
  const label = knownTokenLabel(pos.mint);
  const balanceUi = baseUnitsToUiNumber(pos.amount, pos.decimals);
  const priceUsd = attrs?.price_usd ?? null;
  const usdc = isUsdcMint(pos.mint);

  const poolReserveUsd = market?.topPool?.attributes.reserve_in_usd ?? attrs?.total_reserve_in_usd ?? null;
  const priceChange24h = market?.topPool?.attributes.price_change_percentage?.h24 ?? null;
  const tokenizedStock =
    !usdc && isTokenizedStock({ name: attrs?.name, symbol: attrs?.symbol, tokenProgram: pos.program });

  let safetyStatus: CheckoutToken["safetyStatus"] = null;
  let safetyReasons: string[] = [];
  if (usdc || BASE_ASSET_MINTS.has(pos.mint)) {
    safetyStatus = "SAFE";
  } else if (market) {
    // Holder concentration and price impact are checked on the live quote.
    // No token info here (it is fetched per quote), so only the contract and ticker count.
    const profile = classifyToken(pos.mint, attrs?.symbol, null);
    const assessment = assessTokenSafety({
      priceUsd,
      poolReserveUsd,
      top10HolderPct: null,
      expectHolderData: false,
      isTokenizedStock: tokenizedStock,
      trust: profile.trust,
      impersonates: profile.impersonates,
      onBondingCurve: attrs?.launchpad_details?.completed === false,
    });
    safetyStatus = assessment.status;
    safetyReasons = assessment.reasons;
  }

  const logo = attrs?.image_url;
  return {
    mint: pos.mint,
    symbol: (label?.symbol || attrs?.symbol || "").slice(0, 64) || shortenAddress(pos.mint),
    name: (label?.name || attrs?.name || "Unknown token").slice(0, 128),
    logoUrl: logo && logo.startsWith("https://") ? logo : null,
    decimals: pos.decimals,
    tokenProgram: pos.program,
    isNativeSol,
    isUsdc: usdc,
    balanceRaw: pos.amount.toString(),
    balanceUi,
    priceUsd: priceUsd !== null && priceUsd >= 0 ? priceUsd : null,
    valueUsd: priceUsd !== null && priceUsd >= 0 ? balanceUi * priceUsd : usdc ? balanceUi : null,
    poolReserveUsd: poolReserveUsd !== null && poolReserveUsd >= 0 ? poolReserveUsd : null,
    priceChange24h: priceChange24h !== null && Number.isFinite(priceChange24h) ? priceChange24h : null,
    isTokenizedStock: tokenizedStock,
    safetyStatus,
    safetyReasons,
  };
}

/**
 * What the payer can spend: native SOL (minus a fee reserve) and every non-zero ATA,
 * read live from Solana RPC. CoinGecko market data (names, logos, prices, liquidity)
 * is best-effort and only adds detail. With `fullBalance` the whole SOL balance is
 * listed instead, for a plain balance overview.
 */
export async function getCheckoutHoldings(
  wallet: string,
  priorityMint?: string,
  { fullBalance = false }: { fullBalance?: boolean } = {},
): Promise<CheckoutHoldingsResult> {
  const owner = new PublicKey(wallet);
  const warnings: string[] = [];
  const { lamports, positions } = await readPositions(owner);

  const spendableLamports = fullBalance
    ? lamports
    : lamports > SOL_FEE_RESERVE_LAMPORTS
      ? lamports - SOL_FEE_RESERVE_LAMPORTS
      : 0n;
  // Values are unknown until market data arrives, so keep USDC/USDT/base assets in the
  // lookup set first; spam-heavy wallets would otherwise crowd them out.
  const rank = (mint: string) => (mint === priorityMint ? 2 : knownTokenLabel(mint) !== null ? 1 : 0);
  const prioritized = [...positions].sort((a, b) => rank(b.mint) - rank(a.mint));
  const listed = prioritized.slice(0, MAX_MARKET_LOOKUPS);

  let market = new Map<string, TokenMarketData>();
  const mints = [WSOL_ADDRESS, ...listed.map((p) => p.mint)];
  try {
    market = await getTokensMarketData(mints);
  } catch (error) {
    warnings.push(
      error instanceof MissingEnvError
        ? "Token names, prices and liquidity are unavailable (no CoinGecko key). Each token is still safety-checked on its live quote."
        : "Token market data is temporarily unavailable. Each token is still safety-checked on its live quote.",
    );
  }

  const tokens = listed.map((p) => toCheckoutToken(p, market.get(p.mint), false));
  if (spendableLamports > 0n) {
    tokens.push(
      toCheckoutToken({ mint: WSOL_ADDRESS, program: "spl-token", amount: spendableLamports, decimals: 9 }, market.get(WSOL_ADDRESS), true),
    );
  }

  tokens.sort((a, b) => {
    if (a.isUsdc !== b.isUsdc) return a.isUsdc ? -1 : 1;
    const known = Number(knownTokenLabel(b.mint) !== null) - Number(knownTokenLabel(a.mint) !== null);
    return known || (b.valueUsd ?? -1) - (a.valueUsd ?? -1) || b.balanceUi - a.balanceUi;
  });
  const total = positions.length + (spendableLamports > 0n ? 1 : 0);
  if (total > MAX_TOKENS) warnings.push(`Showing ${MAX_TOKENS} of ${total} tokens.`);
  // The requested mint always survives the cap.
  const shown = tokens.slice(0, MAX_TOKENS);
  const wanted = priorityMint ? tokens.find((t) => t.mint === priorityMint) : undefined;
  if (wanted && !shown.includes(wanted)) shown.push(wanted);
  return { wallet, tokens: shown, warnings };
}
