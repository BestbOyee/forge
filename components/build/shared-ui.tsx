"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Bot, LoaderCircle, Send } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type {
  BuildAssistantContext,
  BuildAssistantKind,
  BuildAssistantResponse,
} from "@/types/ai";
import type {
  IssueSeverity,
  IssueStatus,
  PhysicalTestStatus,
  ResourceStatus,
  TestResultStatus,
} from "@/types/build";
import { buildBuildAssistantContext } from "@/lib/build/ai-payload";
import { postJson } from "@/lib/utils/client-api";
import { cn } from "@/lib/utils/format";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const RESOURCE_STATUS_LABELS: Record<ResourceStatus, string> = {
  available: "Available",
  "partially-available": "Partially available",
  missing: "Missing",
  installed: "Installed",
  consumed: "Consumed",
  "alternative-required": "Alternative required",
};
const RESOURCE_STATUS_TONES: Record<ResourceStatus, BadgeTone> = {
  available: "ok",
  "partially-available": "warn",
  missing: "danger",
  installed: "accent",
  consumed: "neutral",
  "alternative-required": "warn",
};
export function ResourceStatusBadge({ status }: { status: ResourceStatus }) {
  return <Badge tone={RESOURCE_STATUS_TONES[status]}>{RESOURCE_STATUS_LABELS[status]}</Badge>;
}

const TEST_STATUS_LABELS: Record<PhysicalTestStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  completed: "Completed",
  failed: "Failed",
  "needs-investigation": "Needs investigation",
};
const TEST_STATUS_TONES: Record<PhysicalTestStatus, BadgeTone> = {
  draft: "neutral",
  scheduled: "info",
  completed: "ok",
  failed: "danger",
  "needs-investigation": "warn",
};
export function TestStatusBadge({ status }: { status: PhysicalTestStatus }) {
  return <Badge tone={TEST_STATUS_TONES[status]}>{TEST_STATUS_LABELS[status]}</Badge>;
}

export function TestResultBadge({ status }: { status: TestResultStatus }) {
  const tone: BadgeTone = status === "passed" ? "ok" : status === "failed" ? "danger" : "warn";
  const label = status === "passed" ? "Passed" : status === "failed" ? "Failed" : "Needs investigation";
  return <Badge tone={tone}>{label}</Badge>;
}

const ISSUE_STATUS_TONES: Record<IssueStatus, BadgeTone> = {
  open: "danger",
  investigating: "warn",
  resolved: "ok",
  deferred: "neutral",
};
export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return <Badge tone={ISSUE_STATUS_TONES[status]}>{status}</Badge>;
}

const ISSUE_SEVERITY_TONES: Record<IssueSeverity, BadgeTone> = {
  low: "neutral",
  medium: "info",
  high: "warn",
  critical: "danger",
};
export function IssueSeverityBadge({ severity }: { severity: IssueSeverity }) {
  return <Badge tone={ISSUE_SEVERITY_TONES[severity]}>{severity} severity</Badge>;
}

export function SectionIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
      {children ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-muted">{children}</p> : null}
    </div>
  );
}

export function InlineError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Alert tone="danger" role="alert">
      {message}
    </Alert>
  );
}

export function InlineNotice({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Alert tone="ok" role="status">
      {message}
    </Alert>
  );
}

export function MiniLineChart({
  points,
  unit,
  label,
}: {
  points: { timestamp: string; value: number }[];
  unit: string;
  label: string;
}) {
  if (points.length === 0) return null;
  const width = 520;
  const height = 140;
  const padding = 20;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(Math.abs(max), 1);
  const x = (index: number) =>
    points.length === 1 ? width / 2 : padding + (index / (points.length - 1)) * (width - padding * 2);
  const y = (value: number) => height - padding - ((value - min) / span) * (height - padding * 2);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(point.value)}`).join(" ");
  return (
    <figure className="mt-3">
      <figcaption className="sr-only">{label}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="h-36 w-full">
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="currentColor" className="text-line" />
        <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="currentColor" className="text-line" />
        {points.length > 1 ? <path d={path} fill="none" stroke="currentColor" strokeWidth="2" className="text-accent" /> : null}
        {points.map((point, index) => (
          <circle key={`${point.timestamp}-${index}`} cx={x(index)} cy={y(point.value)} r="4" className="fill-accent">
            <title>{`${point.value} ${unit}`}</title>
          </circle>
        ))}
        <text x={padding} y={14} className="fill-current text-[11px] text-ink-faint">
          {max} {unit}
        </text>
        <text x={padding} y={height - 4} className="fill-current text-[11px] text-ink-faint">
          {min} {unit}
        </text>
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-ink-faint">
        <span>{formatDateTime(points[0]?.timestamp)}</span>
        <span>{formatDateTime(points[points.length - 1]?.timestamp)}</span>
      </div>
    </figure>
  );
}

export function AiAnalysisView({ analysis }: { analysis: BuildAssistantResponse }) {
  return (
    <div className="space-y-3 rounded-md border border-accent/25 bg-surface-subtle p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">AI guidance</p>
        <Badge tone="accent">AI explanation · not certification</Badge>
      </div>
      <p className="text-sm leading-relaxed text-ink">{analysis.summary}</p>
      {analysis.knownFacts.length > 0 ? (
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">What is known</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink-muted">
            {analysis.knownFacts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {analysis.missingInformation.length > 0 ? (
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">Information still missing</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink-muted">
            {analysis.missingInformation.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {analysis.possibleCauses.length > 0 ? (
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">Possible explanations</p>
          <ul className="mt-2 space-y-2">
            {analysis.possibleCauses.map((cause) => (
              <li key={cause.title} className="rounded-md border border-line bg-surface px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">{cause.title}</span>
                  <Badge tone="warn">{cause.certainty === "possible" ? "Possible cause" : "Unverified hypothesis"}</Badge>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{cause.explanation}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">Suggested diagnostic steps</p>
        <ol className="mt-2 space-y-2">
          {analysis.diagnosticSteps.map((step, index) => (
            <li key={`${step.title}-${index}`} className="rounded-md border border-line bg-surface px-3 py-2.5">
              <p className="text-sm font-medium text-ink">
                {index + 1}. {step.title}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{step.whyItMatters}</p>
              <p className="mt-1 text-xs text-ink-muted">
                <span className="font-medium text-ink">What it tests:</span> {step.whatItTests}
              </p>
              {step.safetyNote ? (
                <p className="mt-1 rounded-sm border border-warn/30 bg-warn-soft/40 px-2 py-1 text-xs text-warn">
                  Safety: {step.safetyNote}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">Recommended next steps</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink-muted">
          {analysis.recommendations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      {analysis.evidence.length > 0 ? (
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">
            Evidence from your project records (deterministic)
          </p>
          <dl className="mt-1.5 space-y-1 text-xs">
            {analysis.evidence.map((item, index) => (
              <div key={`${item.label}-${index}`} className="grid gap-1 sm:grid-cols-[180px_1fr]">
                <dt className="font-medium text-ink-muted">{item.label}</dt>
                <dd className="text-ink-faint">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {analysis.safetyNotes.length > 0 ? (
        <div className="rounded-md border border-warn/30 bg-warn-soft/40 px-3 py-2">
          <p className="text-xs font-semibold text-warn">Safety notes</p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-warn">
            {analysis.safetyNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-[11px] leading-relaxed text-ink-faint">
        Generated {formatDateTime(analysis.generatedAt)}. AI explains and suggests only; measurements, comparisons, and test status come from your records. Not certified or independently validated.
      </p>
    </div>
  );
}

export interface BuildAiPanelProps {
  project: EngineeringProject;
  kind: BuildAssistantKind;
  taskId?: string | null;
  issueId?: string | null;
  comparisonId?: string | null;
  testId?: string | null;
  analysis?: BuildAssistantResponse | null;
  onAnalysis?: (analysis: BuildAssistantResponse) => void;
  buttonLabel?: string;
  defaultQuestion?: string;
}

export function BuildAiPanel({
  project,
  kind,
  taskId,
  issueId,
  comparisonId,
  testId,
  analysis,
  onAnalysis,
  buttonLabel = "Ask build assistant",
  defaultQuestion = "",
}: BuildAiPanelProps) {
  const [question, setQuestion] = useState(defaultQuestion);
  const [localAnalysis, setLocalAnalysis] = useState<BuildAssistantResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = analysis ?? localAnalysis;

  async function handleAsk() {
    setLoading(true);
    setError(null);
    try {
      const context: BuildAssistantContext = buildBuildAssistantContext(project, {
        kind,
        question: question.trim() || null,
        taskId: taskId ?? null,
        issueId: issueId ?? null,
        comparisonId: comparisonId ?? null,
        testId: testId ?? null,
      });
      const data = await postJson<{ analysis: BuildAssistantResponse }>("/api/ai/build-assistant", { context });
      setLocalAnalysis(data.analysis);
      onAnalysis?.(data.analysis);
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "FORGE could not reach the build assistant. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={`build-ai-question-${kind}-${taskId ?? issueId ?? comparisonId ?? testId ?? "general"}`} className="text-sm font-medium text-ink">
          Question for the build assistant (optional)
        </label>
        <Textarea
          id={`build-ai-question-${kind}-${taskId ?? issueId ?? comparisonId ?? testId ?? "general"}`}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="For example: why is my measured motor speed lower than predicted?"
          className="min-h-16"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void handleAsk()} loading={loading} size="sm" variant="outline">
          {loading ? null : <Bot className="h-3.5 w-3.5" aria-hidden />}
          {buttonLabel}
        </Button>
        <span className="text-xs text-ink-faint">
          Uses your architecture, components, tasks, measurements, simulations, and open issues.
        </span>
      </div>
      {error ? <InlineError message={error} /> : null}
      {shown ? (
        <AiAnalysisView analysis={shown} />
      ) : (
        <div className={cn("rounded-md border border-dashed border-line px-3 py-3 text-xs text-ink-muted")}>
          <div className="flex items-start gap-2">
            {loading ? <LoaderCircle className="mt-0.5 h-4 w-4 animate-spin text-accent" aria-hidden /> : <Send className="mt-0.5 h-4 w-4 text-ink-faint" aria-hidden />}
            <p>
              The assistant explains using the actual project records. It never invents measurements or component specifications, and possible causes are shown only as possible or unverified.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
