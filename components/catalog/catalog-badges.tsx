import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { CatalogVerificationStatus } from "@/types/catalog";
import type { CompatibilityDimension, CompatibilityStatus } from "@/types/compatibility";
import { CATALOG_VERIFICATION_LABELS } from "@/lib/catalog/format";

const VERIFICATION_TONE: Record<CatalogVerificationStatus, BadgeTone> = {
  verified: "ok",
  "partially-verified": "info",
  estimated: "warn",
  unverified: "neutral",
};

export function CatalogVerificationBadge({
  status,
  className,
}: {
  status: CatalogVerificationStatus;
  className?: string;
}) {
  return (
    <Badge tone={VERIFICATION_TONE[status]} className={className}>
      {CATALOG_VERIFICATION_LABELS[status]}
    </Badge>
  );
}

export const COMPATIBILITY_STATUS_LABELS: Record<CompatibilityStatus, string> = {
  compatible: "Compatible",
  "compatible-with-conditions": "Compatible with conditions",
  incompatible: "Incompatible",
  unknown: "Unknown",
};

const STATUS_TONE: Record<CompatibilityStatus, BadgeTone> = {
  compatible: "ok",
  "compatible-with-conditions": "warn",
  incompatible: "danger",
  unknown: "neutral",
};

/** Status is always shown as text as well as tone, never color alone. */
export function CompatibilityStatusBadge({
  status,
  className,
}: {
  status: CompatibilityStatus;
  className?: string;
}) {
  return (
    <Badge tone={STATUS_TONE[status]} dot className={className}>
      {COMPATIBILITY_STATUS_LABELS[status]}
    </Badge>
  );
}

export const COMPATIBILITY_DIMENSION_LABELS: Record<CompatibilityDimension, string> = {
  electrical: "Electrical",
  power: "Power",
  mechanical: "Mechanical",
  communication: "Communication",
  resources: "Resources",
};

export function CompatibilityStatusIcon({
  status,
  className,
}: {
  status: CompatibilityStatus;
  className?: string;
}) {
  const glyph =
    status === "compatible"
      ? "✓"
      : status === "compatible-with-conditions"
        ? "!"
        : status === "incompatible"
          ? "×"
          : "?";
  const tone =
    status === "compatible"
      ? "border-ok/40 bg-ok-soft text-ok"
      : status === "compatible-with-conditions"
        ? "border-warn/40 bg-warn-soft text-warn"
        : status === "incompatible"
          ? "border-danger/40 bg-danger-soft text-danger"
          : "border-line-strong bg-surface-subtle text-ink-faint";
  return (
    <span
      aria-hidden
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border font-mono text-xs font-semibold ${tone} ${className ?? ""}`}
    >
      {glyph}
    </span>
  );
}
