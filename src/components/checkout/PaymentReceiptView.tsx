"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowUpRight, Check } from "@/components/ui/Icon";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { InkLink } from "@/components/ui/InkLink";
import type { SolanaNetwork } from "@/lib/env/public";
import { formatTokenAmount, formatUsd, formatUsdcAmount } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { solscanAccountUrl, solscanTxUrl } from "@/lib/solana/explorer";
import type { PaymentInvoice } from "@/types/invoice";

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

/**
 * The payer's proof of payment: what was spent and what its USD value was when the
 * payment was verified, what the merchant received, the fee and the transaction.
 * Printable; on the payment page it links to the standalone receipt.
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
  const [copied, setCopied] = useState(false);
  const receipt = invoice.receipt ?? null;
  const delivered = receipt?.usdcDelivered ?? invoice.amountUsdc;
  const receiptPath = `/receipt/${invoice.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${receiptPath}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-live="polite">
      <p className="inline-flex h-9 items-center gap-2 rounded-md bg-plate-safe px-3 text-ui font-semibold text-on-plate-safe">
        <Check size={16} />
        Payment received
      </p>
      <p className="mt-3 max-w-[48ch] text-ui leading-relaxed text-ink-2">
        {formatUsdcAmount(delivered)} USDC was delivered to {invoice.merchantName}&apos;s wallet and verified on-chain.
      </p>

      <dl className="figures mt-6">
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
        <Row label="Merchant received">
          <span className="font-semibold text-ink">{formatUsdcAmount(delivered)} USDC</span>
        </Row>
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
                {shortenAddress(invoice.settlementSignature, 8)}
              </InkLink>
            </span>
          </Row>
        ) : null}
      </dl>

      {receipt?.paidWith?.symbol === "SOL" ? (
        <p className="mt-3 text-label text-ink-3">The SOL amount includes the rent of any token account the payment opened.</p>
      ) : null}
      {receipt?.paidWithUsd !== null && receipt?.paidWithUsd !== undefined ? (
        <p className="mt-3 text-label text-ink-3">
          USD value: <CoingeckoCredit />
        </p>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 print:hidden">
        <Button kind="quiet" size="sm" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
        {standalone ? (
          <InkLink onClick={() => void copy()}>{copied ? "Link copied" : "Copy receipt link"}</InkLink>
        ) : (
          <InkLink href={receiptPath} icon={<ArrowUpRight size={13} />}>
            Open receipt page
          </InkLink>
        )}
      </div>
    </section>
  );
}
