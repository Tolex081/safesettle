"use client";

import { useState } from "react";
import { QrCode } from "@/components/ui/QrCode";

/**
 * A Solana Pay QR code for the exact USDC amount. The payment page watches for the payment
 * (see useInvoiceWatch), so the invoice turns Paid on its own once the phone wallet sends it.
 */
export function PayFromPhone({
  url,
  amountLabel,
  defaultOpen,
}: {
  url: string;
  amountLabel: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group mt-8 rounded-lg border border-rule px-5 py-4 text-small"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-ink-2 transition-colors duration-300 hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="font-semibold text-ink">Pay from your phone</span>
        <span className="text-label">{open ? "Hide QR code" : "Show QR code"}</span>
      </summary>
      <div className="mt-5 flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <div className="rounded-xl border border-rule bg-white p-2">
          <QrCode value={url} size={196} label={`Solana Pay QR code for ${amountLabel} USDC`} />
        </div>
        <div className="min-w-0 max-w-[40ch] space-y-3 leading-relaxed text-ink-2">
          <p>
            Scan with Phantom, Solflare or any Solana Pay wallet to send exactly{" "}
            <span className="figures font-semibold text-ink">{amountLabel} USDC</span>. The invoice memo is included, so
            the payment is matched automatically.
          </p>
          <p className="text-label text-ink-3">
            Pays in USDC only. To pay with another token, connect a wallet here instead.
          </p>
          <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-label">
            <a href={url} className="font-semibold text-accent underline decoration-rule-strong underline-offset-4 sm:hidden">
              Open in wallet app
            </a>
            <span className="inline-flex items-center gap-2 text-ink-3">
              <span aria-hidden className="hall-pulse size-1.5 rounded-full bg-accent" />
              Watching for the payment…
            </span>
          </p>
        </div>
      </div>
    </details>
  );
}
