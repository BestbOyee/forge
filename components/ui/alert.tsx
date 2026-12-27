import type { ReactNode } from "react";
import { CircleCheck, CircleExclamationPoint, Info, ShieldExclamationPoint } from "lucide-react";
import { cn } from "@/lib/utils/format";

export type AlertTone = "info" | "warn" | "danger" | "ok" | "accent";

const TONE_STYLES: Record<
  AlertTone,
  { box: string; icon: string; Icon: typeof Info }
> = {
  info: { box: "border-info/30 bg-info-soft", icon: "text-info", Icon: Info },
  warn: { box: "border-warn/30 bg-warn-soft", icon: "text-warn", Icon: CircleExclamationPoint },
  danger: { box: "border-danger/35 bg-danger-soft", icon: "text-danger", Icon: ShieldExclamationPoint },
  ok: { box: "border-ok/30 bg-ok-soft", icon: "text-ok", Icon: CircleCheck },
  accent: { box: "border-accent/30 bg-accent/10", icon: "text-accent", Icon: Info },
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
      className={cn("flex gap-3 rounded-md border px-3.5 py-3 text-sm", box, className)}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold text-ink">{title}</p> : null}
        {children ? (
          <div className={cn("text-sm leading-relaxed text-ink-muted", title ? "mt-1" : undefined)}>
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}
