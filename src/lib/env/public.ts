import { z } from "zod";

/** Treat `FOO=` (empty) the same as an unset variable. */
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

export const SOLANA_NETWORKS = ["mainnet-beta", "devnet"] as const;
export type SolanaNetwork = (typeof SOLANA_NETWORKS)[number];

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SOLANA_NETWORK: z.preprocess(
    emptyToUndefined,
    z.enum(SOLANA_NETWORKS).default("mainnet-beta"),
  ),
  NEXT_PUBLIC_SOLANA_RPC_URL: z.preprocess(
    emptyToUndefined,
    z.url({ protocol: /^https?$/ }).optional(),
  ),
});

/**
 * Browser-safe env. Each NEXT_PUBLIC_* var must be referenced literally so
 * Next can inline it into the client bundle — do not iterate `process.env`.
 */
export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_SOLANA_NETWORK: process.env.NEXT_PUBLIC_SOLANA_NETWORK,
  NEXT_PUBLIC_SOLANA_RPC_URL: process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
});
