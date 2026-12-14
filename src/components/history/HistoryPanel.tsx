"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState, type ReactNode } from "react";
import { useWalletSignIn } from "@/components/providers/WalletContextProvider";
import { Button } from "@/components/ui/Button";
import { ArrowUpRight, Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { WalletButton } from "@/components/wallet/WalletButton";
import { callApi } from "@/lib/api/client";
import { formatTokenAmount, formatUsdcAmount } from "@/lib/format";
import { formatFiat } from "@/lib/fx/currencies";
import { shortenAddress } from "@/lib/solana/address";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanTxUrl } from "@/lib/solana/explorer";
import type { ApiResponse } from "@/types/api";
import type { ActivityKind, BalanceChange, WalletActivity, WalletHistoryResult } from "@/types/history";
import type { PaymentInvoice } from "@/types/invoice";

type Entry = { key: string; result: ApiResponse<WalletHistoryResult> };

const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? dateTime.format(ms) : "—";
}

const KIND_LABEL: Record<ActivityKind, string> = {
  "invoice-payment": "SafeSettle invoice payment",
  swap: "Swap",
  received: "Received",
  sent: "Sent",
  other: "Other activity",
};

function signed(change: BalanceChange): string {
  return `${change.amount > 0 ? "+" : "−"}${formatTokenAmount(Math.abs(change.amount))} ${change.symbol}`;
}

/** "Swapped 1.2 SOL for 180 USDC", "Received 5 USDC", or the raw changes. */
function describe(item: WalletActivity): string {
  if (item.incomplete) return "Details couldn't be loaded just now. Open it on Solscan.";
  const out = item.changes.filter((c) => c.amount < 0);
  const into = item.changes.filter((c) => c.amount > 0);
  const list = (changes: BalanceChange[]) =>
    changes.map((c) => `${formatTokenAmount(Math.abs(c.amount))} ${c.symbol}`).join(" + ");
  if (item.kind === "swap") return `Swapped ${list(out)} for ${list(into)}`;
  if (item.kind === "received") return `Received ${list(into)}`;
  if (item.kind === "sent") return `Sent ${list(out)}`;
  if (item.kind === "invoice-payment") return item.changes.map(signed).join(", ") || "No balance change for this wallet";
  return "No balance change for this wallet";
}

function StatusChip({ paid }: { paid: boolean }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-[4px] px-2 text-caption font-semibold whitespace-nowrap ${
        paid ? "bg-plate-safe text-on-plate-safe" : "bg-paper-sunk text-ink-2"
      }`}
    >
      {paid ? "Paid" : "Waiting for payment"}
    </span>
  );
}

function Section({ id, title, count, children }: { id: string; title: string; count?: number; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-12 first:mt-0">
      <h2 id={id} className="flex items-baseline gap-3 text-title font-bold">
        {title}
        {count !== undefined ? <span className="figures text-small font-normal text-ink-3">{count}</span> : null}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-rule px-5 py-4 text-small text-ink-2">{children}</p>;
}

function CreatedInvoices({ invoices }: { invoices: PaymentInvoice[] }) {
  if (invoices.length === 0) {
    return (
      <Empty>
        No invoices yet. <InkLink href="/invoice/new">Create an invoice</InkLink> to get paid in USDC.
      </Empty>
    );
  }
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {invoices.map((inv) => (
        <li key={inv.id} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="figures text-ui font-semibold text-ink">
              {formatUsdcAmount(inv.amountUsdc)} USDC
              {inv.pricing ? (
                <span className="font-normal text-ink-3"> · {formatFiat(inv.pricing.amount, inv.pricing.currency)}</span>
              ) : null}
            </p>
            <p className="truncate text-label text-ink-3">
              {when(inv.createdAt)}
              {inv.memo ? ` · ${inv.memo}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
            <StatusChip paid={inv.status === "PAID"} />
            {inv.status === "PAID" ? (
              <InkLink href={`/receipt/${inv.id}`} tone="ink">
                Receipt
              </InkLink>
            ) : (
              <InkLink href={`/pay/${inv.id}`} tone="ink">
                Payment link
              </InkLink>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function PaidInvoices({ invoices }: { invoices: PaymentInvoice[] }) {
  if (invoices.length === 0) return <Empty>You haven&apos;t paid a SafeSettle invoice with this wallet yet.</Empty>;
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {invoices.map((inv) => (
        <li key={inv.id} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-ui text-ink">
              <span className="figures font-semibold">{formatUsdcAmount(inv.amountUsdc)} USDC</span> to{" "}
              <span className="font-semibold">{inv.merchantName}</span>
            </p>
            <p className="truncate text-label text-ink-3">
              {when(inv.receipt?.paidAt ?? inv.receipt?.verifiedAt)}
              {inv.receipt?.paidWith ? ` · paid with ${inv.receipt.paidWith.amount} ${inv.receipt.paidWith.symbol}` : ""}
            </p>
          </div>
          <InkLink href={`/receipt/${inv.id}`} tone="ink" className="text-small">
            Receipt
          </InkLink>
        </li>
      ))}
    </ul>
  );
}

function Activity({ items }: { items: WalletActivity[] }) {
  const network = getSolanaNetwork();
  if (items.length === 0) return <Empty>No transactions found for this wallet yet.</Empty>;
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {items.map((item) => (
        <li key={item.signature} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-ui text-ink">
              <span className="font-semibold">{item.incomplete && !item.invoiceId ? "Transaction" : KIND_LABEL[item.kind]}</span>
              {item.failed ? <span className="ml-2 text-small font-semibold text-risk">Failed</span> : null}
            </p>
            <p className="text-small text-ink-2">{describe(item)}</p>
            <p className="text-label text-ink-3">
              {when(item.time)}
              {item.feeSol !== null ? ` · fee ${formatTokenAmount(item.feeSol)} SOL` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
            {item.invoiceId ? (
              <InkLink href={`/receipt/${item.invoiceId}`} tone="ink">
                Receipt
              </InkLink>
            ) : null}
            <InkLink href={solscanTxUrl(item.signature, network)} external tone="ink" icon={<ArrowUpRight size={13} />}>
              Solscan
            </InkLink>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Notice({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rule p-6">
      <div className="max-w-[48ch]">
        <p className="text-ui font-semibold text-ink">{title}</p>
        {children ? <p className="mt-1 text-small leading-relaxed text-ink-2">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

/**
 * History for the connected, signed-in wallet. The server only lists a wallet's invoices
 * for its signed sign-in message, so this waits for the sign-in before loading.
 */
export function HistoryPanel() {
  const { disconnect } = useWallet();
  const signIn = useWalletSignIn();
  const [nonce, setNonce] = useState(0);
  const [entry, setEntry] = useState<Entry | null>(null);

  const proof = signIn.status === "signed-in" ? signIn.proof : null;
  const key = proof ? `${proof.address}:${proof.signature}:${nonce}` : null;

  useEffect(() => {
    if (!key || !proof) return;
    const controller = new AbortController();
    callApi<WalletHistoryResult>("/api/wallet/history", { json: { proof }, signal: controller.signal })
      .then((result) => setEntry({ key, result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, proof]);

  if (!signIn.address) {
    return (
      <Notice
        title={signIn.status === "declined" ? "Sign-in cancelled" : "Connect your wallet to see your history"}
        action={<WalletButton />}
      >
        {signIn.status === "declined"
          ? "Your wallet was disconnected because the sign-in wasn't approved. Connect again and approve the free sign-in message."
          : "You'll be asked to sign a free message in your wallet. It proves the wallet is yours and sends no transaction."}
      </Notice>
    );
  }
  if (signIn.status === "signing" || signIn.status === "idle") {
    return (
      <Notice title="Approve the sign-in in your wallet">
        Signing is free and sends no transaction. Your history appears as soon as you approve.
      </Notice>
    );
  }
  if (signIn.status === "unsupported") {
    return (
      <Notice title="This wallet can't sign in">
        Your wallet doesn&apos;t support signing messages, so SafeSettle can&apos;t confirm it&apos;s yours. Try Phantom or
        Solflare.
      </Notice>
    );
  }

  const result = entry?.key === key ? entry.result : null;
  if (!result) {
    return <div aria-label="Loading history" className="hall-pulse h-72 rounded-xl bg-paper-deep" />;
  }
  if (!result.ok) {
    return (
      <Notice
        title="Your history couldn't be loaded"
        action={
          result.error.code === "UNAUTHORIZED" ? (
            <Button kind="quiet" onClick={() => disconnect().catch(() => undefined)}>
              Reconnect wallet
            </Button>
          ) : (
            <Button kind="quiet" onClick={() => setNonce((n) => n + 1)}>
              Try again
            </Button>
          )
        }
      >
        {result.error.message}
      </Notice>
    );
  }

  const data = result.data;
  return (
    <div>
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <p className="text-small text-ink-2">
          Wallet <span className="font-mono text-ink">{shortenAddress(data.wallet, 6)}</span>
        </p>
        <InkLink onClick={() => setNonce((n) => n + 1)} className="text-small">
          Refresh
        </InkLink>
      </div>
      {data.warnings.map((w) => (
        <p key={w} role="alert" className="mb-6 flex items-start gap-2 text-small text-risk">
          <Warning size={15} className="mt-[2px] shrink-0" />
          {w}
        </p>
      ))}
      <Section id="created-heading" title="Invoices you created" count={data.created.length}>
        <CreatedInvoices invoices={data.created} />
      </Section>
      <Section id="paid-heading" title="Invoices you paid" count={data.paid.length}>
        <PaidInvoices invoices={data.paid} />
      </Section>
      <Section id="activity-heading" title="Recent transactions">
        <Activity items={data.activity} />
      </Section>
    </div>
  );
}
