"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useSignedInWallet } from "@/components/providers/WalletContextProvider";
import { useInvoiceWatch } from "@/components/checkout/useInvoiceWatch";
import { Button } from "@/components/ui/Button";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { ArrowUpRight, Check } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { QrCode } from "@/components/ui/QrCode";
import { WalletButton } from "@/components/wallet/WalletButton";
import { callApi } from "@/lib/api/client";
import { formatUsdcAmount } from "@/lib/format";
import {
  DISPLAY_CURRENCIES,
  formatFiat,
  formatRate,
  isFiatAmount,
  usdcForPrice,
  type PricingCurrency,
} from "@/lib/fx/currencies";
import { playPaidChime, unlockAudio, vibratePaid } from "@/lib/pos/alerts";
import { isValidSolanaAddress, shortenAddress } from "@/lib/solana/address";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanTxUrl } from "@/lib/solana/explorer";
import type { UsdcRates } from "@/types/fx";
import type { PaymentInvoice } from "@/types/invoice";

// ── Merchant setup, kept on this device ───────────────────────

const STORAGE_KEY = "safesettle:pos";
const CHANGE_EVENT = "safesettle-pos-change";

interface PosConfig {
  merchantName: string;
  merchantWallet: string;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeConfig(config: PosConfig | null) {
  try {
    if (config) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode: the setup lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function parseConfig(raw: string | null): PosConfig | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PosConfig>;
    return typeof v.merchantName === "string" && typeof v.merchantWallet === "string" && isValidSolanaAddress(v.merchantWallet)
      ? { merchantName: v.merchantName, merchantWallet: v.merchantWallet }
      : null;
  } catch {
    return null;
  }
}

/** undefined while the page hydrates (storage is not read on the server). */
function usePosConfig(): PosConfig | null | undefined {
  const raw = useSyncExternalStore(subscribe, readRaw, () => undefined as unknown as string | null);
  return useMemo(() => (raw === undefined ? undefined : parseConfig(raw)), [raw]);
}

// ── Keypad entry ──────────────────────────────────────────────

const MAX_WHOLE_DIGITS = 9;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"] as const;
type Key = (typeof KEYS)[number];

function pressKey(entry: string, key: Key): string {
  if (key === "back") return entry.slice(0, -1);
  if (key === ".") return entry.includes(".") ? entry : `${entry || "0"}.`;
  const [whole = "", fraction] = entry.split(".");
  if (fraction !== undefined) return fraction.length >= 2 ? entry : entry + key;
  if (whole === "0") return key;
  return whole.length >= MAX_WHOLE_DIGITS ? entry : entry + key;
}

/** "12." → "12", "" → "" */
const normalized = (entry: string) => entry.replace(/\.$/, "");

const RATE_REFRESH_MS = 30_000;
const clock = new Intl.DateTimeFormat("en-US", { timeStyle: "medium" });

type Stage =
  | { kind: "keypad" }
  | { kind: "charging"; invoice: PaymentInvoice; solanaPayUrl: string | null; qr: "usdc" | "any" }
  | { kind: "paid"; invoice: PaymentInvoice };

// ── Terminal ──────────────────────────────────────────────────

/**
 * A point-of-sale terminal for a phone or a Solana Seeker: key in the price, tap Charge,
 * and the customer scans a Solana Pay QR code (exact USDC) or the checkout link (pay with
 * any liquid token). The terminal watches Solana and chimes once the payment is verified.
 */
export function PosTerminal() {
  const config = usePosConfig();
  const { address: connectedWallet } = useSignedInWallet();

  if (config === undefined) {
    return <div className="hall-pulse mx-auto mt-10 h-96 w-full max-w-[440px] rounded-xl bg-paper-deep" aria-label="Loading" />;
  }
  if (!config) return <PosSetup connectedWallet={connectedWallet} />;
  return <PosRegister config={config} />;
}

function PosSetup({
  connectedWallet,
  initial,
  onSaved,
}: {
  connectedWallet: string | null;
  initial?: PosConfig;
  onSaved?: () => void;
}) {
  const [name, setName] = useState(initial?.merchantName ?? "");
  const [wallet, setWallet] = useState(initial?.merchantWallet ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const merchantName = name.trim();
    const merchantWallet = wallet.trim();
    if (!merchantName) return setError("Enter the name customers will see.");
    if (!isValidSolanaAddress(merchantWallet)) return setError("Enter a valid Solana wallet address.");
    writeConfig({ merchantName, merchantWallet });
    onSaved?.();
  };

  return (
    <form onSubmit={submit} className="mx-auto mt-8 w-full max-w-[440px] rounded-xl border border-rule p-6">
      <h2 className="text-title font-bold">Set up this terminal</h2>
      <p className="mt-2 text-small leading-relaxed text-ink-2">
        Sales settle as USDC straight to your wallet. Saved on this device only.
      </p>
      <label className="mt-6 block text-small font-semibold" htmlFor="pos-name">
        Business name
      </label>
      <input
        id="pos-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoComplete="organization"
        className="mt-2 h-12 w-full rounded-md border-[1.5px] border-rule-strong bg-paper px-3 text-input focus:border-ink focus:outline-none"
      />
      <label className="mt-5 block text-small font-semibold" htmlFor="pos-wallet">
        Receiving wallet
      </label>
      <input
        id="pos-wallet"
        value={wallet}
        onChange={(e) => setWallet(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        className="figures mt-2 h-12 w-full rounded-md border-[1.5px] border-rule-strong bg-paper px-3 text-small focus:border-ink focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3 text-label text-ink-2">
        {connectedWallet ? (
          <InkLink onClick={() => setWallet(connectedWallet)}>Use my connected wallet ({shortenAddress(connectedWallet)})</InkLink>
        ) : (
          <>
            <span>Or connect it:</span>
            <WalletButton />
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-small text-risk">
          {error}
        </p>
      ) : null}
      <Button type="submit" arrow className="mt-6 w-full">
        Open the register
      </Button>
    </form>
  );
}

function PosRegister({ config }: { config: PosConfig }) {
  const [entry, setEntry] = useState("");
  const [currency, setCurrency] = useState<PricingCurrency>("USDC");
  const [rates, setRates] = useState<{ data: UsdcRates; at: number } | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "keypad" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const audio = useRef<AudioContext | null>(null);

  // Live rates while a fiat price is being keyed in, refreshed every 30 seconds.
  const wantsRates = stage.kind === "keypad" && currency !== "USDC";
  useEffect(() => {
    if (!wantsRates) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const res = await callApi<UsdcRates>("/api/fx/rates", { signal: controller.signal });
        if (res.ok) setRates({ data: res.data, at: Date.now() });
      } catch {
        return; // aborted
      }
      timer = setTimeout(() => void load(), RATE_REFRESH_MS);
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [wantsRates]);

  const amount = normalized(entry);
  const rate = currency !== "USDC" ? (rates?.data.rates[currency] ?? null) : null;
  const valid = isFiatAmount(amount);
  const usdcPreview = currency === "USDC" ? (valid ? amount : null) : valid && rate ? usdcForPrice(amount, rate.perUsdc) : null;

  const press = useCallback((key: Key) => {
    setError(null);
    setEntry((e) => pressKey(e, key));
  }, []);

  const charge = useCallback(async () => {
    if (!valid || busy) return;
    // Unlocked on this tap so the "paid" chime can play later without one.
    audio.current = unlockAudio(audio.current);
    setBusy(true);
    setError(null);
    const priced = currency === "USDC" ? { amountUsdc: amount } : { price: { currency, amount } };
    const res = await callApi<PaymentInvoice>("/api/invoice", {
      json: { merchantName: config.merchantName, merchantWallet: config.merchantWallet, memo: "In-store sale", ...priced },
    });
    if (!res.ok) {
      setBusy(false);
      setError(res.error.message);
      return;
    }
    const link = await callApi<{ url: string }>(`/api/invoice/solana-pay?id=${encodeURIComponent(res.data.id)}`);
    setBusy(false);
    setStage({ kind: "charging", invoice: res.data, solanaPayUrl: link.ok ? link.data.url : null, qr: link.ok ? "usdc" : "any" });
  }, [amount, busy, config, currency, valid]);

  // A hardware keyboard works too: digits, ".", Backspace and Enter.
  useEffect(() => {
    if (stage.kind !== "keypad" || editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (/^[0-9.]$/.test(e.key)) press(e.key as Key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter") void charge();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage.kind, editing, press, charge]);

  const chargingId = stage.kind === "charging" ? stage.invoice.id : "";
  useInvoiceWatch(chargingId, stage.kind === "charging", (invoice) => {
    playPaidChime(audio.current);
    vibratePaid();
    setStage({ kind: "paid", invoice });
  });

  const newSale = () => {
    setEntry("");
    setError(null);
    setStage({ kind: "keypad" });
  };

  if (editing) {
    return (
      <div>
        <PosSetup connectedWallet={null} initial={config} onSaved={() => setEditing(false)} />
        <p className="mx-auto mt-3 w-full max-w-[440px] text-center text-label">
          <InkLink onClick={() => setEditing(false)}>Back to the register</InkLink>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-6 w-full max-w-[440px]">
      <div className="flex items-baseline justify-between gap-4 text-label text-ink-2">
        <span className="min-w-0 truncate">
          <span className="font-semibold text-ink">{config.merchantName}</span> · {shortenAddress(config.merchantWallet)}
        </span>
        {stage.kind === "keypad" ? <InkLink onClick={() => setEditing(true)}>Change</InkLink> : null}
      </div>

      {stage.kind === "keypad" ? (
        <div className="mt-4 rounded-xl border border-rule p-5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="pos-currency" className="text-label text-ink-2">
              Charge in
            </label>
            <select
              id="pos-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as PricingCurrency)}
              className="h-9 cursor-pointer rounded-md border-[1.5px] border-rule-strong bg-paper px-2 text-small focus:border-ink focus:outline-none"
            >
              <option value="USDC">USDC</option>
              {DISPLAY_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <output aria-live="polite" className="figures sign mt-6 block min-h-[64px] text-right text-numeral leading-none break-all">
            {currency === "USDC" ? (
              <>
                {entry || "0"} <span className="text-title font-normal tracking-normal text-ink-2">USDC</span>
              </>
            ) : valid ? (
              formatFiat(amount, currency)
            ) : (
              <span className="text-ink-3">{entry || "0"}</span>
            )}
          </output>
          <p className="figures mt-2 min-h-5 text-right text-label text-ink-2">
            {currency === "USDC"
              ? "Settles as exactly this USDC"
              : rate
                ? `${usdcPreview ? `≈ ${formatUsdcAmount(usdcPreview)} USDC · ` : ""}${formatRate(rate.perUsdc, currency)}`
                : "Loading live rate…"}
          </p>
          {currency !== "USDC" && rates ? (
            <p className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-label text-ink-3">
              <span>
                {rate?.source === "fallback" ? "Approximate rate" : "Live rate"}, updated {clock.format(rates.at)}
              </span>
              <CoingeckoCredit />
            </p>
          ) : null}

          <div className="mt-5 grid grid-cols-3 gap-2" role="group" aria-label="Keypad">
            {KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => press(key)}
                aria-label={key === "back" ? "Delete last digit" : key === "." ? "Decimal point" : key}
                className="figures h-16 cursor-pointer rounded-lg border border-rule bg-paper text-figure font-semibold text-ink transition-colors duration-150 select-none hover:bg-paper-deep active:bg-paper-sunk"
              >
                {key === "back" ? "⌫" : key}
              </button>
            ))}
          </div>

          {error ? (
            <p role="alert" className="mt-4 text-small text-risk">
              {error}
            </p>
          ) : null}
          <Button size="lg" arrow className="mt-5 w-full" disabled={!valid || busy || (currency !== "USDC" && !rate)} onClick={() => void charge()}>
            {busy ? "Creating charge…" : usdcPreview ? `Charge ${formatUsdcAmount(usdcPreview)} USDC` : "Charge"}
          </Button>
        </div>
      ) : stage.kind === "charging" ? (
        <ChargeView stage={stage} onQr={(qr) => setStage({ ...stage, qr })} onCancel={newSale} />
      ) : (
        <PaidView invoice={stage.invoice} onNext={newSale} />
      )}
    </div>
  );
}

function ChargeView({
  stage,
  onQr,
  onCancel,
}: {
  stage: Extract<Stage, { kind: "charging" }>;
  onQr: (qr: "usdc" | "any") => void;
  onCancel: () => void;
}) {
  const { invoice, solanaPayUrl, qr } = stage;
  const checkoutUrl = `${window.location.origin}/pay/${invoice.id}`;
  const url = qr === "usdc" && solanaPayUrl ? solanaPayUrl : checkoutUrl;
  const usdc = formatUsdcAmount(invoice.amountUsdc);

  return (
    <div className="mt-4 rounded-xl border border-rule p-5">
      <p className="figures sign text-center text-numeral leading-none">
        {usdc} <span className="text-title font-normal tracking-normal text-ink-2">USDC</span>
      </p>
      {invoice.pricing ? (
        <p className="figures mt-2 text-center text-label text-ink-2">
          {formatFiat(invoice.pricing.amount, invoice.pricing.currency)} at {formatRate(invoice.pricing.perUsdc, invoice.pricing.currency)},
          locked {clock.format(Date.parse(invoice.pricing.lockedAt))}
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-paper-sunk p-1 text-small font-semibold" role="tablist">
        {(
          [
            ["usdc", "Pay in USDC"],
            ["any", "Pay with any token"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={qr === mode}
            disabled={mode === "usdc" && !solanaPayUrl}
            onClick={() => onQr(mode)}
            className={`h-10 cursor-pointer rounded-md transition-colors duration-200 disabled:cursor-not-allowed disabled:text-ink-3 ${
              qr === mode ? "bg-paper text-ink shadow-sm" : "text-ink-2 hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5 flex justify-center">
        <div className="rounded-xl border border-rule bg-white p-2">
          <QrCode
            value={url}
            size={248}
            label={qr === "usdc" ? `Solana Pay QR code for ${usdc} USDC` : `Checkout link QR code for ${usdc} USDC`}
          />
        </div>
      </div>
      <p className="mt-4 text-center text-small leading-relaxed text-ink-2">
        {qr === "usdc"
          ? "Scan with Phantom, Solflare or any Solana Pay wallet."
          : "Opens SafeSettle checkout: pay with SOL, memecoins or tokenized stocks that pass the liquidity check."}
      </p>
      <p className="mt-3 flex items-center justify-center gap-2 text-label text-ink-3" aria-live="polite">
        <span aria-hidden className="hall-pulse size-2 rounded-full bg-accent" />
        Watching Solana for the payment…
      </p>
      <div className="mt-5 flex justify-center gap-5 text-label">
        <InkLink href={checkoutUrl} external tone="muted">
          Open checkout
        </InkLink>
        <InkLink onClick={onCancel} tone="muted">
          Cancel sale
        </InkLink>
      </div>
    </div>
  );
}

function PaidView({ invoice, onNext }: { invoice: PaymentInvoice; onNext: () => void }) {
  const receipt = invoice.receipt ?? null;
  const network = getSolanaNetwork();
  return (
    <div role="status" aria-live="assertive" className="pos-paid mt-4 overflow-hidden rounded-xl bg-plate-safe p-6 text-on-plate-safe">
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-on-plate-safe text-plate-safe">
          <Check size={26} />
        </span>
        <p className="sign text-heading-lg leading-none">Paid</p>
      </div>
      <p className="figures sign mt-6 text-numeral leading-none">
        {formatUsdcAmount(invoice.amountUsdc)} <span className="text-title font-normal tracking-normal">USDC</span>
      </p>
      <p className="mt-3 text-small leading-relaxed">
        {invoice.pricing ? `${formatFiat(invoice.pricing.amount, invoice.pricing.currency)} · ` : ""}
        {receipt?.paidWith
          ? `Paid with ${receipt.paidWith.amount} ${receipt.paidWith.symbol}`
          : "Verified on Solana"}
        . Exactly this USDC is in your wallet.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 text-small font-semibold">
        <Button kind="quiet" onClick={onNext} arrow>
          New sale
        </Button>
        <a href={`/receipt/${invoice.id}`} className="underline underline-offset-4">
          Receipt
        </a>
        {invoice.settlementSignature ? (
          <a
            href={solscanTxUrl(invoice.settlementSignature, network)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-4"
          >
            Solscan <ArrowUpRight size={13} />
          </a>
        ) : null}
      </div>
    </div>
  );
}
