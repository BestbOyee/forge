import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-surface-subtle px-1.5 font-mono text-[10px] font-medium text-ink-faint shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]",
        className,
      )}
      {...props}
    />
  );
}
