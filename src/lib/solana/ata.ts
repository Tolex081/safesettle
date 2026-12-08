import { type Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { TokenProgram } from "@/types/wallet";
import { toPublicKey } from "./address";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  USDC_TOKEN_PROGRAM_ID,
} from "./constants";
import { getUsdcMint } from "./connection";

export function tokenProgramIdOf(program: TokenProgram): PublicKey {
  return program === "token-2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
}

export interface DeriveAtaParams {
  owner: string | PublicKey;
  mint: string | PublicKey;
  /** Must match the mint's owning program — Token-2022 mints derive a different ATA. */
  tokenProgramId?: PublicKey;
  /** Allow PDA owners (e.g. multisig vaults). Off by default to catch typos. */
  allowOwnerOffCurve?: boolean;
}

/** Deterministic, offline ATA derivation. Does not check that the account exists. */
export function deriveAta({
  owner,
  mint,
  tokenProgramId = TOKEN_PROGRAM_ID,
  allowOwnerOffCurve = false,
}: DeriveAtaParams): PublicKey {
  return getAssociatedTokenAddressSync(
    toPublicKey(mint),
    toPublicKey(owner),
    allowOwnerOffCurve,
    tokenProgramId,
    ASSOCIATED_TOKEN_PROGRAM_ID,
  );
}

/** Merchant's USDC ATA on the active network — the settlement destination for invoices. */
export function deriveUsdcAta(owner: string | PublicKey, allowOwnerOffCurve = false): PublicKey {
  return deriveAta({
    owner,
    mint: getUsdcMint(),
    tokenProgramId: USDC_TOKEN_PROGRAM_ID,
    allowOwnerOffCurve,
  });
}

/** Reads the mint account's owner to tell classic SPL mints from Token-2022 mints. */
export async function resolveTokenProgram(
  connection: Connection,
  mint: string | PublicKey,
): Promise<TokenProgram> {
  const info = await connection.getAccountInfo(toPublicKey(mint));
  if (!info) throw new Error(`Mint account not found: ${toPublicKey(mint).toBase58()}`);
  if (info.owner.equals(TOKEN_PROGRAM_ID)) return "spl-token";
  if (info.owner.equals(TOKEN_2022_PROGRAM_ID)) return "token-2022";
  throw new Error(`Account ${toPublicKey(mint).toBase58()} is not an SPL token mint`);
}

/** Whether an ATA (or any account) already exists on-chain. */
export async function accountExists(connection: Connection, address: PublicKey): Promise<boolean> {
  return (await connection.getAccountInfo(address)) !== null;
}
