import { Badge, type BadgeTone } from "@/components/ui/badge";
import type {
  BuildTaskStatus,
  CompletedTaskValidity,
  TaskDocumentationBasis,
  TroubleshootingCertainty,
} from "@/types/blueprint";

export const TASK_STATUS_LABELS: Record<BuildTaskStatus, string> = {
  "not-started": "Not started",
  ready: "Ready",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  "needs-revision": "Needs revision",
};

export const TASK_STATUS_TONES: Record<BuildTaskStatus, BadgeTone> = {
  "not-started": "neutral",
  ready: "info",
  "in-progress": "accent",
  blocked: "warn",
  completed: "ok",
  "needs-revision": "danger",
};

export function TaskStatusBadge({ status }: { status: BuildTaskStatus }) {
  return (
    <Badge tone={TASK_STATUS_TONES[status]} dot>
      {TASK_STATUS_LABELS[status]}
    </Badge>
  );
}

export const COMPLETED_VALIDITY_LABELS: Record<CompletedTaskValidity, string> = {
  "still-valid": "Still valid",
  "requires-verification": "Requires verification",
  "must-be-repeated": "Must be repeated",
  "no-longer-relevant": "No longer relevant",
};

const VALIDITY_TONES: Record<CompletedTaskValidity, BadgeTone> = {
  "still-valid": "ok",
  "requires-verification": "warn",
  "must-be-repeated": "danger",
  "no-longer-relevant": "neutral",
};

export function CompletedValidityBadge({ validity }: { validity: CompletedTaskValidity }) {
  return <Badge tone={VALIDITY_TONES[validity]}>{COMPLETED_VALIDITY_LABELS[validity]}</Badge>;
}

export const CERTAINTY_LABELS: Record<TroubleshootingCertainty, string> = {
  confirmed: "Confirmed problem",
  plausible: "Plausible cause",
  unverified: "Unverified hypothesis",
};

const CERTAINTY_TONES: Record<TroubleshootingCertainty, BadgeTone> = {
  confirmed: "danger",
  plausible: "warn",
  unverified: "outline",
};

export function CertaintyBadge({ certainty }: { certainty: TroubleshootingCertainty }) {
  return <Badge tone={CERTAINTY_TONES[certainty]}>{CERTAINTY_LABELS[certainty]}</Badge>;
}

export const DOCUMENTATION_BASIS_LABELS: Record<TaskDocumentationBasis, string> = {
  "verified-catalog": "Verified catalog data",
  "partially-verified-catalog": "Partly verified catalog data",
  "unverified-catalog": "Unverified catalog data",
  "unlinked": "No linked documentation",
  "catalog-mixed": "Mixed documentation quality",
  "project-plan": "Project-plan guidance",
};

const DOC_BASIS_TONES: Record<TaskDocumentationBasis, BadgeTone> = {
  "verified-catalog": "ok",
  "partially-verified-catalog": "info",
  "unverified-catalog": "warn",
  "unlinked": "warn",
  "catalog-mixed": "info",
  "project-plan": "neutral",
};

export function DocumentationBasisBadge({ basis }: { basis: TaskDocumentationBasis }) {
  return <Badge tone={DOC_BASIS_TONES[basis]}>{DOCUMENTATION_BASIS_LABELS[basis]}</Badge>;
}
