import type { ReactNode } from "react";
import { CircleCheck, CircleExclamationPoint, Info, ShieldExclamationPoint } from "lucide-react";
import { cn } from "@/lib/utils/format";

export type AlertTone = "info" | "warn" | "danger" | "ok" | "accent";

const TONE_STYLES: Record<
  AlertTone,
  { box: string; icon: string; Icon: typeof Info }
> = {
  info: { box: "border-line bg-surface-subtle/80", icon: "text-info", Icon: Info },
  warn: { box: "border-warn/25 bg-warn-soft/70", icon: "text-warn", Icon: CircleExclamationPoint },
  danger: { box: "border-danger/30 bg-danger-soft/70", icon: "text-danger", Icon: ShieldExclamationPoint },
  ok: { box: "border-ok/25 bg-ok-soft/70", icon: "text-ok", Icon: CircleCheck },
  accent: { box: "border-accent/25 bg-accent/[0.07]", icon: "text-accent", Icon: Info },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

export function Alert({ tone = "info", title, children, className, role }: AlertProps) {
  const { box, icon, Icon } = TONE_STYLES[tone];
  return (
    <div
      role={role ?? (tone === "danger" ? "alert" : undefined)}
      className={cn("flex gap-2.5 rounded-md border px-3 py-2.5 text-[13px]", box, className)}
    >
      <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? (
          <div className={cn("text-[13px] leading-relaxed text-ink-muted", title ? "mt-0.5" : undefined)}>
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}
