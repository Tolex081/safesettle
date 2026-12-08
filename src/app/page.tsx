import { WalletAuditPanel } from "@/components/audit/WalletAuditPanel";
import { ButtonLink } from "@/components/ui/Button";

function Intro() {
  return (
    <>
      <h1 className="sign text-[clamp(2.5rem,5vw,3.5rem)] leading-[1]">
        Explain my <span className="text-accent">loss</span>
      </h1>
      <p className="mt-4 max-w-[34rem] text-lede leading-[1.55] text-ink-2">
        See what any Solana wallet is really worth, why its tokens lost value, and which ones can actually be spent
        without heavy slippage.
      </p>
    </>
  );
}

export default function DashboardPage() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <WalletAuditPanel intro={<Intro />} />

      <section aria-labelledby="invoice-heading" className="band-brand mt-auto">
        <div className="mx-auto grid w-full max-w-[1312px] gap-y-5 px-5 py-10 sm:px-10 md:grid-cols-12 md:items-center md:gap-x-10 md:py-12">
          <h2 id="invoice-heading" className="sign text-heading leading-tight md:col-span-4">
            Get paid in USDC
          </h2>
          <p className="max-w-[56ch] text-body leading-[1.6] text-ink-2 md:col-span-5">
            Create a payment link. Your client pays with any liquid token they hold, and the exact amount arrives in
            your wallet as USDC.
          </p>
          <div className="md:col-span-3 md:flex md:justify-end">
            <ButtonLink href="/invoice/new">Create invoice</ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}
