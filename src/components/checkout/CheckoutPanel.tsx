"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { motion, type Variants } from "motion/react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SafetyBadge } from "@/components/audit/SafetyBadge";
import { TokenizedStockNote } from "@/components/audit/TokenizedStock";
import { useSignedInWallet } from "@/components/providers/WalletContextProvider";
import { Button } from "@/components/ui/Button";
import { ArrowRight, ArrowUpRight, Check, Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { WalletButton } from "@/components/wallet/WalletButton";
import { INK } from "@/lib/theme";
import { callApi } from "@/lib/api/client";
import { formatPct, formatTokenAmount, formatUsdcAmount } from "@/lib/format";
import { baseUnitsToUiNumber } from "@/lib/solana/amounts";
import { recommendPayToken, type PayTokenRecommendation } from "@/lib/checkout/recommend";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanTxUrl } from "@/lib/solana/explorer";
import type { ApiFailure, ApiResponse } from "@/types/api";
import type { CheckoutHoldingsResult, CheckoutToken } from "@/types/checkout";
import { isTransactionSignature } from "@/types/common";
import type { ConfirmPaymentResult, PaymentInvoice } from "@/types/invoice";
import type { SwapBuildResult, SwapQuoteResult } from "@/types/swap";
import { InvoiceSummary } from "./InvoiceSummary";
import { LiquidityCheckView } from "./LiquidityCheckView";
import { PayFromPhone } from "./PayFromPhone";
import { PaymentReceiptView } from "./PaymentReceiptView";
import { TokenPicker } from "./TokenPicker";
import { useInvoiceWatch } from "./useInvoiceWatch";

const SLIPPAGE_OPTIONS_BPS = [50, 100, 200] as const;
const QUOTE_REFRESH_MS = 30_000;
const VERIFY_ATTEMPTS = 4;
const VERIFY_RETRY_MS = 2_000;
/**
 * A transaction prepared in the background is used only while its blockhash is young:
 * blockhashes expire after about a minute, and the quote refresh rebuilds it every 30s.
 */
const PREBUILT_MAX_AGE_MS = 40_000;

type HoldingsEntry = { key: string; result: ApiResponse<CheckoutHoldingsResult> };
type QuoteEntry = {
  key: string;
  mint: string;
  slippageBps: number;
  /** When the quote arrived (ms). Background tabs throttle the refresh timer, so pay checks this. */
  fetchedAt: number;
  result: ApiResponse<SwapQuoteResult>;
};
/**
 * What the payer accepted for a HIGH_SLIPPAGE token: that token, at that slippage, up to
 * that maximum spend. A refreshed quote that could cost more needs a new confirmation.
 */
type Acceptance = { mint: string; slippageBps: number; maxInputAmountRaw: string };
/** A payment transaction built ahead of the click, for one quote and acceptance. */
type Prebuilt = { key: string; builtAt: number; data: SwapBuildResult };

type PayState =
  | { phase: "idle" }
  | { phase: "building" | "signing" }
  | { phase: "confirming" | "verifying"; signature: string }
  | { phase: "error"; message: string; signature: string | null };

const PAY_LABELS = {
  building: "Preparing transaction…",
  signing: "Approve the payment in your wallet…",
  confirming: "Confirming on Solana…",
  verifying: "Verifying the payment…",
} as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function failureMessage(failure: ApiFailure): string {
  const reasons = failure.error.issues?.filter((i) => i.path === "safety").map((i) => i.message) ?? [];
  return reasons.length > 0 ? `${failure.error.message} ${reasons.join(" ")}` : failure.error.message;
}

function walletErrorMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/reject|cancel|denied|declined/i.test(text)) return "You cancelled the payment in your wallet. Nothing was sent.";
  return "Your wallet could not send the transaction. Nothing was sent. Try again.";
}

function amount(raw: string, decimals: number): string {
  return formatTokenAmount(baseUnitsToUiNumber(raw, decimals));
}

export function CheckoutPanel({
  initialInvoice,
  solanaPayUrl,
}: {
  initialInvoice: PaymentInvoice;
  /** Solana Pay transfer request for the QR code; null once paid. */
  solanaPayUrl: string | null;
}) {
  const network = getSolanaNetwork();
  const { connection } = useConnection();
  const { sendTransaction } = useWallet();
  // Balances load only once the wallet has signed in, not on a bare connection.
  const { address: payer, waiting: signingIn } = useSignedInWallet();

  const [invoice, setInvoice] = useState(initialInvoice);
  const [holdingsNonce, setHoldingsNonce] = useState(0);
  const [holdings, setHoldings] = useState<HoldingsEntry | null>(null);
  const [selectedMint, setSelectedMint] = useState<string | null>(null);
  const [slippageBps, setSlippageBps] = useState<number>(SLIPPAGE_OPTIONS_BPS[0]);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [quote, setQuote] = useState<QuoteEntry | null>(null);
  const [acceptance, setAcceptance] = useState<Acceptance | null>(null);
  const [pay, setPay] = useState<PayState>({ phase: "idle" });
  const [prebuilt, setPrebuilt] = useState<Prebuilt | null>(null);
  /** Bumped after a transaction is used, so a retry finds a fresh one ready. */
  const [buildNonce, setBuildNonce] = useState(0);

  const pending = invoice.status === "PENDING";
  const amountLabel = formatUsdcAmount(invoice.amountUsdc);
  const busy = pay.phase !== "idle" && pay.phase !== "error";

  // ── Holdings (keyed by wallet + reload nonce; loading is derived, not stored) ──
  const holdingsKey = payer && pending ? `${payer}:${holdingsNonce}` : null;
  useEffect(() => {
    if (!holdingsKey || !payer) return;
    const controller = new AbortController();
    callApi<CheckoutHoldingsResult>(`/api/checkout/holdings?wallet=${encodeURIComponent(payer)}`, {
      signal: controller.signal,
    })
      .then((result) => setHoldings({ key: holdingsKey, result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [holdingsKey, payer]);

  const holdingsReady = holdings && holdings.key === holdingsKey ? holdings.result : null;
  const tokens = holdingsReady?.ok ? holdingsReady.data.tokens : [];
  // Smart Pay: until the payer picks a token, the best Safe one that covers the invoice is
  // preselected. A High-slippage fallback is only suggested, never preselected.
  const recommendation = useMemo(
    () => (holdingsReady?.ok ? recommendPayToken(holdingsReady.data.tokens, invoice.amountUsdc) : null),
    [holdingsReady, invoice.amountUsdc],
  );
  const autoMint = recommendation?.autoSelect ? recommendation.mint : null;
  const selectedToken: CheckoutToken | null =
    (payer && (tokens.find((t) => t.mint === selectedMint) ?? tokens.find((t) => t.mint === autoMint))) || null;
  const selectToken = (mint: string) => {
    setSelectedMint(mint);
    if (pay.phase === "error") setPay({ phase: "idle" });
  };

  // ── Quote (refreshes every 30s while idle) ──
  const quoteKey =
    payer && selectedToken && pending ? `${payer}:${selectedToken.mint}:${slippageBps}:${quoteNonce}` : null;
  const quoteMint = selectedToken?.mint ?? null;
  useEffect(() => {
    if (!quoteKey || !payer || !quoteMint) return;
    const controller = new AbortController();
    callApi<SwapQuoteResult>("/api/swap/quote", {
      json: { invoiceId: invoice.id, payerWallet: payer, inputMint: quoteMint, slippageBps },
      signal: controller.signal,
    })
      .then((result) => setQuote({ key: quoteKey, mint: quoteMint, slippageBps, fetchedAt: Date.now(), result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [quoteKey, payer, quoteMint, slippageBps, invoice.id]);

  useEffect(() => {
    if (!quoteMint || busy) return;
    const id = setInterval(() => setQuoteNonce((n) => n + 1), QUOTE_REFRESH_MS);
    return () => clearInterval(id);
  }, [quoteMint, busy]);

  // Coming back to a backgrounded tab: refresh a quote the throttled timer let go stale.
  const quoteFetchedAt = quote?.fetchedAt ?? null;
  useEffect(() => {
    if (!quoteMint || busy || quoteFetchedAt === null) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - quoteFetchedAt > QUOTE_REFRESH_MS) {
        setQuoteNonce((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [quoteMint, busy, quoteFetchedAt]);

  const shownQuote = quote && quote.mint === quoteMint && quote.slippageBps === slippageBps ? quote : null;
  const refreshing = quoteKey !== null && shownQuote?.key !== quoteKey;
  const q = shownQuote?.result.ok ? shownQuote.result.data : null;
  const accepted =
    q !== null &&
    acceptance !== null &&
    acceptance.mint === q.inputMint &&
    acceptance.slippageBps === slippageBps &&
    BigInt(q.maxInputAmountRaw) <= BigInt(acceptance.maxInputAmountRaw);
  const insufficient = q && selectedToken ? BigInt(selectedToken.balanceRaw) < BigInt(q.maxInputAmountRaw) : false;
  const needsConfirm = q?.safetyStatus === "HIGH_SLIPPAGE";
  const canPay = Boolean(q && !refreshing && !insufficient && (!needsConfirm || accepted) && !busy);

  // ── Prepare the transaction while the payer reads the quote ──
  // Building it takes the server a second or more (Jupiter, RPC, simulation). Doing that
  // here, and again on every quote refresh, lets "Pay" open the wallet at once.
  // Not tied to `busy`: a click while the build is still running waits for it.
  const prebuildable = Boolean(q && !refreshing && !insufficient && (!needsConfirm || accepted));
  const buildKey =
    prebuildable && shownQuote ? `${shownQuote.key}:${accepted ? "accepted" : "-"}:${buildNonce}` : null;
  const inflightBuild = useRef<{ key: string; promise: Promise<ApiResponse<SwapBuildResult>> } | null>(null);
  const buildBody = useMemo(
    () =>
      !payer || !q
        ? null
        : q.kind === "swap"
          ? { kind: "swap" as const, invoiceId: invoice.id, payerWallet: payer, quote: q.quote, acceptHighSlippage: accepted }
          : { kind: "direct" as const, invoiceId: invoice.id, payerWallet: payer },
    [payer, q, invoice.id, accepted],
  );
  useEffect(() => {
    if (!buildKey || !buildBody) return;
    const controller = new AbortController();
    const promise = callApi<SwapBuildResult>("/api/swap/build", { json: buildBody, signal: controller.signal });
    inflightBuild.current = { key: buildKey, promise };
    promise
      .then((res) => {
        if (res.ok) setPrebuilt({ key: buildKey, builtAt: Date.now(), data: res.data });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (inflightBuild.current?.promise === promise) inflightBuild.current = null;
    };
  }, [buildKey, buildBody]);

  // A payment made anywhere else (phone, QR code, another browser) turns this page Paid.
  useInvoiceWatch(invoice.id, pending, (paid) => {
    setInvoice(paid);
    setPay({ phase: "idle" });
  });

  // ── Payment ──
  async function verify(signature: string) {
    setPay({ phase: "verifying", signature });
    for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt++) {
      const res = await callApi<ConfirmPaymentResult>("/api/invoice/confirm", {
        json: { invoiceId: invoice.id, signature },
      });
      if (!res.ok) {
        setPay({ phase: "error", message: res.error.message, signature });
        return;
      }
      if (res.data.state === "PAID") {
        setInvoice(res.data.invoice);
        setPay({ phase: "idle" });
        return;
      }
      if (attempt < VERIFY_ATTEMPTS) await sleep(VERIFY_RETRY_MS);
    }
    setPay({
      phase: "error",
      message: "The payment was sent but Solana hasn't confirmed it yet. Check again in a few seconds.",
      signature,
    });
  }

  async function payNow() {
    if (!payer || !q || !shownQuote || !buildBody) return;
    // Never submit a quote older than the refresh interval (the timer is throttled in
    // background tabs): fetch a fresh one and let the payer review it first.
    if (Date.now() - shownQuote.fetchedAt > QUOTE_REFRESH_MS) {
      setQuoteNonce((n) => n + 1);
      return;
    }
    const ready =
      prebuilt && prebuilt.key === buildKey && Date.now() - prebuilt.builtAt < PREBUILT_MAX_AGE_MS ? prebuilt.data : null;
    let built: SwapBuildResult;
    if (ready) {
      built = ready;
    } else {
      setPay({ phase: "building" });
      const inflight = inflightBuild.current?.key === buildKey ? inflightBuild.current.promise : null;
      const build =
        (inflight ? await inflight.catch(() => null) : null) ??
        (await callApi<SwapBuildResult>("/api/swap/build", { json: buildBody }));
      if (!build.ok) {
        setPay({ phase: "error", message: failureMessage(build), signature: null });
        if (build.error.code === "CONFLICT") setHoldingsNonce((n) => n + 1);
        else setQuoteNonce((n) => n + 1);
        return;
      }
      built = build.data;
    }
    // One transaction is signed at most once: the next payment attempt builds afresh.
    setPrebuilt(null);

    let signature: string;
    try {
      setPay({ phase: "signing" });
      const tx = VersionedTransaction.deserialize(base64ToBytes(built.swapTransactionBase64));
      signature = await sendTransaction(tx, connection, { maxRetries: 3 });
    } catch (error) {
      if (/reject|cancel|denied|declined/i.test(error instanceof Error ? error.message : String(error))) {
        console.warn("[checkout] payment declined in the wallet");
      } else {
        console.error("[checkout] send failed", error);
      }
      setPay({ phase: "error", message: walletErrorMessage(error), signature: null });
      setBuildNonce((n) => n + 1);
      return;
    }

    setPay({ phase: "confirming", signature });
    try {
      const res = await connection.confirmTransaction(
        { signature, blockhash: built.recentBlockhash, lastValidBlockHeight: built.lastValidBlockHeight },
        "confirmed",
      );
      if (res.value.err) {
        setPay({
          phase: "error",
          message: "The transaction failed on-chain. Only the network fee was spent. Refresh the quote and try again.",
          signature,
        });
        return;
      }
    } catch (error) {
      // Expired blockhash or RPC trouble: the server-side check is still authoritative.
      console.warn("[checkout] client confirmation inconclusive", error);
    }
    await verify(signature);
  }

  // ── Render ──
  if (!pending) {
    return (
      <Sheet
        invoice={<InvoiceSummary invoice={invoice} network={network} />}
        payer={<PaymentReceiptView invoice={invoice} network={network} />}
      />
    );
  }

  return (
    <Sheet
      invoice={<InvoiceSummary invoice={invoice} network={network} />}
      payer={
        <>
          {!payer ? (
            <section className="flex flex-col items-start gap-6">
              <div>
                <p className="sign text-heading-sm leading-tight">
                  {signingIn ? "Approve the sign-in in your wallet" : "Connect a wallet to pay"}
                </p>
                <p className="mt-2 max-w-[48ch] text-ui leading-relaxed text-ink-2">
                  Pay with SOL, USDC or any liquid token you hold. It is swapped so the merchant receives exactly{" "}
                  {amountLabel} USDC.
                </p>
              </div>
              <WalletButton />
            </section>
          ) : (
            <section>
              <StepHead
                n={1}
                title="Pay with"
                action={
                  <InkLink onClick={() => setHoldingsNonce((n) => n + 1)} disabled={busy || !holdingsReady}>
                    Reload balances
                  </InkLink>
                }
              />

              <div className="mt-4">
                {!holdingsReady ? (
                  <div className="space-y-2" aria-label="Loading balances">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex h-[60px] items-center gap-4 rounded-lg border border-rule px-4">
                        <div className="hall-pulse size-8 rounded-full bg-paper-sunk" />
                        <div className="hall-pulse h-3 w-40 rounded bg-paper-sunk" />
                      </div>
                    ))}
                  </div>
                ) : !holdingsReady.ok ? (
                  <Alert>{holdingsReady.error.message}</Alert>
                ) : (
                  <>
                    {holdingsReady.data.warnings.map((w) => (
                      <p key={w} className="mb-3 text-label text-ink-3">
                        {w}
                      </p>
                    ))}
                    <Recommendation
                      recommendation={recommendation}
                      followed={selectedToken !== null && selectedToken.mint === recommendation?.mint}
                      hasTokens={tokens.length > 0}
                      onUse={selectToken}
                      disabled={busy}
                    />
                    <TokenPicker
                      tokens={tokens}
                      selectedMint={selectedToken?.mint ?? null}
                      recommended={
                        recommendation
                          ? { mint: recommendation.mint, badge: recommendation.badge, status: recommendation.status }
                          : null
                      }
                      onSelect={selectToken}
                      disabled={busy}
                    />
                  </>
                )}
              </div>

              {selectedToken ? (
                <QuotePanel
                  token={selectedToken}
                  entry={shownQuote}
                  refreshing={refreshing}
                  slippageBps={slippageBps}
                  onSlippage={setSlippageBps}
                  onRefresh={() => setQuoteNonce((n) => n + 1)}
                  insufficient={insufficient}
                  accepted={accepted}
                  onAccept={(v) =>
                    setAcceptance(
                      v && q
                        ? { mint: q.inputMint, slippageBps, maxInputAmountRaw: q.maxInputAmountRaw }
                        : null,
                    )
                  }
                  busy={busy}
                />
              ) : null}

              {selectedToken ? (
                <div className="mt-10">
                  <Button onClick={() => void payNow()} disabled={!canPay} size="lg" arrow={!busy} className="w-full">
                    {busy ? PAY_LABELS[pay.phase as keyof typeof PAY_LABELS] : `Pay ${amountLabel} USDC`}
                  </Button>
                </div>
              ) : null}
            </section>
          )}

          {/* Outside the wallet branch: "Already paid?" works without a wallet, so its
              progress and errors must show without one too. */}
          <div aria-live="polite" className="mt-5 empty:hidden">
            {pay.phase === "confirming" || pay.phase === "verifying" ? (
              <p className="text-small text-ink-2">
                {pay.phase === "confirming" ? "Sent." : "Verifying the payment on Solana…"}{" "}
                <InkLink href={solscanTxUrl(pay.signature, network)} external tone="ink" icon={<ArrowUpRight size={13} />}>
                  Track it on Solscan
                </InkLink>
              </p>
            ) : null}
            {pay.phase === "error" ? (
              <Alert>
                <p>{pay.message}</p>
                {pay.signature ? (
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                    <InkLink onClick={() => void verify(pay.signature as string)} tone="ink" className="font-medium">
                      Check again
                    </InkLink>
                    <InkLink
                      href={solscanTxUrl(pay.signature, network)}
                      external
                      tone="ink"
                      icon={<ArrowUpRight size={13} />}
                    >
                      View on Solscan
                    </InkLink>
                  </div>
                ) : null}
              </Alert>
            ) : null}
          </div>

          {solanaPayUrl ? (
            <PayFromPhone url={solanaPayUrl} amountLabel={amountLabel} defaultOpen={!payer} />
          ) : null}

          <VerifyBySignature disabled={busy} onVerify={(sig) => void verify(sig)} />
        </>
      }
    />
  );
}

/** Invoice on the left; the payer's part beside it. */
function Sheet({ invoice, payer }: { invoice: ReactNode; payer: ReactNode }) {
  return (
    <div className="grid gap-y-6 lg:grid-cols-12 lg:gap-x-8">
      <div className="lg:col-span-5">
        <div className="lg:sticky lg:top-24">{invoice}</div>
      </div>
      <div className="rounded-xl border border-rule p-6 md:p-8 lg:col-span-7 lg:self-start">{payer}</div>
    </div>
  );
}

function StepHead({ n, title, action }: { n: number; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="flex items-center gap-3 text-title font-bold">
        <span className="figures flex size-7 items-center justify-center rounded-full bg-accent text-small text-on-accent">
          {n}
        </span>
        {title}
      </h2>
      {action ? <div className="text-label">{action}</div> : null}
    </div>
  );
}

/** Smart Pay: the best token to pay with and why, or why there is none. */
function Recommendation({
  recommendation,
  followed,
  hasTokens,
  onUse,
  disabled,
}: {
  recommendation: PayTokenRecommendation | null;
  followed: boolean;
  hasTokens: boolean;
  onUse: (mint: string) => void;
  disabled: boolean;
}) {
  if (!hasTokens) return null;
  if (!recommendation) {
    return (
      <p className="mb-5 rounded-lg border border-rule bg-paper-deep px-4 py-3 text-small leading-relaxed text-ink-2">
        None of your tokens passes the safety checks and covers this invoice, so nothing is preselected. You can still
        pick one below; its live quote is checked before you pay.
      </p>
    );
  }
  const safe = recommendation.status === "SAFE";
  return (
    <div
      className={`mb-5 rounded-lg border px-4 py-3 text-small leading-relaxed ${
        safe ? "border-plate-safe/60 bg-plate-safe/10" : "border-plate-caution/70 bg-plate-caution/10"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ink">
          {safe ? <Check size={15} className="shrink-0 text-safe" /> : <Warning size={15} className="shrink-0 text-caution" />}
          <span className="font-semibold">
            {followed ? "Paying with" : safe ? "Best token to pay:" : "Closest option:"} {recommendation.symbol}
          </span>
          <span
            className={`inline-flex h-5 items-center rounded-[4px] px-1.5 text-caption font-semibold whitespace-nowrap ${
              safe ? "bg-plate-safe text-on-plate-safe" : "bg-plate-caution text-on-plate-caution"
            }`}
          >
            {recommendation.badge}
          </span>
        </p>
        {!followed ? (
          <Button kind="quiet" size="sm" onClick={() => onUse(recommendation.mint)} disabled={disabled}>
            {safe ? "Use best token" : `Use ${recommendation.symbol}`}
          </Button>
        ) : null}
      </div>
      <p className="mt-1.5 text-ink-2">{recommendation.reason}</p>
      <p className="mt-1 text-label text-ink-3">
        Ranked on pool depth and 24h price from CoinGecko; the live Jupiter quote below shows the real price impact.
      </p>
    </div>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-risk/35 bg-plate-risk/5 px-4 py-3 text-small text-risk">
      <Warning size={16} className="mt-[2px] shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function QuotePanel({
  token,
  entry,
  refreshing,
  slippageBps,
  onSlippage,
  onRefresh,
  insufficient,
  accepted,
  onAccept,
  busy,
}: {
  token: CheckoutToken;
  entry: QuoteEntry | null;
  refreshing: boolean;
  slippageBps: number;
  onSlippage: (bps: number) => void;
  onRefresh: () => void;
  insufficient: boolean;
  accepted: boolean;
  onAccept: (accepted: boolean) => void;
  busy: boolean;
}) {
  const result = entry?.result ?? null;
  const q = result?.ok ? result.data : null;

  return (
    <div className="mt-8 border-t border-rule pt-8">
      <StepHead
        n={2}
        title={q?.kind === "direct" ? "Direct USDC transfer" : "Swap quote · Jupiter exact-out"}
        action={
          <div className="flex items-center gap-5">
            {q?.kind !== "direct" ? (
              <label className="flex items-center gap-2 text-ink-2">
                Max slippage
                <select
                  value={slippageBps}
                  onChange={(e) => onSlippage(Number(e.target.value))}
                  disabled={busy}
                  className="figures h-8 cursor-pointer rounded-md border-[1.5px] border-rule-strong bg-paper px-2 text-ink transition-colors duration-300 hover:border-ink focus:border-ink focus:outline-none"
                >
                  {SLIPPAGE_OPTIONS_BPS.map((bps) => (
                    <option key={bps} value={bps}>
                      {bps / 100}%
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <InkLink onClick={onRefresh} disabled={busy || refreshing}>
              {refreshing ? "Updating…" : "Refresh"}
            </InkLink>
          </div>
        }
      />

      <div className="mt-4 rounded-lg border border-rule p-5">
        {!result ? (
          <div className="hall-pulse h-14 w-full rounded bg-paper-deep" aria-label="Loading quote" />
        ) : !result.ok ? (
          <Alert>{failureMessage(result)}</Alert>
        ) : q ? (
          <div className={`transition-opacity duration-300 ${refreshing ? "opacity-55" : ""}`}>
            <p className="figures sign text-heading leading-none">
              {q.kind === "direct" ? "" : "≈ "}
              {amount(q.inputAmountRaw, token.decimals)}{" "}
              <span className="text-body font-normal tracking-normal text-ink-2">{token.symbol}</span>
            </p>
            {q.kind === "swap" ? (
              <dl className="figures mt-5 text-small">
                <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
                  <dt className="text-ink-2">Maximum spend</dt>
                  <dd className="text-right">
                    {amount(q.maxInputAmountRaw, token.decimals)} {token.symbol}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
                  <dt className="text-ink-2">Price impact</dt>
                  <dd className="text-right">{formatPct(q.priceImpactPct, 2).replace("+", "")}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-rule pt-3">
                  <dt className="text-ink-2">Spendability</dt>
                  <dd className="flex justify-end">
                    <SafetyBadge status={q.safetyStatus} />
                  </dd>
                </div>
              </dl>
            ) : null}
            {q.kind === "swap" && q.liquidity ? <LiquidityCheckView check={q.liquidity} className="mt-1" /> : null}

            {token.isTokenizedStock ? <TokenizedStockNote symbols={[token.symbol]} context="pay" className="mt-4" /> : null}

            {q.safetyReasons.length > 0 ? (
              <ul className="mt-4 list-disc space-y-1 pl-5 text-label text-ink-2 marker:text-ink-3">
                {q.safetyReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}

            {q.safetyStatus === "HIGH_SLIPPAGE" ? (
              <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-plate-caution/70 bg-plate-caution/10 px-4 py-3 text-small leading-relaxed text-ink">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => onAccept(e.target.checked)}
                  disabled={busy}
                  className="mt-[3px] size-4 shrink-0 cursor-pointer accent-ink"
                />
                <span>
                  I understand this token may cost noticeably more than its market price, up to{" "}
                  {amount(q.maxInputAmountRaw, token.decimals)} {token.symbol}.
                </span>
              </label>
            ) : null}

            {insufficient ? (
              <p className="mt-4 text-small text-risk">
                Not enough {token.symbol}: you hold {formatTokenAmount(token.balanceUi)}
                {token.isNativeSol ? " (after keeping 0.01 SOL for fees)" : ""}.
              </p>
            ) : null}
            <p className="mt-5 text-label text-ink-3">
              The merchant receives exactly{" "}
              <span className="figures text-ink-2">
                {q.kind === "direct" ? amount(q.inputAmountRaw, 6) : amount(q.quote.outAmount, 6)} USDC
              </span>
              .{q.kind === "swap" ? " Any unused input stays in your wallet." : ""}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const SUMMARY: Variants = { rest: { color: INK.ink2 }, hover: { color: INK.ink } };
const CHEVRON: Variants = { rest: { x: 0 }, hover: { x: 2 } };

function VerifyBySignature({ disabled, onVerify }: { disabled: boolean; onVerify: (signature: string) => void }) {
  const [value, setValue] = useState("");
  const valid = isTransactionSignature(value.trim());
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (valid) onVerify(value.trim());
  };
  return (
    <details className="group mt-8 rounded-lg border border-rule px-5 py-4 text-small">
      <motion.summary
        variants={SUMMARY}
        initial="rest"
        animate="rest"
        whileHover="hover"
        whileFocus="hover"
        className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden"
      >
        <motion.span variants={CHEVRON} className="inline-flex transition-transform duration-300 group-open:rotate-90">
          <ArrowRight size={13} />
        </motion.span>
        Already paid? Verify a transaction
      </motion.summary>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <label htmlFor="verify-signature" className="sr-only">
          Transaction signature
        </label>
        <input
          id="verify-signature"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Transaction signature"
          autoComplete="off"
          spellCheck={false}
          className="field min-h-11 font-mono text-label sm:flex-1 placeholder:font-sans placeholder:text-small"
        />
        <Button type="submit" kind="quiet" size="sm" disabled={disabled || !valid}>
          Verify
        </Button>
      </form>
    </details>
  );
}
