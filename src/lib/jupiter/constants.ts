/**
 * Jupiter Swap API v1 ("Metis").
 *
 * As of 2026-12-03 the docs (developers.jup.ag) say `lite-api.jup.ag` is being phased
 * out with progressively lower rate limits, and `api.jup.ag` accepts keyless requests
 * (0.5 RPS) as well as keyed ones (`x-api-key`, higher limits). So we always call
 * `api.jup.ag` and attach the key only when JUPITER_API_KEY is set.
 */
export const JUPITER_API_BASE_URL = "https://api.jup.ag/swap/v1";
/** @deprecated Being retired by Jupiter; kept for reference only. */
export const JUPITER_LITE_API_BASE_URL = "https://lite-api.jup.ag/swap/v1";
export const JUPITER_API_KEY_HEADER = "x-api-key";

/** Settlement always uses ExactOut so the merchant receives the exact invoice amount. */
export const CHECKOUT_SWAP_MODE = "ExactOut" as const;

/**
 * Cap on accounts in Jupiter's route. Leaves room in the 1232-byte transaction for the
 * instructions we add (create merchant ATA, memo). Docs: "useful if composing your own
 * transaction"; default is 64.
 */
export const CHECKOUT_MAX_ACCOUNTS = 54;

/** Priority fee for /swap-instructions: Jupiter's "high" estimate, capped at 0.001 SOL. */
export const CHECKOUT_PRIORITY_LEVEL = "high" as const;
export const CHECKOUT_MAX_PRIORITY_FEE_LAMPORTS = 1_000_000;
