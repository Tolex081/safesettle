import type { PaymentInvoice } from "./invoice";

/** One token's net change for the wallet in a transaction: positive means received. */
export interface BalanceChange {
  mint: string;
  symbol: string;
  /** Signed, in whole tokens. */
  amount: number;
}

export type ActivityKind = "invoice-payment" | "swap" | "received" | "sent" | "other";

/** A recent on-chain transaction of the wallet, read from Solana. */
export interface WalletActivity {
  signature: string;
  /** ISO time of the block; null if the node did not report one. */
  time: string | null;
  failed: boolean;
  kind: ActivityKind;
  /** The SafeSettle invoice named by the transaction's memo, if any. */
  invoiceId: string | null;
  changes: BalanceChange[];
  /** Network fee in SOL when this wallet paid it; null otherwise. */
  feeSol: number | null;
  /** The transaction itself could not be read, so its changes are unknown. */
  incomplete: boolean;
}

/** POST /api/wallet/history → the signed-in wallet's history. */
export interface WalletHistoryResult {
  wallet: string;
  /** Invoices this wallet created, newest first. */
  created: PaymentInvoice[];
  /** Invoices this wallet paid, newest first. */
  paid: PaymentInvoice[];
  activity: WalletActivity[];
  /** Partial-data notes, e.g. on-chain activity unavailable. */
  warnings: string[];
}
