import { PublicKey, type Commitment } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  NATIVE_MINT,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import type { SolanaNetwork } from "@/lib/env/public";

/** Circle USDC on Solana mainnet-beta (classic SPL Token program, 6 decimals). */
export const USDC_MINT_MAINNET_ADDRESS = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_MINT_MAINNET = new PublicKey(USDC_MINT_MAINNET_ADDRESS);

/** Circle USDC on devnet — for wallet/ATA testing only; Jupiter does not route on devnet. */
export const USDC_MINT_DEVNET_ADDRESS = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
export const USDC_MINT_DEVNET = new PublicKey(USDC_MINT_DEVNET_ADDRESS);

export const USDC_MINT_BY_NETWORK: Readonly<Record<SolanaNetwork, PublicKey>> = {
  "mainnet-beta": USDC_MINT_MAINNET,
  devnet: USDC_MINT_DEVNET,
};

export const USDC_DECIMALS = 6;
export const USDC_BASE_UNITS_PER_TOKEN = 10n ** BigInt(USDC_DECIMALS);

/** USDC is owned by the classic Token program, not Token-2022. */
export const USDC_TOKEN_PROGRAM_ID = TOKEN_PROGRAM_ID;

/** Wrapped SOL mint (So111...112). */
export const WSOL_MINT = NATIVE_MINT;

export { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID };

export const DEFAULT_COMMITMENT: Commitment = "confirmed";

/** Fallback RPC endpoints — rate-limited; set NEXT_PUBLIC_SOLANA_RPC_URL in production. */
export const PUBLIC_RPC_ENDPOINTS: Readonly<Record<SolanaNetwork, string>> = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
};

export const NETWORK_LABELS: Readonly<Record<SolanaNetwork, string>> = {
  "mainnet-beta": "Mainnet",
  devnet: "Devnet",
};

/**
 * Newest transaction format SafeSettle reads. Wallets now send version 1 transactions, and
 * a node refuses to return one to a request that allows only version 0.
 */
export const MAX_SUPPORTED_TRANSACTION_VERSION = 1;
