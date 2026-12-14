"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand/Logo";
import { InkLink } from "@/components/ui/InkLink";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "@/components/wallet/WalletButton";
import { NETWORK_LABELS } from "@/lib/solana/constants";
import { getSolanaNetwork } from "@/lib/solana/connection";

const MotionLink = motion.create(Link);

function NetworkBadge({ className = "" }: { className?: string }) {
  const network = getSolanaNetwork();
  const isMainnet = network === "mainnet-beta";
  return (
    <span
      className={`h-8 items-center gap-2 rounded-full border border-rule px-3 text-label text-ink-2 ${className}`}
      title={`Solana ${network}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${isMainnet ? "bg-safe" : "bg-plate-caution"}`} />
      {NETWORK_LABELS[network]}
    </span>
  );
}

const NAV_LINKS = [
  { href: "/", label: "Audit" },
  { href: "/convert", label: "Convert" },
  { href: "/invoice/new", label: "Create invoice" },
  { href: "/pos", label: "POS" },
  { href: "/activity", label: "History" },
] as const;

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex items-center gap-5 whitespace-nowrap text-ui font-medium md:gap-7">
      {NAV_LINKS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <li key={href}>
            <InkLink
              href={href}
              look="nav"
              tone={active ? "ink" : "muted"}
              active={active}
              aria-current={active ? "page" : undefined}
            >
              {label}
            </InkLink>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 bg-paper/85 backdrop-blur-md print:hidden">
      <nav
        aria-label="Main"
        className="mx-auto grid max-w-[1312px] grid-cols-[1fr_auto] items-center gap-x-6 px-5 sm:px-10 md:flex md:h-16 md:justify-between"
      >
        <div className="flex h-14 items-center gap-10 md:h-auto">
          <MotionLink href="/" aria-label="SafeSettle home" whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} className="rounded-md">
            <Logo />
          </MotionLink>
          <div className="hidden md:block">
            {/* usePathname suspends on routes with unknown dynamic params (e.g. /pay/[id]). */}
            <Suspense fallback={<NavLinks pathname={null} />}>
              <ActiveNavLinks />
            </Suspense>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <NetworkBadge className="hidden md:inline-flex" />
          <ThemeToggle />
          <WalletButton />
        </div>
        {/* Phones: the links get the whole row (the network badge shows from md up). */}
        <div className="col-span-2 -mx-5 flex h-11 items-center overflow-x-auto border-t border-rule px-5 md:hidden">
          <Suspense fallback={<NavLinks pathname={null} />}>
            <ActiveNavLinks />
          </Suspense>
        </div>
      </nav>
      <div aria-hidden className="brand-rule" />
    </header>
  );
}
