import { Connection, type Commitment } from "@solana/web3.js";
import { publicEnv, type SolanaNetwork } from "@/lib/env/public";
import { DEFAULT_COMMITMENT, PUBLIC_RPC_ENDPOINTS, USDC_MINT_BY_NETWORK } from "./constants";

export function getSolanaNetwork(): SolanaNetwork {
  return publicEnv.NEXT_PUBLIC_SOLANA_NETWORK;
}

/** Configured RPC URL, falling back to the public endpoint for the active network. */
export function getRpcEndpoint(): string {
  return publicEnv.NEXT_PUBLIC_SOLANA_RPC_URL ?? PUBLIC_RPC_ENDPOINTS[getSolanaNetwork()];
}

/** USDC mint for the active network. */
export function getUsdcMint() {
  return USDC_MINT_BY_NETWORK[getSolanaNetwork()];
}

const connections = new Map<string, Connection>();

/**
 * Memoised Connection per (endpoint, commitment). Safe on server and client.
 * In React components prefer `useConnection()` from the wallet adapter instead.
 */
export function getConnection(commitment: Commitment = DEFAULT_COMMITMENT): Connection {
  const endpoint = getRpcEndpoint();
  const key = `${endpoint}::${commitment}`;
  let connection = connections.get(key);
  if (!connection) {
    connection = new Connection(endpoint, { commitment });
    connections.set(key, connection);
  }
  return connection;
}
