"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { useWalletSignIn } from "@/components/providers/WalletContextProvider";
import { Button } from "@/components/ui/Button";
import { INK } from "@/lib/theme";

const ITEM: Variants = {
  rest: { backgroundColor: INK.paper, color: INK.ink },
  hover: { backgroundColor: INK.paperDeep, color: INK.ink },
};

function shortKey(base58: string): string {
  return `${base58.slice(0, 4)}..${base58.slice(-4)}`;
}

/**
 * The nav's wallet control, rebuilt on the site's Motion button so it hovers like every
 * other button. Same behaviour as the adapter's multi button: select, connect, then a
 * menu to copy the address, change wallet or disconnect. The wallet list itself is the
 * adapter's modal.
 */
export function WalletControl() {
  const { wallet, publicKey, connected, connecting, connect, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const signIn = useWalletSignIn();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (!connected || !publicKey) {
    const label = connecting ? "Connecting…" : wallet ? "Connect" : "Select Wallet";
    return (
      <Button
        size="sm"
        disabled={connecting}
        onClick={() => {
          if (wallet) connect().catch(() => setVisible(true));
          else setVisible(true);
        }}
      >
        {label}
      </Button>
    );
  }

  if (signIn.status === "signing") {
    return (
      <div className="flex items-center gap-2">
        <Button size="sm" disabled>
          Sign in with your wallet…
        </Button>
        <Button kind="quiet" size="sm" onClick={() => disconnect().catch(() => undefined)}>
          Cancel
        </Button>
      </div>
    );
  }

  const base58 = publicKey.toBase58();
  const items = [
    {
      label: copied ? "Copied" : "Copy address",
      run: async () => {
        try {
          await navigator.clipboard.writeText(base58);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          setCopied(false);
        }
      },
      close: false,
    },
    { label: "Change wallet", run: () => setVisible(true), close: true },
    { label: "Disconnect", run: () => disconnect().catch(() => undefined), close: true },
  ];

  return (
    <div ref={root} className="relative">
      <Button
        kind="quiet"
        size="sm"
        onClick={() => setMenuOpen((v) => !v)}
        menu={{ open: menuOpen, controls: menuId }}
        className="font-mono text-label"
      >
        {wallet?.adapter.icon ? (
          // eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URLs supplied by the wallet.
          <img src={wallet.adapter.icon} alt="" width={16} height={16} className="size-4" />
        ) : null}
        <span aria-hidden>{shortKey(base58)}</span>
        <span className="sr-only">Wallet menu for {base58}</span>
      </Button>
      <AnimatePresence>
        {menuOpen ? (
          <motion.ul
            id={menuId}
            role="menu"
            aria-label="Wallet"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }}
            className="absolute top-full right-0 z-50 mt-2 w-48 overflow-hidden rounded-lg border border-rule bg-paper py-1 shadow-[var(--float-shadow)]"
          >
            {items.map((item) => (
              <li key={item.label} role="none">
                <motion.button
                  type="button"
                  role="menuitem"
                  variants={ITEM}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  whileFocus="hover"
                  onClick={() => {
                    void item.run();
                    if (item.close) setMenuOpen(false);
                  }}
                  className="block h-11 w-full cursor-pointer px-4 text-left text-small font-medium"
                >
                  {item.label}
                </motion.button>
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
