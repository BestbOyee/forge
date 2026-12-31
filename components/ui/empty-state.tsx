import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-lg border border-dashed border-line bg-surface-subtle/40 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" aria-hidden />
      <div className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface-raised text-ink-muted shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]">
        <Icon className="h-[18px] w-[18px]" aria-hidden />
      </div>
      <div className="relative max-w-md space-y-1">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <p className="text-[13px] leading-relaxed text-ink-muted">{description}</p>
      </div>
      {action ? <div className="relative pt-1">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn("inline-flex items-center gap-1", className)}>
      <span className="sr-only">{label}</span>
    </span>
  );
}
