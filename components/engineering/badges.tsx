import { Badge, type BadgeTone } from "@/components/ui/badge";
import type {
  BudgetStatus,
  ComplexityLevel,
  EvidenceConfidence,
  EngineeringDiscipline,
  OverallStatus,
  ResourceStatus,
  RiskSeverity,
  SkillStatus,
  StageStatus,
  TechnicalStatus,
  TimeStatus,
  UnresolvedSeverity,
  VerificationStatus,
} from "@/types/engineering";
import type { ProjectStatus } from "@/types/project";
import { COMPLEXITY_INFO, DISCIPLINE_INFO, PROJECT_STATUS_INFO } from "@/lib/engineering/disciplines";
import {
  BUDGET_STATUS_LABELS,
  EVIDENCE_CONFIDENCE_DESCRIPTIONS,
  EVIDENCE_CONFIDENCE_LABELS,
  OVERALL_STATUS_LABELS,
  RESOURCE_STATUS_LABELS,
  SEVERITY_LABELS,
  SKILL_STATUS_LABELS,
  STAGE_STATUS_LABELS,
  TECHNICAL_STATUS_LABELS,
  TIME_STATUS_LABELS,
} from "@/lib/engineering/labels";

export function DisciplineBadge({ discipline }: { discipline: EngineeringDiscipline }) {
  return <Badge tone="outline">{DISCIPLINE_INFO[discipline].label}</Badge>;
}

export function ComplexityBadge({ complexity }: { complexity: ComplexityLevel }) {
  const tone: BadgeTone =
    complexity === "low"
      ? "ok"
      : complexity === "moderate"
        ? "info"
        : complexity === "high"
          ? "warn"
          : "danger";
  return <Badge tone={tone}>Difficulty: {COMPLEXITY_INFO[complexity].label}</Badge>;
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const tone: BadgeTone =
    status === "interpreted"
      ? "warn"
      : status === "blueprint-ready"
        ? "info"
        : status === "in-progress"
          ? "accent"
          : "ok";
  return (
    <Badge tone={tone} dot>
      {PROJECT_STATUS_INFO[status].label}
    </Badge>
  );
}

export function OverallStatusBadge({ status }: { status: OverallStatus }) {
  const tone: BadgeTone =
    status === "feasible"
      ? "ok"
      : status === "feasible-with-caveats"
        ? "warn"
        : status === "not-feasible"
          ? "danger"
          : "neutral";
  return (
    <Badge tone={tone} dot>
      {OVERALL_STATUS_LABELS[status]}
    </Badge>
  );
}

export function BudgetStatusBadge({ status }: { status: BudgetStatus }) {
  const tone: BadgeTone = status === "within-budget" ? "ok" : status === "over-budget" ? "danger" : "neutral";
  return <Badge tone={tone}>{BUDGET_STATUS_LABELS[status]}</Badge>;
}

export function ResourceStatusBadge({ status }: { status: ResourceStatus }) {
  const tone: BadgeTone =
    status === "all-available" ? "ok" : status === "missing-resources" ? "warn" : "neutral";
  return <Badge tone={tone}>{RESOURCE_STATUS_LABELS[status]}</Badge>;
}

export function TimeStatusBadge({ status }: { status: TimeStatus }) {
  const tone: BadgeTone = status === "sufficient" ? "ok" : status === "insufficient" ? "danger" : "neutral";
  return <Badge tone={tone}>{TIME_STATUS_LABELS[status]}</Badge>;
}

export function TechnicalStatusBadge({ status }: { status: TechnicalStatus }) {
  const tone: BadgeTone =
    status === "verified" ? "ok" : status === "partially-verified" ? "info" : "warn";
  return <Badge tone={tone}>{TECHNICAL_STATUS_LABELS[status]}</Badge>;
}

export function StageStatusBadge({ status }: { status: StageStatus }) {
  const tone: BadgeTone =
    status === "completed" ? "ok" : status === "in-progress" ? "accent" : "neutral";
  return (
    <Badge tone={tone} dot>
      {STAGE_STATUS_LABELS[status]}
    </Badge>
  );
}

const EVIDENCE_TONES: Record<EvidenceConfidence, BadgeTone> = {
  verified: "ok",
  estimated: "warn",
  assumed: "info",
  unknown: "neutral",
};

export const EVIDENCE_LEGEND: ReadonlyArray<{
  label: EvidenceConfidence;
  text: string;
  description: string;
}> = (["verified", "estimated", "assumed", "unknown"] as const).map((label) => ({
  label,
  text: EVIDENCE_CONFIDENCE_LABELS[label],
  description: EVIDENCE_CONFIDENCE_DESCRIPTIONS[label],
}));

/** Shared four-level confidence badge: Verified, Estimated, Assumed, or Unknown. */
export function EvidenceLabelBadge({
  label,
  className,
  detail,
}: {
  label: EvidenceConfidence;
  className?: string;
  detail?: string;
}) {
  return (
    <Badge
      tone={EVIDENCE_TONES[label]}
      className={className}
      title={detail ? `${EVIDENCE_CONFIDENCE_LABELS[label]}: ${detail}` : undefined}
    >
      {EVIDENCE_CONFIDENCE_LABELS[label]}
    </Badge>
  );
}

/** Compact key explaining the four shared evidence labels. */
export function EvidenceLegend({ className }: { className?: string }) {
  return (
    <dl className={className ?? "flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-ink-faint"}>
      {EVIDENCE_LEGEND.map((item) => (
        <div key={item.label} className="flex items-start gap-1.5">
          <dt className="shrink-0">
            <EvidenceLabelBadge label={item.label} />
          </dt>
          <dd className="leading-relaxed">{item.description}</dd>
        </div>
      ))}
    </dl>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const tone: BadgeTone = status === "verified" ? "ok" : status === "ai-estimated" ? "warn" : "neutral";
  const label =
    status === "ai-estimated" ? "AI estimate" : status === "verified" ? "Verified" : "Unverified";
  return <Badge tone={tone}>{label}</Badge>;
}

export function AiProvenanceBadge() {
  return (
    <Badge tone="accent" dot>
      AI preliminary
    </Badge>
  );
}

export function EngineProvenanceBadge() {
  return (
    <Badge tone="info" dot>
      Deterministic check
    </Badge>
  );
}

export function RiskSeverityBadge({ severity }: { severity: RiskSeverity }) {
  const tone: BadgeTone = severity === "high" ? "danger" : severity === "medium" ? "warn" : "neutral";
  return <Badge tone={tone}>{SEVERITY_LABELS[severity]} risk</Badge>;
}

export function SkillStatusBadge({ status }: { status: SkillStatus }) {
  const tone: BadgeTone =
    status === "skills-available" ? "ok" : status === "skills-to-learn" ? "info" : "neutral";
  return <Badge tone={tone}>{SKILL_STATUS_LABELS[status]}</Badge>;
}

export function UnresolvedSeverityBadge({ severity }: { severity: UnresolvedSeverity }) {
  const tone: BadgeTone =
    severity === "critical" ? "danger" : severity === "warning" ? "warn" : "info";
  return <Badge tone={tone}>{SEVERITY_LABELS[severity]}</Badge>;
}
