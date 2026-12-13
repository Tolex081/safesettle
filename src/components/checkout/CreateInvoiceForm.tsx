"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Check, Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { QrCode } from "@/components/ui/QrCode";
import { callApi } from "@/lib/api/client";
import { formatUsdcAmount } from "@/lib/format";
import { isOnCurveAddress, shortenAddress } from "@/lib/solana/address";
import { usdcInWords } from "@/lib/words";
import { useInvoiceWatch } from "./useInvoiceWatch";
import { INVOICE_MEMO_MAX_LENGTH, USDC_AMOUNT_REGEX, type PaymentInvoice } from "@/types/invoice";

type FormState =
  | { phase: "editing"; error: string | null }
  | { phase: "saving" }
  | { phase: "created"; invoice: PaymentInvoice; link: string };

function validate(name: string, wallet: string, amount: string): string | null {
  if (!name.trim()) return "Enter the name payers will see.";
  if (!isOnCurveAddress(wallet.trim())) return "Enter a regular Solana wallet address (not a token account or program).";
  if (!USDC_AMOUNT_REGEX.test(amount.trim()) || !/[1-9]/.test(amount)) {
    return "Enter a USDC amount greater than zero, with at most 6 decimals.";
  }
  return null;
}

function Field({
  id,
  label,
  aside,
  hint,
  children,
}: {
  id: string;
  label: ReactNode;
  aside?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-label font-semibold text-ink-2">
          {label}
        </label>
        {aside}
      </div>
      <div className="mt-2">{children}</div>
      {hint ? <p className="mt-2 text-label text-ink-3">{hint}</p> : null}
    </div>
  );
}

/**
 * The invoice as the payer will read it, filled in live while the merchant types:
 * who is paid, the amount in figures and in words, and the note.
 */
function RemittancePreview({
  name,
  amount,
  words,
  memo,
}: {
  name: string;
  amount: string;
  words: string | null;
  memo: string;
}) {
  const figure = words ? formatUsdcAmount(amount) : "0.00";
  return (
    <div aria-hidden className="hidden md:block">
      <p className="text-label font-semibold text-ink-3">Your client will see</p>
      <div className="mt-3 rounded-xl bg-paper-deep p-6 lg:p-7">
        <div className="flex items-baseline justify-between gap-6">
          <p className="text-label text-ink-2">Invoice from</p>
          <span className="inline-flex items-center gap-2 text-label text-ink-2">
            <span className="size-1.5 rounded-full bg-ink-3" />
            Awaiting payment
          </span>
        </div>
        <p className={`sign mt-1 truncate text-title ${name.trim() ? "text-ink" : "text-ink-3"}`}>
          {name.trim() || "Your name or business"}
        </p>
        <p className={`figures sign mt-8 text-numeral leading-none ${words ? "text-ink" : "text-ink-3"}`}>
          {figure} <span className="text-title font-semibold tracking-normal text-ink-2">USDC</span>
        </p>
        <p className="mt-4 border-t border-rule-strong/70 pt-3 text-small text-ink-2">
          {words ?? "The amount, written out in words"}
        </p>
        {memo.trim() ? <p className="mt-3 text-small text-ink">{memo}</p> : null}
      </div>
    </div>
  );
}

export function CreateInvoiceForm({ intro }: { intro: ReactNode }) {
  const frame = (main: ReactNode, preview: ReactNode) => (
    <div className="grid gap-y-8 pt-10 pb-20 md:pt-14 lg:grid-cols-12 lg:gap-x-10">
      <div className="lg:col-span-7">
        {intro}
        <div className="mt-8 rounded-xl border border-rule p-6 md:p-8">{main}</div>
      </div>
      <aside className="lg:col-span-5 lg:pt-[7.5rem]">
        <div className="lg:sticky lg:top-24">{preview}</div>
      </aside>
    </div>
  );

  const { publicKey } = useWallet();
  const connected = publicKey?.toBase58() ?? null;

  const [merchantName, setMerchantName] = useState("");
  const [merchantWallet, setMerchantWallet] = useState("");
  const [amountUsdc, setAmountUsdc] = useState("");
  const [memo, setMemo] = useState("");
  const [state, setState] = useState<FormState>({ phase: "editing", error: null });
  const [copied, setCopied] = useState(false);
  const [paidId, setPaidId] = useState<string | null>(null);

  // The merchant sees the invoice turn Paid here, however the client pays.
  const createdId = state.phase === "created" ? state.invoice.id : null;
  useInvoiceWatch(createdId ?? "", createdId !== null && paidId !== createdId, (paid) => {
    if (paid.status === "PAID") setPaidId(paid.id);
  });

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const error = validate(merchantName, merchantWallet, amountUsdc);
    if (error) {
      setState({ phase: "editing", error });
      return;
    }
    setState({ phase: "saving" });
    const res = await callApi<PaymentInvoice>("/api/invoice", {
      json: {
        merchantName: merchantName.trim(),
        merchantWallet: merchantWallet.trim(),
        amountUsdc: amountUsdc.trim(),
        ...(memo.trim() ? { memo: memo.trim() } : {}),
      },
    });
    if (!res.ok) {
      const detail = res.error.issues?.map((i) => i.message).join(" ");
      setState({ phase: "editing", error: detail ? `${res.error.message}: ${detail}` : res.error.message });
      return;
    }
    setCopied(false);
    setState({ phase: "created", invoice: res.data, link: `${window.location.origin}/pay/${res.data.id}` });
  };

  const copyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (state.phase === "created") {
    const { invoice, link } = state;
    const words = usdcInWords(invoice.amountUsdc);
    return frame(
      <section aria-live="polite">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="inline-flex h-7 items-center gap-2 rounded-[4px] bg-plate-safe px-2.5 text-small font-semibold text-on-plate-safe">
            <Check size={14} />
            {paidId === invoice.id ? "Paid" : "Invoice created"}
          </p>
          {paidId === invoice.id ? (
            <InkLink href={`/receipt/${invoice.id}`} tone="ink" className="text-small font-medium">
              View receipt
            </InkLink>
          ) : (
            <span className="inline-flex items-center gap-2 text-small text-ink-3">
              <span aria-hidden className="hall-pulse size-1.5 rounded-full bg-accent" />
              Waiting for payment. This page updates when your client pays.
            </span>
          )}
        </div>
        <p className="figures sign mt-5 text-[clamp(2.75rem,5vw,3.75rem)] leading-none">
          {formatUsdcAmount(invoice.amountUsdc)}{" "}
          <span className="text-[0.4em] font-semibold tracking-normal text-ink-2">USDC</span>
        </p>
        {words ? <p className="mt-4 border-t border-rule pt-3 text-ui text-ink-2">{words}</p> : null}
        <p className="mt-3 text-ui text-ink-2">
          Payable to <span className="font-semibold text-ink">{invoice.merchantName}</span> (
          <span className="font-mono text-small">{shortenAddress(invoice.merchantWallet)}</span>)
        </p>

        <div className="mt-8 border-t border-rule pt-8">
          <Field id="payment-link" label="Shareable payment link">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="payment-link"
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                className="field font-mono text-small sm:flex-1"
              />
              <Button kind="quiet" onClick={() => void copyLink(link)}>
                {copied ? "Copied" : "Copy link"}
              </Button>
            </div>
          </Field>
          <div className="mt-6 flex items-center gap-5">
            <div className="shrink-0 rounded-lg border border-rule bg-white p-1.5">
              <QrCode value={link} size={112} label="QR code of the payment link" />
            </div>
            <p className="max-w-[36ch] text-small leading-relaxed text-ink-2">
              In person? Your client scans this to open the payment page on their phone. The page also shows a Solana
              Pay code they can scan with a wallet app.
            </p>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4 text-ui">
          <ButtonLink href={`/pay/${invoice.id}`}>Open payment page</ButtonLink>
          <InkLink
            onClick={() => {
              setAmountUsdc("");
              setMemo("");
              setState({ phase: "editing", error: null });
            }}
          >
            Create another invoice
          </InkLink>
        </div>
      </section>,
      <RemittancePreview
        name={invoice.merchantName}
        amount={invoice.amountUsdc}
        words={words}
        memo={invoice.memo ?? ""}
      />,
    );
  }

  const saving = state.phase === "saving";
  const amountWords = USDC_AMOUNT_REGEX.test(amountUsdc.trim()) ? usdcInWords(amountUsdc) : null;
  return frame(
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-7">
      <div className="grid items-start gap-7 md:grid-cols-2 md:gap-5">
        <Field id="merchant-name" label="Your name or business">
          <input
            id="merchant-name"
            value={merchantName}
            onChange={(e) => setMerchantName(e.target.value)}
            maxLength={80}
            placeholder="Ada's Design Studio"
            className="field"
          />
        </Field>

        <Field
          id="amount"
          label="Amount"
          hint={
            <span className={amountWords ? "text-ink-2" : undefined}>
              {amountWords ?? "Written out here in words as you type, so the figure can't be misread."}
            </span>
          }
        >
          <div className="relative">
            <input
              id="amount"
              value={amountUsdc}
              onChange={(e) => setAmountUsdc(e.target.value)}
              inputMode="decimal"
              placeholder="25.00"
              className="field figures pr-16 text-title font-semibold"
            />
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-small font-semibold text-ink-2">
              USDC
            </span>
          </div>
        </Field>
      </div>

      <Field
        id="merchant-wallet"
        label="Receiving wallet"
        aside={
          connected && connected !== merchantWallet ? (
            <span className="text-label">
              <InkLink onClick={() => setMerchantWallet(connected)}>Use connected wallet</InkLink>
            </span>
          ) : null
        }
        hint="USDC is delivered to this wallet's USDC account."
      >
        <input
          id="merchant-wallet"
          value={merchantWallet}
          onChange={(e) => setMerchantWallet(e.target.value)}
          placeholder="Solana wallet address"
          autoComplete="off"
          spellCheck={false}
          className="field font-mono text-ui placeholder:font-sans"
        />
      </Field>

      <Field
        id="memo"
        label={
          <>
            Note for the payer <span className="font-normal text-ink-3">(optional)</span>
          </>
        }
        hint="Shown on the payment page only, not written on-chain."
      >
        <input
          id="memo"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          maxLength={INVOICE_MEMO_MAX_LENGTH}
          placeholder="Logo design, invoice #42"
          className="field"
        />
      </Field>

      {state.phase === "editing" && state.error ? (
        <p
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-risk/35 bg-plate-risk/5 px-4 py-3 text-ui text-risk"
        >
          <Warning size={16} className="mt-[3px] shrink-0" />
          {state.error}
        </p>
      ) : null}

      <div className="border-t border-rule pt-6">
        <Button type="submit" disabled={saving} arrow={!saving} size="lg" className="w-full sm:w-auto">
          {saving ? "Creating…" : "Create payment link"}
        </Button>
      </div>
    </form>,
    <RemittancePreview name={merchantName} amount={amountUsdc} words={amountWords} memo={memo} />,
  );
}
