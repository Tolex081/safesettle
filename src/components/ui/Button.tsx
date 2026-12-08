"use client";

import { motion, type Variants } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { INK } from "@/lib/theme";
import { ArrowRight } from "./Icon";

type Kind = "primary" | "quiet";

/** Disabled reads as a sunk blank, never a faded action. */
const OFF = { backgroundColor: INK.paperSunk, color: INK.ink3, borderColor: INK.paperSunk };

const ROOT: Record<Kind, Variants> = {
  primary: {
    rest: { backgroundColor: INK.accent, color: INK.onAccent },
    hover: { backgroundColor: INK.accentPress, color: INK.onAccent },
    off: OFF,
  },
  quiet: {
    rest: { backgroundColor: INK.paper, color: INK.ink, borderColor: INK.ruleStrong },
    hover: { backgroundColor: INK.paperDeep, color: INK.ink, borderColor: INK.ink },
    off: OFF,
  },
};

const ARROW: Variants = { rest: { x: 0 }, hover: { x: 3 } };

const MotionLink = motion.create(Link);

/** A link that leads the task forward, drawn as the button it behaves like. */
export function ButtonLink({
  href,
  children,
  kind = "primary",
  className = "",
}: {
  href: string;
  children: ReactNode;
  kind?: Kind;
  className?: string;
}) {
  return (
    <MotionLink
      href={href}
      variants={ROOT[kind]}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileFocus="hover"
      whileTap={{ scale: 0.98 }}
      className={`inline-flex h-12 shrink-0 items-center justify-center gap-2.5 rounded-md px-6 text-ui font-semibold whitespace-nowrap ${
        kind === "quiet" ? "border-[1.5px]" : ""
      } ${className}`}
    >
      {children}
      <motion.span aria-hidden variants={ARROW} className="inline-flex">
        <ArrowRight size={15} />
      </motion.span>
    </MotionLink>
  );
}

/**
 * The site's one button shape: signage black for the action that moves the task forward,
 * an outlined white plate for secondary actions.
 */
export function Button({
  children,
  kind = "primary",
  size = "md",
  arrow = false,
  disabled = false,
  type = "button",
  onClick,
  className = "",
  menu,
}: {
  /** Marks a button that opens a menu: aria-haspopup plus its open state and target. */
  menu?: { open: boolean; controls: string };
  children: ReactNode;
  kind?: Kind;
  size?: "sm" | "md" | "lg";
  arrow?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
  className?: string;
}) {
  const height =
    size === "lg" ? "h-13 px-7 text-input" : size === "sm" ? "h-10 px-4 text-small" : "h-12 px-6 text-ui";
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-haspopup={menu ? "menu" : undefined}
      aria-expanded={menu ? menu.open : undefined}
      aria-controls={menu?.open ? menu.controls : undefined}
      variants={ROOT[kind]}
      initial={disabled ? "off" : "rest"}
      animate={disabled ? "off" : "rest"}
      whileHover={disabled ? undefined : "hover"}
      whileFocus={disabled ? undefined : "hover"}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-md font-semibold whitespace-nowrap disabled:cursor-not-allowed ${
        kind === "quiet" ? "border-[1.5px]" : ""
      } ${height} ${className}`}
    >
      {children}
      {arrow ? (
        <motion.span aria-hidden variants={ARROW} className="inline-flex">
          <ArrowRight size={15} />
        </motion.span>
      ) : null}
    </motion.button>
  );
}
