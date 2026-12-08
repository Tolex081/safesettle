import { z } from "zod";

/**
 * Zod parsers for the CoinGecko / GeckoTerminal endpoints SafeSettle uses.
 * Shapes follow docs.coingecko.com (OpenAPI, Dec 2026). Objects are "loose" so new
 * upstream fields never break parsing; only fields we read are declared.
 */

// ── Shared building blocks ────────────────────────────────────

/**
 * CoinGecko encodes most numerics as strings ("1234.56") and uses null for unknown.
 * Parses to a finite number or null; never silently turns garbage into 0.
 */
export const numericStringSchema = z
  .union([z.string(), z.number(), z.null()])
  .transform((v, ctx) => {
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) {
      ctx.addIssue({ code: "custom", message: `Not a finite number: ${String(v)}` });
      return z.NEVER;
    }
    return n;
  });

/** Like `numericStringSchema` but the value must be present. */
export const requiredNumericStringSchema = numericStringSchema.pipe(z.number());

/**
 * Token name or symbol. CoinGecko returns null for tokens it has no metadata for
 * (common for spam and fresh mints); one such token must not fail a whole wallet.
 * Normalised to a trimmed string, empty when unknown; callers pick the fallback label.
 */
export const tokenLabelSchema = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim());

export const jsonApiRelationshipRefSchema = z.object({
  id: z.string(),
  type: z.string(),
});

/** Error body CoinGecko returns on 4xx/5xx (shape varies by plan, so kept loose). */
export const coingeckoErrorBodySchema = z.looseObject({
  status: z
    .looseObject({
      error_code: z.number().optional(),
      error_message: z.string().optional(),
    })
    .optional(),
  error: z.string().optional(),
});

// ── GET /onchain/wallets/{address}/balances ───────────────────

export const walletBalanceItemSchema = z.looseObject({
  network: z.string(),
  /** Token mint. Kept as a plain string here; validated when mapped to a holding. */
  address: z.string(),
  token_type: z.string(), // "native" | "spl" | "erc20"
  name: tokenLabelSchema,
  symbol: tokenLabelSchema,
  decimals: z.number().int().nonnegative(),
  coingecko_coin_id: z.string().nullable(),
  balance_raw: z.string(),
  balance: numericStringSchema,
  price_usd: numericStringSchema,
  value_usd: numericStringSchema,
  h24_price_change_percentage: numericStringSchema,
  total_reserve_in_usd: numericStringSchema,
});
export type WalletBalanceItem = z.infer<typeof walletBalanceItemSchema>;

export const walletBalancesResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    type: z.string(),
    attributes: z.looseObject({
      wallet_address: z.string(),
      total_value_usd: numericStringSchema,
      total_holdings: z.number().int().nonnegative(),
      balances: z.array(walletBalanceItemSchema),
    }),
  }),
});
export type WalletBalancesResponse = z.infer<typeof walletBalancesResponseSchema>;

// ── GET /onchain/wallets/{address}/pnl ────────────────────────

export const walletPnlTokenStatSchema = z.looseObject({
  network: z.string(),
  address: z.string(),
  name: tokenLabelSchema,
  symbol: tokenLabelSchema,
  decimals: z.number().int().nonnegative(),
  realized_pnl_usd: requiredNumericStringSchema,
  unrealized_pnl_usd: numericStringSchema,
  average_buy_price_usd: numericStringSchema,
  average_sell_price_usd: numericStringSchema,
  total_buy_count: z.number().int().nonnegative(),
  total_sell_count: z.number().int().nonnegative(),
  total_buy_usd: numericStringSchema,
  total_sell_usd: numericStringSchema,
});
export type WalletPnlTokenStat = z.infer<typeof walletPnlTokenStatSchema>;

export const walletPnlResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    type: z.string(),
    attributes: z.looseObject({
      wallet_address: z.string(),
      total_realized_pnl_usd: numericStringSchema,
      total_unrealized_pnl_usd: numericStringSchema,
      total_tokens: z.number().int().nonnegative(),
      token_stats: z.array(walletPnlTokenStatSchema),
    }),
  }),
});
export type WalletPnlResponse = z.infer<typeof walletPnlResponseSchema>;

// ── GET /onchain/networks/{network}/tokens/multi/{addresses} ──

export const poolAttributesSchema = z.looseObject({
  address: z.string().optional(),
  name: z.string().optional(),
  reserve_in_usd: numericStringSchema.optional(),
  price_change_percentage: z.looseObject({ h24: numericStringSchema.optional() }).optional(),
  volume_usd: z.looseObject({ h24: numericStringSchema.optional() }).optional(),
});

export const includedPoolSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  attributes: poolAttributesSchema,
});
export type IncludedPool = z.infer<typeof includedPoolSchema>;

export const multiTokenItemSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  attributes: z.looseObject({
    address: z.string(),
    name: tokenLabelSchema,
    symbol: tokenLabelSchema,
    decimals: z.number().int().nonnegative(),
    image_url: z.string().nullable(),
    coingecko_coin_id: z.string().nullable(),
    price_usd: numericStringSchema,
    fdv_usd: numericStringSchema,
    total_reserve_in_usd: numericStringSchema,
    market_cap_usd: numericStringSchema,
    volume_usd: z.looseObject({ h24: numericStringSchema.optional() }).optional(),
    last_trade_timestamp: z.union([z.string(), z.number()]).nullable().optional(),
    launchpad_details: z
      .looseObject({
        graduation_percentage: z.number().nullable().optional(),
        completed: z.boolean().optional(),
      })
      .nullable()
      .optional(),
  }),
  relationships: z
    .looseObject({
      top_pools: z.object({ data: z.array(jsonApiRelationshipRefSchema) }).optional(),
    })
    .optional(),
});
export type MultiTokenItem = z.infer<typeof multiTokenItemSchema>;

export const multiTokenResponseSchema = z.object({
  data: z.array(multiTokenItemSchema),
  /** Pools for include=top_pools. Parsed leniently: unknown resource types are dropped. */
  included: z.array(z.unknown()).optional(),
});
export type MultiTokenResponse = z.infer<typeof multiTokenResponseSchema>;

// ── GET /onchain/networks/{network}/tokens/{address}/info ─────

export const tokenInfoResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    type: z.string(),
    attributes: z.looseObject({
      address: z.string(),
      name: tokenLabelSchema,
      symbol: tokenLabelSchema,
      image_url: z.string().nullable().optional(),
      coingecko_coin_id: z.string().nullable().optional(),
      gt_score: z.number().nullable().optional(),
      gt_verified: z.boolean().optional(),
      categories: z.array(z.string()).optional(),
      gt_category_ids: z.array(z.string()).optional(),
      holders: z
        .looseObject({
          count: z.number().int().nullable().optional(),
          /** Solana keys: top_10, 11_20, 21_40, rest. Values are strings. */
          distribution_percentage: z.record(z.string(), numericStringSchema).nullable().optional(),
        })
        .nullable()
        .optional(),
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      is_honeypot: z.union([z.boolean(), z.string()]).nullable().optional(),
      launchpad_details: z
        .looseObject({ completed: z.boolean().optional() })
        .nullable()
        .optional(),
    }),
  }),
});
export type TokenInfoResponse = z.infer<typeof tokenInfoResponseSchema>;
export type TokenInfoAttributes = TokenInfoResponse["data"]["attributes"];

// ── GET /news ─────────────────────────────────────────────────

export const newsArticleSchema = z.looseObject({
  title: z.string(),
  url: z.string(),
  image: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
  posted_at: z.string(),
  type: z.string(), // "news" | "guide"
  source_name: z.string(),
  related_coin_ids: z.array(z.string()).optional(),
});
export type NewsArticle = z.infer<typeof newsArticleSchema>;

/** /news returns a bare array, not a JSON:API envelope. */
export const newsResponseSchema = z.array(newsArticleSchema);
