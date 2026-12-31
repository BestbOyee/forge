"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * Restrained landing hero backdrop: engineering grid, soft top spotlight,
 * and a faint slow-moving accent glow. Purely decorative and hidden from AT.
 */
export function HeroBackdrop() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="bg-grid-fade absolute inset-0 opacity-80" />
      <div
        className="absolute -top-40 left-1/4 h-[420px] w-[620px] rounded-full opacity-50 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, rgb(232 121 50 / 0.16), rgb(232 121 50 / 0.04) 60%, transparent)",
        }}
      />
      <motion.div
        className="absolute -top-24 right-[8%] h-[300px] w-[300px] rounded-full opacity-35 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, rgb(125 159 189 / 0.18), transparent 70%)",
        }}
        animate={reduce ? undefined : { opacity: [0.25, 0.4, 0.25], x: [0, -14, 0] }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface to-transparent" />
    </div>
  );
}

/**
 * A thin animated accent line used sparingly to mark the active workflow stage.
 */
export function AccentBeam({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span aria-hidden className={className}>
      <motion.span
        className="block h-full w-full rounded-full bg-gradient-to-r from-accent via-accent-strong to-accent"
        initial={{ opacity: 0.7 }}
        animate={reduce ? undefined : { opacity: [0.55, 1, 0.55] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      />
    </span>
  );
}
