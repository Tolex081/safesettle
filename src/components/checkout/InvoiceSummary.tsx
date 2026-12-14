import type { ReactNode } from "react";
import { ArrowUpRight } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import type { SolanaNetwork } from "@/lib/env/public";
import { formatUsdcAmount } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { solscanAccountUrl, solscanTxUrl } from "@/lib/solana/explorer";
import { usdcInWords } from "@/lib/words";
import type { PaymentInvoice } from "@/types/invoice";
import { InvoicePricing } from "./InvoicePricing";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-t border-rule-strong/60 py-3 text-small">
      <dt className="shrink-0 text-ink-2">{label}</dt>
      <dd className="min-w-0 truncate text-right">{children}</dd>
    </div>
  );
}

/** The invoice: the amount is the only headline, stated in figures and in words. */
export function InvoiceSummary({ invoice, network }: { invoice: PaymentInvoice; network: SolanaNetwork }) {
  const paid = invoice.status === "PAID";
  const words = usdcInWords(invoice.amountUsdc);
  return (
    <section aria-label="Invoice" className="rounded-xl bg-paper-deep p-6 md:p-8">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <p className="text-label text-ink-2">Invoice from</p>
          <p className="sign mt-1 text-heading-sm leading-tight">{invoice.merchantName}</p>
        </div>
        {paid ? (
          <span className="stamp mt-1 text-title text-safe">Paid</span>
        ) : (
          <span className="mt-1 inline-flex h-7 items-center gap-2 rounded-full border border-rule-strong bg-paper px-3 text-label whitespace-nowrap text-ink-2">
            <span aria-hidden className="size-1.5 rounded-full bg-ink-3" />
            Awaiting payment
          </span>
        )}
      </div>

      <p className="figures sign mt-10 text-[clamp(3rem,6vw,4.5rem)] leading-[0.95]">
        {formatUsdcAmount(invoice.amountUsdc)}{" "}
        <span className="text-[0.32em] font-semibold tracking-normal text-ink-2">USDC</span>
      </p>
      {words ? <p className="mt-4 text-ui text-ink-2">{words}</p> : null}
      {invoice.pricing ? (
        <InvoicePricing
          {...invoice.pricing}
          amountUsdc={invoice.amountUsdc}
          className="mt-5 max-w-[52ch]"
        />
      ) : null}
      {invoice.memo ? (
        <p className="mt-5 max-w-[52ch] rounded-lg bg-paper px-4 py-3 text-ui leading-relaxed text-ink">{invoice.memo}</p>
      ) : null}

      <dl className="mt-8">
        <Row label="Paid to">
          <span className="font-mono text-label">
            <InkLink href={solscanAccountUrl(invoice.merchantWallet, network)} external tone="ink" title={invoice.merchantWallet}>
              {shortenAddress(invoice.merchantWallet, 6)}
            </InkLink>
          </span>
        </Row>
        <Row label="Created">
          <time dateTime={invoice.createdAt} className="figures">
            {invoice.createdAt.slice(0, 16).replace("T", " ")} UTC
          </time>
        </Row>
        <Row label="Invoice">
          <span className="font-mono text-label text-ink-2">{invoice.id}</span>
        </Row>
        {paid && invoice.settlementSignature ? (
          <Row label="Settlement">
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
    </section>
  );
}
