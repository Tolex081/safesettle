import { USDC_MINT_DEVNET_ADDRESS, USDC_MINT_MAINNET_ADDRESS } from "@/lib/solana/constants";

/**
 * What kind of token a mint is, judged by its contract (the mint address) first and by its
 * listings second. Pure and client-safe.
 *
 * Why this exists: the holder-concentration and pool-spread rules were written to catch
 * memecoins and rugs, but they misfire on real assets. The top 10 holders of wrapped SOL,
 * Wormhole ETH or USDT are DEX pools, bridges, exchanges and lending vaults, so 60-90%
 * concentration there is how the token works, not a sign that insiders can dump it.
 */

export const VERIFIED_KINDS = ["native", "stablecoin", "wrapped", "liquid-staking", "ecosystem"] as const;
export type VerifiedKind = (typeof VERIFIED_KINDS)[number];

export const VERIFIED_KIND_LABEL: Readonly<Record<VerifiedKind, string>> = {
  native: "Native asset",
  stablecoin: "Stablecoin",
  wrapped: "Wrapped asset",
  "liquid-staking": "Staked SOL",
  ecosystem: "Major project token",
};

export interface VerifiedToken {
  symbol: string;
  name: string;
  kind: VerifiedKind;
  /** Tickers a copycat would use to pass as this token (upper case). */
  tickers: readonly string[];
}

/**
 * Official mints, keyed by address. Matching is by exact address only: a token that
 * copies a name or ticker never inherits the trust. Each entry was checked against
 * CoinGecko's onchain token info (name, CoinGecko listing, GeckoTerminal verification).
 */
export const VERIFIED_TOKENS: Readonly<Record<string, VerifiedToken>> = {
  So11111111111111111111111111111111111111112: { symbol: "SOL", name: "Solana", kind: "native", tickers: ["SOL", "WSOL"] },
  [USDC_MINT_MAINNET_ADDRESS]: { symbol: "USDC", name: "USD Coin", kind: "stablecoin", tickers: ["USDC"] },
  [USDC_MINT_DEVNET_ADDRESS]: { symbol: "USDC", name: "USD Coin (devnet)", kind: "stablecoin", tickers: ["USDC"] },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether USD", kind: "stablecoin", tickers: ["USDT"] },
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": { symbol: "PYUSD", name: "PayPal USD", kind: "stablecoin", tickers: ["PYUSD"] },
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": {
    symbol: "WETH",
    name: "Wrapped Ether (Wormhole)",
    kind: "wrapped",
    tickers: ["ETH", "WETH"],
  },
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { symbol: "cbBTC", name: "Coinbase Wrapped BTC", kind: "wrapped", tickers: ["CBBTC"] },
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": {
    symbol: "WBTC",
    name: "Wrapped BTC (Wormhole)",
    kind: "wrapped",
    tickers: ["BTC", "WBTC"],
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { symbol: "JitoSOL", name: "Jito Staked SOL", kind: "liquid-staking", tickers: ["JITOSOL"] },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { symbol: "mSOL", name: "Marinade Staked SOL", kind: "liquid-staking", tickers: ["MSOL"] },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: { symbol: "bSOL", name: "BlazeStake Staked SOL", kind: "liquid-staking", tickers: ["BSOL"] },
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: { symbol: "JupSOL", name: "Jupiter Staked SOL", kind: "liquid-staking", tickers: ["JUPSOL"] },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: "JUP", name: "Jupiter", kind: "ecosystem", tickers: ["JUP"] },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { symbol: "JTO", name: "Jito", kind: "ecosystem", tickers: ["JTO"] },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { symbol: "PYTH", name: "Pyth Network", kind: "ecosystem", tickers: ["PYTH"] },
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": { symbol: "RAY", name: "Raydium", kind: "ecosystem", tickers: ["RAY"] },
};

export function verifiedToken(mint: string): VerifiedToken | null {
  return Object.hasOwn(VERIFIED_TOKENS, mint) ? (VERIFIED_TOKENS[mint] ?? null) : null;
}

/** Official token by ticker, for spotting copycats. Built once. */
const OFFICIAL_BY_TICKER: ReadonlyMap<string, { mint: string; token: VerifiedToken }> = (() => {
  const map = new Map<string, { mint: string; token: VerifiedToken }>();
  for (const [mint, token] of Object.entries(VERIFIED_TOKENS)) {
    for (const ticker of token.tickers) if (!map.has(ticker)) map.set(ticker, { mint, token });
  }
  return map;
})();

/**
 * How much the token's listings tell us:
 *  - "verified": an official mint from VERIFIED_TOKENS.
 *  - "listed": CoinGecko lists the coin and GeckoTerminal has verified the token's info.
 *  - "unknown": neither. The full set of rules applies, contract checks included.
 */
export const TOKEN_TRUST_LEVELS = ["verified", "listed", "unknown"] as const;
export type TokenTrust = (typeof TOKEN_TRUST_LEVELS)[number];

/** The subset of GeckoTerminal token info this module reads. */
export interface TokenInfoSignals {
  coingecko_coin_id?: string | null;
  gt_verified?: boolean;
  mint_authority?: string | null;
  freeze_authority?: string | null;
  is_honeypot?: boolean | string | null;
}

export interface TokenProfile {
  trust: TokenTrust;
  verified: VerifiedToken | null;
  /** The official token whose ticker this one copies; null when it copies none. */
  impersonates: { symbol: string; name: string; mint: string } | null;
  /** True when the issuer can still mint more; null when unknown. */
  mintAuthorityActive: boolean | null;
  /** True when the issuer can freeze holders' accounts; null when unknown. */
  freezeAuthorityActive: boolean | null;
  isHoneypot: boolean;
}

/** GeckoTerminal reports authorities as "yes" / "no" (or an address); anything else is unknown. */
function authorityFlag(value: string | null | undefined): boolean | null {
  if (value === null || value === undefined) return null;
  const v = value.trim().toLowerCase();
  if (v === "no" || v === "none" || v === "") return false;
  if (v === "yes") return true;
  // A base58 address means an authority is set.
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim()) ? true : null;
}

/** The honeypot flag arrives as a boolean or as "yes" / "no" / "unknown". */
export function isHoneypotFlag(value: boolean | string | null | undefined): boolean {
  return value === true || (typeof value === "string" && value.trim().toLowerCase() === "yes");
}

export function classifyToken(mint: string, symbol: string | null | undefined, info?: TokenInfoSignals | null): TokenProfile {
  const verified = verifiedToken(mint);
  const isHoneypot = isHoneypotFlag(info?.is_honeypot);

  let impersonates: TokenProfile["impersonates"] = null;
  if (!verified && symbol) {
    const official = OFFICIAL_BY_TICKER.get(symbol.trim().toUpperCase());
    if (official) impersonates = { symbol: official.token.symbol, name: official.token.name, mint: official.mint };
  }

  const listed = !isHoneypot && Boolean(info?.coingecko_coin_id) && info?.gt_verified === true;
  return {
    trust: verified ? "verified" : listed ? "listed" : "unknown",
    verified,
    impersonates,
    mintAuthorityActive: authorityFlag(info?.mint_authority),
    freezeAuthorityActive: authorityFlag(info?.freeze_authority),
    isHoneypot,
  };
}

/** The scorer inputs a profile contributes. */
export function profileRiskInputs(profile: TokenProfile) {
  return {
    trust: profile.trust,
    isHoneypot: profile.isHoneypot,
    impersonates: profile.impersonates,
    mintAuthorityActive: profile.mintAuthorityActive,
    freezeAuthorityActive: profile.freezeAuthorityActive,
  };
}
