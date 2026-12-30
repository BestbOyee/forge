import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/format";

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
        "flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-line bg-surface-subtle/30 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-[5px] border border-line bg-surface-raised text-ink-muted">
        <Icon className="h-[18px] w-[18px]" aria-hidden />
      </div>
      <div className="max-w-md space-y-1">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <p className="text-[13px] leading-relaxed text-ink-muted">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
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
