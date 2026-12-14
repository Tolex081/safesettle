"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useEffect, useState, type ReactNode } from "react";
import { channelOf } from "@/components/audit/channels";
import { SafetyBadge } from "@/components/audit/SafetyBadge";
import { TokenizedStockBadge, TokenizedStockNote } from "@/components/audit/TokenizedStock";
import { TokenLogo } from "@/components/audit/TokenLogo";
import { useSignedInWallet } from "@/components/providers/WalletContextProvider";
import { Button } from "@/components/ui/Button";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { ArrowUpRight, Check, Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { WalletButton } from "@/components/wallet/WalletButton";
import { callApi } from "@/lib/api/client";
import { formatPct, formatTokenAmount, formatUsd } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { baseUnitsToUiNumber } from "@/lib/solana/amounts";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanTxUrl } from "@/lib/solana/explorer";
import type { ApiFailure, ApiResponse } from "@/types/api";
import type { CheckoutHoldingsResult, CheckoutToken } from "@/types/checkout";
import {
  CONVERT_DEFAULT_SLIPPAGE_BPS,
  CONVERT_SLIPPAGE_OPTIONS_BPS,
  MAX_CONVERT_PRICE_IMPACT_PCT,
  type ConvertBuildResult,
  type ConvertQuoteResult,
} from "@/types/convert";

const SHARES = [25, 50, 100] as const;
type Share = (typeof SHARES)[number];
const QUOTE_REFRESH_MS = 30_000;
const USDC_DECIMALS = 6;

type HoldingsEntry = { key: string; result: ApiResponse<CheckoutHoldingsResult> };
type QuoteEntry = { key: string; fetchedAt: number; result: ApiResponse<ConvertQuoteResult> };
/** What the owner accepted for a non-Safe token: this sale, at this slippage, for at least this much USDC. */
type Acceptance = { mint: string; amountRaw: string; slippageBps: number; minUsdcRaw: string };

type Phase =
  | { phase: "idle" }
  | { phase: "building" | "signing" }
  | { phase: "confirming"; signature: string }
  | { phase: "done"; signature: string; symbol: string; minUsdc: string }
  | { phase: "error"; message: string; signature: string | null };

const LABELS = {
  building: "Preparing transaction…",
  signing: "Approve the swap in your wallet…",
  confirming: "Confirming on Solana…",
} as const;

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function failureMessage(failure: ApiFailure): string {
  const reasons = failure.error.issues?.filter((i) => i.path === "safety").map((i) => i.message) ?? [];
  return reasons.length > 0 ? `${failure.error.message} ${reasons.join(" ")}` : failure.error.message;
}

function walletErrorMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (/reject|cancel|denied|declined/i.test(text)) return "You cancelled the swap in your wallet. Nothing was sent.";
  return "Your wallet could not send the transaction. Nothing was sent. Try again.";
}

/** Called from the convert click handler: quotes older than the refresh interval are re-fetched first. */
function isStale(fetchedAt: number): boolean {
  return Date.now() - fetchedAt > QUOTE_REFRESH_MS;
}

const usdc = (raw: string) => formatTokenAmount(baseUnitsToUiNumber(raw, USDC_DECIMALS));

/**
 * Convert to Safe USDC: the owner picks a token they hold (prefilled from the audit), a
 * share of it and a slippage limit; a live Jupiter ExactIn quote shows what they would
 * receive, the price impact and the token's safety; they sign, and USDC lands in their
 * own wallet. Risky tokens can be sold, after an explicit confirmation.
 */
export function ConvertPanel({ initialMint, auditedWallet }: { initialMint: string | null; auditedWallet: string | null }) {
  const network = getSolanaNetwork();
  const { connection } = useConnection();
  const { sendTransaction } = useWallet();
  // Balances load only once the wallet has signed in, not on a bare connection.
  const { address: owner, waiting: signingIn } = useSignedInWallet();

  const [holdingsNonce, setHoldingsNonce] = useState(0);
  const [holdings, setHoldings] = useState<HoldingsEntry | null>(null);
  const [selectedMint, setSelectedMint] = useState<string | null>(initialMint);
  const [share, setShare] = useState<Share>(100);
  const [slippageBps, setSlippageBps] = useState<number>(CONVERT_DEFAULT_SLIPPAGE_BPS);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [quote, setQuote] = useState<QuoteEntry | null>(null);
  const [acceptance, setAcceptance] = useState<Acceptance | null>(null);
  const [run, setRun] = useState<Phase>({ phase: "idle" });
  const busy = run.phase === "building" || run.phase === "signing" || run.phase === "confirming";

  // ── Holdings of the connected wallet ──
  const holdingsKey = owner ? `${owner}:${holdingsNonce}` : null;
  useEffect(() => {
    if (!holdingsKey || !owner) return;
    const controller = new AbortController();
    // The audited token is loaded first, so spam-heavy wallets never push it past the cap.
    const mint = initialMint ? `&mint=${encodeURIComponent(initialMint)}` : "";
    callApi<CheckoutHoldingsResult>(`/api/checkout/holdings?wallet=${encodeURIComponent(owner)}${mint}`, { signal: controller.signal })
      .then((result) => setHoldings({ key: holdingsKey, result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [holdingsKey, owner, initialMint]);

  const holdingsReady = holdings && holdings.key === holdingsKey ? holdings.result : null;
  const tokens = holdingsReady?.ok ? holdingsReady.data.tokens.filter((t) => !t.isUsdc) : [];
  const token: CheckoutToken | null = tokens.find((t) => t.mint === selectedMint) ?? null;
  const amountRaw = token ? ((BigInt(token.balanceRaw) * BigInt(share)) / 100n).toString() : null;

  // ── Quote (refreshes every 30s while idle) ──
  const quoteKey =
    owner && token && amountRaw && amountRaw !== "0" && run.phase !== "done"
      ? `${owner}:${token.mint}:${amountRaw}:${slippageBps}:${quoteNonce}`
      : null;
  const tokenMint = token?.mint ?? null;
  useEffect(() => {
    if (!quoteKey || !owner || !tokenMint || !amountRaw) return;
    const controller = new AbortController();
    callApi<ConvertQuoteResult>("/api/convert/quote", {
      json: { owner, inputMint: tokenMint, amountRaw, slippageBps },
      signal: controller.signal,
    })
      .then((result) => setQuote({ key: quoteKey, fetchedAt: Date.now(), result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [quoteKey, owner, tokenMint, amountRaw, slippageBps]);

  useEffect(() => {
    if (!quoteKey || busy) return;
    const id = setInterval(() => setQuoteNonce((n) => n + 1), QUOTE_REFRESH_MS);
    return () => clearInterval(id);
  }, [quoteKey, busy]);

  const shownKeyPrefix = owner && token && amountRaw ? `${owner}:${token.mint}:${amountRaw}:${slippageBps}:` : null;
  const shown = quote && shownKeyPrefix && quote.key.startsWith(shownKeyPrefix) ? quote : null;
  const refreshing = quoteKey !== null && shown?.key !== quoteKey;
  const q = shown?.result.ok ? shown.result.data : null;
  const needsConfirm = q !== null && q.safetyStatus !== "SAFE";
  const accepted =
    q !== null &&
    acceptance !== null &&
    acceptance.mint === q.inputMint &&
    acceptance.amountRaw === q.inputAmountRaw &&
    acceptance.slippageBps === slippageBps &&
    BigInt(q.minUsdcRaw) >= BigInt(acceptance.minUsdcRaw);
  const canConvert = Boolean(q && !refreshing && !busy && (!needsConfirm || accepted));

  const pick = (mint: string) => {
    setSelectedMint(mint);
    setAcceptance(null);
    if (run.phase === "error" || run.phase === "done") setRun({ phase: "idle" });
  };

  async function convert() {
    if (!owner || !q || !shown || !token) return;
    if (isStale(shown.fetchedAt)) {
      setQuoteNonce((n) => n + 1);
      return;
    }
    setRun({ phase: "building" });
    const build = await callApi<ConvertBuildResult>("/api/convert/build", {
      json: { owner, quote: q.quote, acceptRisk: accepted },
    });
    if (!build.ok) {
      setRun({ phase: "error", message: failureMessage(build), signature: null });
      setQuoteNonce((n) => n + 1);
      return;
    }

    let signature: string;
    try {
      setRun({ phase: "signing" });
      const tx = VersionedTransaction.deserialize(base64ToBytes(build.data.swapTransactionBase64));
      signature = await sendTransaction(tx, connection, { maxRetries: 3 });
    } catch (error) {
      console.error("[convert] send failed", error);
      setRun({ phase: "error", message: walletErrorMessage(error), signature: null });
      return;
    }

    setRun({ phase: "confirming", signature });
    try {
      const res = await connection.confirmTransaction(
        { signature, blockhash: build.data.recentBlockhash, lastValidBlockHeight: build.data.lastValidBlockHeight },
        "confirmed",
      );
      if (res.value.err) {
        setRun({ phase: "error", message: "The swap failed on-chain. Only the network fee was spent. Refresh the quote and try again.", signature });
        return;
      }
    } catch (error) {
      console.warn("[convert] confirmation inconclusive", error);
      setRun({
        phase: "error",
        message: "The swap was sent but could not be confirmed yet. Check it on Solscan before trying again.",
        signature,
      });
      return;
    }
    setRun({ phase: "done", signature, symbol: token.symbol, minUsdc: usdc(q.minUsdcRaw) });
    setAcceptance(null);
    setHoldingsNonce((n) => n + 1);
  }

  if (!owner) {
    return (
      <section className="flex flex-col items-start gap-5 rounded-xl border border-rule p-6 md:p-8">
        <p className="sign text-heading-sm leading-tight">
          {signingIn ? "Approve the sign-in in your wallet" : "Connect the wallet that holds the token"}
        </p>
        <p className="max-w-[56ch] text-ui leading-relaxed text-ink-2">
          {auditedWallet ? (
            <>
              You came from the audit of <span className="font-mono">{shortenAddress(auditedWallet, 6)}</span>. Only that
              wallet&apos;s owner can sell its tokens.{" "}
            </>
          ) : null}
          SafeSettle builds the swap; your wallet signs it. The USDC goes to your own wallet.
        </p>
        <WalletButton />
      </section>
    );
  }

  const ownerMismatch = auditedWallet !== null && auditedWallet !== owner;
  const missing = holdingsReady?.ok && initialMint !== null && selectedMint === initialMint && token === null;
  const marketValueUsd = token && token.priceUsd !== null && amountRaw ? baseUnitsToUiNumber(amountRaw, token.decimals) * token.priceUsd : null;
  const expectedUsd = q ? baseUnitsToUiNumber(q.expectedUsdcRaw, USDC_DECIMALS) : null;
  const costPct = marketValueUsd && expectedUsd !== null && marketValueUsd > 0 ? (1 - expectedUsd / marketValueUsd) * 100 : null;

  return (
    <div className="grid gap-y-6 lg:grid-cols-12 lg:gap-x-8">
      <section className="rounded-xl border border-rule p-6 md:p-8 lg:col-span-5 lg:self-start">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-title font-bold">Token to sell</h2>
          <InkLink onClick={() => setHoldingsNonce((n) => n + 1)} disabled={busy || !holdingsReady}>
            Reload
          </InkLink>
        </div>
        {ownerMismatch ? (
          <Note tone="caution">
            The audit was for <span className="font-mono">{shortenAddress(auditedWallet ?? "", 4)}</span>, but the connected
            wallet is <span className="font-mono">{shortenAddress(owner, 4)}</span>. Converting sells from the connected
            wallet.
          </Note>
        ) : null}
        {missing ? (
          <Note tone="caution">
            The connected wallet holds no spendable <span className="font-mono">{shortenAddress(initialMint ?? "", 4)}</span>.
            Pick another token or connect the wallet that holds it.
          </Note>
        ) : null}

        <div className="mt-4">
          {!holdingsReady ? (
            <div className="space-y-2" aria-label="Loading balances">
              {[0, 1, 2].map((i) => (
                <div key={i} className="hall-pulse h-[56px] rounded-lg bg-paper-deep" />
              ))}
            </div>
          ) : !holdingsReady.ok ? (
            <Note tone="risk">{holdingsReady.error.message}</Note>
          ) : tokens.length === 0 ? (
            <p className="text-ui text-ink-2">This wallet holds no tokens other than USDC.</p>
          ) : (
            <fieldset disabled={busy} className="space-y-2">
              <legend className="sr-only">Token to sell</legend>
              {tokens.map((t) => (
                <TokenRow key={t.mint} t={t} selected={t.mint === selectedMint} onSelect={pick} />
              ))}
              <p className="pt-2 text-label text-ink-3">
                USD values and safety: <CoingeckoCredit />
              </p>
            </fieldset>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-rule p-6 md:p-8 lg:col-span-7 lg:self-start" aria-live="polite">
        {run.phase === "done" ? (
          <div>
            <p className="inline-flex h-9 items-center gap-2 rounded-md bg-plate-safe px-3 text-ui font-semibold text-on-plate-safe">
              <Check size={16} />
              Converted to USDC
            </p>
            <p className="mt-3 max-w-[52ch] text-ui leading-relaxed text-ink-2">
              Your {run.symbol} was sold and confirmed on Solana. At least {run.minUsdc} USDC landed in your wallet&apos;s
              USDC account; Solscan shows the exact amount.
            </p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-ui">
              <InkLink href={solscanTxUrl(run.signature, network)} external tone="accent" icon={<ArrowUpRight size={14} />}>
                View the swap on Solscan
              </InkLink>
              <InkLink href="/" tone="muted">
                Run the audit again
              </InkLink>
              <InkLink onClick={() => setRun({ phase: "idle" })}>Convert another token</InkLink>
            </div>
          </div>
        ) : !token ? (
          <p className="text-ui text-ink-2">Pick a token to see a live quote.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-title font-bold">
                Sell {token.symbol} for USDC <span className="text-small font-normal text-ink-3">· Jupiter exact-in</span>
              </h2>
              <InkLink onClick={() => setQuoteNonce((n) => n + 1)} disabled={busy || refreshing}>
                {refreshing ? "Updating…" : "Refresh"}
              </InkLink>
            </div>

            <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
              <div role="group" aria-label="Share of balance to sell">
                <p className="mb-2 text-label text-ink-2">Amount</p>
                <div className="flex gap-2">
                  {SHARES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setShare(s);
                        setAcceptance(null);
                      }}
                      disabled={busy}
                      aria-pressed={share === s}
                      className={`figures h-9 cursor-pointer rounded-md border px-3 text-small font-semibold transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed ${
                        share === s ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2 hover:border-ink hover:text-ink"
                      }`}
                    >
                      {s === 100 ? "All" : `${s}%`}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex flex-col text-label text-ink-2">
                <span className="mb-2">Max slippage</span>
                <select
                  value={slippageBps}
                  onChange={(e) => {
                    setSlippageBps(Number(e.target.value));
                    setAcceptance(null);
                  }}
                  disabled={busy}
                  className="figures h-9 cursor-pointer rounded-md border-[1.5px] border-rule-strong bg-paper px-2 text-small text-ink transition-colors duration-300 hover:border-ink focus:border-ink focus:outline-none"
                >
                  {CONVERT_SLIPPAGE_OPTIONS_BPS.map((bps) => (
                    <option key={bps} value={bps}>
                      {bps / 100}%
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-6 rounded-lg border border-rule p-5">
              {!shown ? (
                <div className="hall-pulse h-24 w-full rounded bg-paper-deep" aria-label="Loading quote" />
              ) : !shown.result.ok ? (
                <Note tone="risk">{failureMessage(shown.result)}</Note>
              ) : q ? (
                <div className={`transition-opacity duration-300 ${refreshing ? "opacity-55" : ""}`}>
                  <p className="text-small text-ink-2">
                    You sell{" "}
                    <span className="figures font-semibold text-ink">
                      {formatTokenAmount(baseUnitsToUiNumber(q.inputAmountRaw, token.decimals))} {token.symbol}
                    </span>
                    {marketValueUsd !== null ? <span className="figures"> (CoinGecko value {formatUsd(marketValueUsd)})</span> : null}
                  </p>
                  <p className="figures sign mt-2 text-heading leading-none">
                    ≈ {usdc(q.expectedUsdcRaw)} <span className="text-body font-normal tracking-normal text-ink-2">USDC</span>
                  </p>
                  <dl className="figures mt-5 text-small">
                    <QuoteRow label="Minimum received">{usdc(q.minUsdcRaw)} USDC</QuoteRow>
                    <QuoteRow label="Price impact">{formatPct(q.priceImpactPct, 2).replace("+", "")}</QuoteRow>
                    {costPct !== null ? (
                      <QuoteRow label="vs CoinGecko value">
                        {costPct >= 0
                          ? `${costPct.toFixed(2)}% less`
                          : `${Math.abs(costPct).toFixed(2)}% more`}
                      </QuoteRow>
                    ) : null}
                    <div className="flex items-center justify-between gap-4 border-t border-rule pt-3">
                      <dt className="text-ink-2">Liquidity risk</dt>
                      <dd className="flex justify-end">
                        <SafetyBadge status={q.safetyStatus} />
                      </dd>
                    </div>
                  </dl>

                  {q.safetyReasons.length > 0 ? (
                    <ul className="mt-4 list-disc space-y-1 pl-5 text-label text-ink-2 marker:text-ink-3">
                      {q.safetyReasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  ) : null}

                  {token.isTokenizedStock ? <TokenizedStockNote symbols={[token.symbol]} context="convert" className="mt-4" /> : null}

                  {needsConfirm ? (
                    <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-plate-caution/70 bg-plate-caution/10 px-4 py-3 text-small leading-relaxed text-ink">
                      <input
                        type="checkbox"
                        checked={accepted}
                        onChange={(e) =>
                          setAcceptance(
                            e.target.checked
                              ? { mint: q.inputMint, amountRaw: q.inputAmountRaw, slippageBps, minUsdcRaw: q.minUsdcRaw }
                              : null,
                          )
                        }
                        disabled={busy}
                        className="mt-[3px] size-4 shrink-0 cursor-pointer accent-ink"
                      />
                      <span>
                        {token.symbol} is rated {channelOf(q.safetyStatus).label}. I understand I may receive as little as{" "}
                        {usdc(q.minUsdcRaw)} USDC for it.
                      </span>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="mt-8">
              <Button onClick={() => void convert()} disabled={!canConvert} size="lg" arrow={!busy} className="w-full">
                {busy ? LABELS[run.phase as keyof typeof LABELS] : q ? `Convert to ≈ ${usdc(q.expectedUsdcRaw)} USDC` : "Convert to USDC"}
              </Button>
            </div>

            {run.phase === "confirming" ? (
              <p className="mt-4 text-small text-ink-2">
                Sent.{" "}
                <InkLink href={solscanTxUrl(run.signature, network)} external tone="ink" icon={<ArrowUpRight size={13} />}>
                  Track it on Solscan
                </InkLink>
              </p>
            ) : null}
            {run.phase === "error" ? (
              <div className="mt-4">
                <Note tone="risk">
                  {run.message}
                  {run.signature ? (
                    <>
                      {" "}
                      <InkLink href={solscanTxUrl(run.signature, network)} external tone="ink" icon={<ArrowUpRight size={13} />}>
                        View on Solscan
                      </InkLink>
                    </>
                  ) : null}
                </Note>
              </div>
            ) : null}

            <p className="mt-6 text-label leading-relaxed text-ink-3">
              The swap runs through Jupiter and the USDC goes to your own wallet&apos;s USDC account (opened if needed).
              SafeSettle never holds your tokens. Quotes moving the price more than {MAX_CONVERT_PRICE_IMPACT_PCT}% are
              refused. Not financial advice.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function TokenRow({ t, selected, onSelect }: { t: CheckoutToken; selected: boolean; onSelect: (mint: string) => void }) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-300 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
        selected ? "border-ink bg-paper-deep" : "border-rule hover:border-rule-strong hover:bg-paper-deep/60"
      }`}
    >
      <input type="radio" name="convert-token" value={t.mint} checked={selected} onChange={() => onSelect(t.mint)} className="sr-only" />
      <TokenLogo src={t.logoUrl} symbol={t.symbol} size={28} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span className="truncate">{t.symbol}</span>
          {t.isTokenizedStock ? <TokenizedStockBadge /> : null}
        </span>
        <span className="figures block truncate text-caption text-ink-3">
          {formatTokenAmount(t.balanceUi)} · {t.valueUsd !== null ? formatUsd(t.valueUsd) : "no price"}
        </span>
      </span>
      {t.safetyStatus ? (
        <SafetyBadge status={t.safetyStatus} />
      ) : (
        <span className="text-caption text-ink-3">Checked at quote</span>
      )}
    </label>
  );
}

function QuoteRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5 first:border-t-0">
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function Note({ tone, children }: { tone: "caution" | "risk"; children: ReactNode }) {
  return (
    <div
      role={tone === "risk" ? "alert" : undefined}
      className={`mt-4 flex items-start gap-3 rounded-lg border px-4 py-3 text-small leading-relaxed ${
        tone === "risk" ? "border-risk/35 bg-plate-risk/5 text-risk" : "border-plate-caution/70 bg-plate-caution/10 text-ink"
      }`}
    >
      <Warning size={15} className="mt-[3px] shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
