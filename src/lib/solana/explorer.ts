import type { SolanaNetwork } from "@/lib/env/public";

export function solscanTxUrl(signature: string, network: SolanaNetwork): string {
  return `https://solscan.io/tx/${signature}${network === "devnet" ? "?cluster=devnet" : ""}`;
}

export function solscanAccountUrl(address: string, network: SolanaNetwork): string {
  return `https://solscan.io/account/${address}${network === "devnet" ? "?cluster=devnet" : ""}`;
}
