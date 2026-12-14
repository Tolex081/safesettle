import "server-only";
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { knownTokenLabel, WSOL_ADDRESS } from "@/lib/checkout/tokens";
import { getTokensMarketData } from "@/lib/coingecko/endpoints";
import { INVOICE_MEMO_PREFIX } from "@/lib/invoice";
import { shortenAddress } from "@/lib/solana/address";
import { getConnection } from "@/lib/solana/connection";
import { MAX_SUPPORTED_TRANSACTION_VERSION } from "@/lib/solana/constants";
import type { ActivityKind, BalanceChange, WalletActivity } from "@/types/history";

const LAMPORTS_PER_SOL = 1_000_000_000;
/** Changes smaller than this (dust, rounding) are not shown. */
const MIN_CHANGE = 1e-9;
/** Transactions read at the same time. Kept low to stay under the RPC plan's rate limit. */
const TX_CONCURRENCY = 3;

/** "[25] safesettle:abc…" in a signature's memo field → the invoice id. */
function invoiceIdFromMemo(memo: string | null): string | null {
  if (!memo) return null;
  const match = new RegExp(`${INVOICE_MEMO_PREFIX}([A-Za-z0-9_-]{8,64})`).exec(memo);
  return match?.[1] ?? null;
}

/** The wallet's net change per token in one transaction, SOL after the fee is set apart. */
function balanceChanges(tx: ParsedTransactionWithMeta, wallet: string): { changes: Map<string, number>; feeSol: number | null } {
  const changes = new Map<string, number>();
  const meta = tx.meta;
  if (!meta) return { changes, feeSol: null };

  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
  const index = keys.indexOf(wallet);
  const paidFee = index === 0;
  if (index >= 0) {
    const pre = meta.preBalances[index] ?? 0;
    const post = meta.postBalances[index] ?? 0;
    const lamports = post - pre + (paidFee ? meta.fee : 0);
    if (lamports !== 0) changes.set(WSOL_ADDRESS, lamports / LAMPORTS_PER_SOL);
  }

  const amounts = new Map<string, number>();
  for (const [balances, sign] of [
    [meta.preTokenBalances ?? [], -1],
    [meta.postTokenBalances ?? [], 1],
  ] as const) {
    for (const b of balances) {
      if (b.owner !== wallet) continue;
      const ui = Number(b.uiTokenAmount.uiAmountString ?? b.uiTokenAmount.uiAmount ?? 0);
      amounts.set(b.mint, (amounts.get(b.mint) ?? 0) + sign * ui);
    }
  }
  for (const [mint, delta] of amounts) {
    // Wrapped SOL nets into the SOL line, so a SOL swap reads as one change.
    changes.set(mint === WSOL_ADDRESS ? WSOL_ADDRESS : mint, (changes.get(mint) ?? 0) + delta);
  }
  for (const [mint, delta] of changes) if (Math.abs(delta) < MIN_CHANGE) changes.delete(mint);
  return { changes, feeSol: paidFee ? meta.fee / LAMPORTS_PER_SOL : null };
}

function kindOf(changes: BalanceChange[], invoiceId: string | null): ActivityKind {
  if (invoiceId) return "invoice-payment";
  const up = changes.some((c) => c.amount > 0);
  const down = changes.some((c) => c.amount < 0);
  if (up && down) return "swap";
  if (up) return "received";
  if (down) return "sent";
  return "other";
}

async function symbolsFor(mints: string[]): Promise<Map<string, string>> {
  const symbols = new Map<string, string>();
  const unknown: string[] = [];
  for (const mint of mints) {
    const label = knownTokenLabel(mint);
    if (label) symbols.set(mint, label.symbol);
    else unknown.push(mint);
  }
  if (unknown.length > 0) {
    const market = await getTokensMarketData(unknown).catch(() => new Map());
    for (const mint of unknown) {
      const symbol = market.get(mint)?.token.attributes.symbol;
      symbols.set(mint, typeof symbol === "string" && symbol.length > 0 ? symbol.slice(0, 24) : shortenAddress(mint, 4));
    }
  }
  return symbols;
}

/**
 * The wallet's recent transactions, read from Solana, each described by what it did to
 * the wallet's balances. SafeSettle invoice payments are recognised by their memo.
 */
export async function getWalletActivity(wallet: string, limit: number): Promise<WalletActivity[]> {
  const connection = getConnection("confirmed");
  const signatures = await connection.getSignaturesForAddress(new PublicKey(wallet), { limit }, "confirmed");
  if (signatures.length === 0) return [];

  // A few at a time, not one batch: a batch of 20 counts as 20 requests at once and trips
  // the RPC plan's rate limit, which failed the whole list. One that cannot be read keeps
  // its row, marked incomplete, rather than failing the rest.
  const txs: (ParsedTransactionWithMeta | null | undefined)[] = new Array(signatures.length);
  let next = 0;
  const worker = async () => {
    while (next < signatures.length) {
      const i = next++;
      txs[i] = await connection
        .getParsedTransaction(signatures[i]!.signature, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: MAX_SUPPORTED_TRANSACTION_VERSION,
        })
        .catch((error: unknown) => {
          console.warn("[history] transaction unavailable", error instanceof Error ? error.message : error);
          return undefined;
        });
    }
  };
  await Promise.all(Array.from({ length: Math.min(TX_CONCURRENCY, signatures.length) }, worker));

  const parsed = signatures.map((entry, i) => {
    const tx = txs[i] ?? null;
    const { changes, feeSol } = tx ? balanceChanges(tx, wallet) : { changes: new Map<string, number>(), feeSol: null };
    return { entry, changes, feeSol, incomplete: !tx };
  });
  const symbols = await symbolsFor([...new Set(parsed.flatMap((p) => [...p.changes.keys()]))]);

  return parsed.map(({ entry, changes, feeSol, incomplete }) => {
    const invoiceId = invoiceIdFromMemo(entry.memo);
    const list: BalanceChange[] = [...changes]
      .map(([mint, amount]) => ({ mint, symbol: symbols.get(mint) ?? shortenAddress(mint, 4), amount }))
      .sort((a, b) => a.amount - b.amount);
    return {
      signature: entry.signature,
      time: entry.blockTime ? new Date(entry.blockTime * 1000).toISOString() : null,
      failed: entry.err !== null,
      kind: kindOf(list, invoiceId),
      invoiceId,
      changes: list,
      feeSol,
      incomplete,
    };
  });
}
