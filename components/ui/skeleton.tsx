import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Shimmering loading placeholder that respects reduced motion. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative overflow-hidden rounded-md border border-line/70 bg-surface-raised/60",
        "before:absolute before:inset-0 before:-translate-x-full before:animate-shimmer before:bg-gradient-to-r before:from-transparent before:via-white/[0.045] before:to-transparent",
        className,
      )}
      {...props}
    />
  );
}
