"use client";

import { useState, type ReactNode } from "react";
import { SafetyBadge } from "@/components/audit/SafetyBadge";
import { TokenizedStockBadge } from "@/components/audit/TokenizedStock";
import { channelOf } from "@/components/audit/channels";
import { Button } from "@/components/ui/Button";
import { ArrowUpRight, Check } from "@/components/ui/Icon";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { InkLink } from "@/components/ui/InkLink";
import type { SolanaNetwork } from "@/lib/env/public";
import { formatFiat, formatRate } from "@/lib/fx/currencies";
import { formatPct, formatTokenAmount, formatUsd, formatUsdcAmount, formatUsdShort } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { solscanAccountUrl, solscanTxUrl } from "@/lib/solana/explorer";
import type { PaymentInvoice, PaymentSafetySnapshot } from "@/types/invoice";

function utc(iso: string): string {
  return `${iso.slice(0, 19).replace("T", " ")} UTC`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-t border-rule py-3 text-small">
      <dt className="shrink-0 text-ink-2">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

const impact = (pct: number) => formatPct(pct, 2).replace("+", "");

function basisLabel(s: PaymentSafetySnapshot): string {
  if (s.source === "direct") return "Direct USDC transfer, no swap";
  return s.basis === "checkout" ? "Checked on the live quote at checkout" : "Checked when the payment was verified";
}

/** "Exchange rate, USD value and token safety data", capitalised. */
function coingeckoDataLabel(parts: (string | null)[]): string {
  const list = parts.filter((p): p is string => p !== null);
  const text = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : (list[0] ?? "Market data");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Plain-text proof of settlement, for pasting into an email, chat or ledger. */
export function receiptSummary(invoice: PaymentInvoice, network: SolanaNetwork, origin: string): string {
  const r = invoice.receipt ?? null;
  const s = r?.safety ?? null;
  const lines = [
    "SafeSettle · Verified Safe Receipt",
    `Invoice ${invoice.id} from ${invoice.merchantName}`,
    `Settled: ${formatUsdcAmount(r?.usdcDelivered ?? invoice.amountUsdc)} USDC to ${invoice.merchantWallet}`,
  ];
  if (invoice.pricing) {
    lines.push(`Invoice price: ${formatFiat(invoice.pricing.amount, invoice.pricing.currency)} (${formatRate(invoice.pricing.perUsdc, invoice.pricing.currency)})`);
  }
  if (r?.paidWith) {
    const usd = r.paidWithUsd !== null ? ` (≈ ${formatUsd(r.paidWithUsd)})` : "";
    lines.push(`Paid with: ${r.paidWith.amount} ${r.paidWith.symbol}${usd}`);
  }
  if (s) {
    const facts = [
      s.priceImpactPct !== null ? `price impact ${impact(s.priceImpactPct)}` : null,
      s.poolReserveUsd !== null ? `liquidity ${formatUsdShort(s.poolReserveUsd)}` : null,
      s.top10HolderPct !== null ? `top 10 holders ${s.top10HolderPct.toFixed(0)}%` : null,
      s.isTokenizedStock ? "tokenized stock" : null,
    ].filter(Boolean);
    lines.push(`Token safety: ${channelOf(s.status).label} (${basisLabel(s).toLowerCase()})${facts.length ? `; ${facts.join(", ")}` : ""}`);
  }
  if (r) lines.push(`Paid by: ${r.payerWallet}`);
  if (r?.paidAt) lines.push(`Paid at: ${utc(r.paidAt)}`);
  if (invoice.settlementSignature) lines.push(`Transaction: ${solscanTxUrl(invoice.settlementSignature, network)}`);
  lines.push(`Receipt: ${origin}/receipt/${invoice.id}`);
  if (r?.paidWithUsd !== null || (s && s.source !== "direct") || invoice.pricing?.source === "coingecko") {
    lines.push("Market data: CoinGecko API");
  }
  return lines.join("\n");
}

function SafetyRows({ safety }: { safety: PaymentSafetySnapshot }) {
  return (
    <>
      <Row label="Token safety">
        <span className="inline-flex flex-wrap items-center justify-end gap-2">
          {safety.isTokenizedStock ? <TokenizedStockBadge /> : null}
          <SafetyBadge status={safety.status} />
        </span>
        <span className="mt-1 block text-label text-ink-3">{basisLabel(safety)}</span>
        {safety.topReason ? <span className="mt-1 block text-label text-ink-2">{safety.topReason}</span> : null}
      </Row>
      {safety.priceImpactPct !== null ? (
        <Row label={safety.source === "direct" ? "Price impact" : "Price impact at checkout"}>{impact(safety.priceImpactPct)}</Row>
      ) : null}
      {safety.poolReserveUsd !== null ? <Row label="Deepest pool">{formatUsdShort(safety.poolReserveUsd)}</Row> : null}
      {safety.top10HolderPct !== null ? <Row label="Top 10 holders">{safety.top10HolderPct.toFixed(0)}% of supply</Row> : null}
    </>
  );
}

/**
 * The Verified Safe Receipt: what the merchant received (verified on-chain), what the payer
 * spent, how safe that token was by SafeSettle's CoinGecko-based checks, and the
 * transaction. Copyable as text or as a link; printable.
 */
export function PaymentReceiptView({
  invoice,
  network,
  standalone = false,
}: {
  invoice: PaymentInvoice;
  network: SolanaNetwork;
  standalone?: boolean;
}) {
  const [copied, setCopied] = useState<"link" | "summary" | null>(null);
  const receipt = invoice.receipt ?? null;
  const safety = receipt?.safety ?? null;
  const delivered = receipt?.usdcDelivered ?? invoice.amountUsdc;
  const receiptPath = `/receipt/${invoice.id}`;

  const copy = async (what: "link" | "summary") => {
    const origin = window.location.origin;
    try {
      await navigator.clipboard.writeText(what === "link" ? `${origin}${receiptPath}` : receiptSummary(invoice, network, origin));
      setCopied(what);
    } catch {
      setCopied(null);
    }
  };

  const usesCoingecko =
    (receipt?.paidWithUsd !== null && receipt?.paidWithUsd !== undefined) ||
    (safety !== null && safety.source !== "direct") ||
    invoice.pricing?.source === "coingecko";

  return (
    <section aria-live="polite" aria-label="Verified Safe Receipt">
      <p className="inline-flex h-9 items-center gap-2 rounded-md bg-plate-safe px-3 text-ui font-semibold text-on-plate-safe">
        <Check size={16} />
        Verified Safe Receipt
      </p>
      <p className="mt-3 max-w-[52ch] text-ui leading-relaxed text-ink-2">
        {formatUsdcAmount(delivered)} USDC was delivered to {invoice.merchantName}&apos;s wallet. SafeSettle read the
        transaction from Solana and checked the receiving account and the amount.
      </p>

      <dl className="figures mt-6">
        <Row label="Merchant received">
          <span className="font-semibold text-ink">{formatUsdcAmount(delivered)} USDC</span>
        </Row>
        {invoice.pricing ? (
          <Row label="Invoice price">
            <span className="font-semibold text-ink">{formatFiat(invoice.pricing.amount, invoice.pricing.currency)}</span>
            <span className="block text-label text-ink-3">
              {formatRate(invoice.pricing.perUsdc, invoice.pricing.currency)}, locked when the invoice was created
            </span>
          </Row>
        ) : null}
        <Row label="Recipient">
          <span className="block text-ink">{invoice.merchantName}</span>
          <span className="font-mono text-label">
            <InkLink href={solscanAccountUrl(invoice.merchantWallet, network)} external tone="ink" title={invoice.merchantWallet}>
              {shortenAddress(invoice.merchantWallet, 6)}
            </InkLink>
          </span>
        </Row>
        {receipt?.paidWith ? (
          <Row label="Paid with">
            <span className="font-semibold text-ink">
              {formatTokenAmount(Number(receipt.paidWith.amount))} {receipt.paidWith.symbol}
            </span>
            {receipt.paidWithUsd !== null ? (
              <span className="block text-label text-ink-3">≈ {formatUsd(receipt.paidWithUsd)} at payment time</span>
            ) : null}
          </Row>
        ) : null}
        {safety ? <SafetyRows safety={safety} /> : null}
        {receipt ? (
          <>
            <Row label="Paid by">
              <span className="font-mono text-label">
                <InkLink href={solscanAccountUrl(receipt.payerWallet, network)} external tone="ink" title={receipt.payerWallet}>
                  {shortenAddress(receipt.payerWallet, 6)}
                </InkLink>
              </span>
            </Row>
            <Row label="Network fee">{receipt.networkFeeSol} SOL</Row>
            {receipt.paidAt ? (
              <Row label="Paid at">
                <time dateTime={receipt.paidAt}>{utc(receipt.paidAt)}</time>
              </Row>
            ) : null}
            <Row label="Verified at">
              <time dateTime={receipt.verifiedAt}>{utc(receipt.verifiedAt)}</time>
            </Row>
          </>
        ) : null}
        {invoice.settlementSignature ? (
          <Row label="Transaction">
            <span className="font-mono text-label">
              <InkLink
                href={solscanTxUrl(invoice.settlementSignature, network)}
                external
                tone="accent"
                icon={<ArrowUpRight size={13} />}
              >
                {shortenAddress(invoice.settlementSignature, 8)} on Solscan
              </InkLink>
            </span>
          </Row>
        ) : null}
      </dl>

      {receipt?.paidWith?.symbol === "SOL" ? (
        <p className="mt-3 text-label text-ink-3">The SOL amount includes the rent of any token account the payment opened.</p>
      ) : null}
      {receipt && !safety ? (
        <p className="mt-3 text-label text-ink-3">No safety snapshot is on record for the token spent in this payment.</p>
      ) : null}
      {usesCoingecko ? (
        <p className="mt-3 text-label text-ink-3">
          {coingeckoDataLabel([
            invoice.pricing?.source === "coingecko" ? "Exchange rate" : null,
            receipt?.paidWithUsd !== null && receipt?.paidWithUsd !== undefined ? "USD value" : null,
            safety && safety.source !== "direct" ? "token safety data" : null,
          ])}
          : <CoingeckoCredit />
        </p>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 print:hidden">
        <Button kind="quiet" size="sm" onClick={() => void copy("summary")}>
          {copied === "summary" ? "Summary copied" : "Copy receipt summary"}
        </Button>
        <InkLink onClick={() => void copy("link")}>{copied === "link" ? "Link copied" : "Copy receipt link"}</InkLink>
        {standalone ? (
          <InkLink onClick={() => window.print()}>Print or save as PDF</InkLink>
        ) : (
          <InkLink href={receiptPath} icon={<ArrowUpRight size={13} />}>
            Open receipt page
          </InkLink>
        )}
      </div>
    </section>
  );
}
