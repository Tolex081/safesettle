import type { Metadata } from "next";
import { Suspense } from "react";
import { ConvertPanel } from "@/components/convert/ConvertPanel";
import { SolanaAddressSchema } from "@/types/common";

type ConvertPageProps = PageProps<"/convert">;

export const metadata: Metadata = { title: "Convert to Safe USDC" };

function first(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v) return null;
  const parsed = SolanaAddressSchema.safeParse(v);
  return parsed.success ? parsed.data : null;
}

/** The audit's exit: sell a risky or underperforming token for USDC into your own wallet. */
export default function ConvertPage({ searchParams }: ConvertPageProps) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1100px] flex-1 px-5 pt-10 pb-20 sm:px-10 md:pt-14">
        <h1 className="sign text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[1]">
          Convert to <span className="text-accent">Safe USDC</span>
        </h1>
        <p className="mt-4 max-w-[40rem] text-lede leading-[1.55] text-ink-2">
          Sell a token you hold for USDC that lands in your own wallet. You see the price impact, the minimum you receive
          and the token&apos;s liquidity risk before you sign.
        </p>
        <div className="mt-10">
          <Suspense fallback={<div aria-label="Loading" className="hall-pulse h-72 rounded-xl bg-paper-deep" />}>
            <ConvertFromParams searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function ConvertFromParams({ searchParams }: Pick<ConvertPageProps, "searchParams">) {
  const params = await searchParams;
  return <ConvertPanel initialMint={first(params.mint)} auditedWallet={first(params.wallet)} />;
}
