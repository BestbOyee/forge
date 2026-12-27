import type { ReactNode } from "react";
import { Check, CircleExclamationPoint, Compass, Info, Layers, ListChecks, ShieldExclamationPoint, Target } from "lucide-react";
import type { IdeaInterpretation } from "@/types/ai";
import type { EngineeringDiscipline } from "@/types/engineering";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, SectionLabel } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { ComplexityBadge } from "@/components/engineering/badges";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { cn } from "@/lib/utils/format";

const REALISM_STYLES = {
  realistic: { tone: "ok" as const, label: "Realistic" },
  challenging: { tone: "warn" as const, label: "Challenging" },
  unrealistic: { tone: "danger" as const, label: "Needs changes" },
};

const SAFETY_STYLES = {
  standard: { tone: "neutral" as const, label: "Standard precautions" },
  "supervision-advised": { tone: "warn" as const, label: "Supervision advised" },
  restricted: { tone: "danger" as const, label: "Not supported" },
};

function BulletList({ items, emptyText }: { items: string[]; emptyText?: string }) {
  if (items.length === 0) {
    return emptyText ? <p className="text-sm text-ink-faint">{emptyText}</p> : null;
  }
  return (
    <ul className="space-y-1.5">
      {items.map((item, index) => (
        <li key={`${index}-${item}`} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function DetailBlock({
  icon: Icon,
  label,
  children,
}: {
  icon?: typeof Info;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border border-line bg-surface-subtle p-3.5">
      <div className="mb-2 flex items-center gap-2">
        {Icon ? <Icon className="h-3.5 w-3.5 text-ink-faint" aria-hidden /> : null}
        <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">{label}</h3>
      </div>
      {children}
    </div>
  );
}

export function InterpretationReview({
  interpretation,
  selectedDiscipline,
}: {
  interpretation: IdeaInterpretation;
  selectedDiscipline?: EngineeringDiscipline;
}) {
  const realism = REALISM_STYLES[interpretation.realism.assessment];
  const safety = SAFETY_STYLES[interpretation.safetyAssessment.status];
  const disciplineChanged =
    selectedDiscipline != null && selectedDiscipline !== interpretation.discipline;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="outline">{DISCIPLINE_INFO[interpretation.discipline].label}</Badge>
        <ComplexityBadge complexity={interpretation.preliminaryComplexity} />
        <Badge tone={realism.tone}>{realism.label}</Badge>
        <Badge tone={safety.tone}>{safety.label}</Badge>
      </div>

      <div>
        <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          {interpretation.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{interpretation.summary}</p>
      </div>

      {disciplineChanged ? (
        <Alert tone="info" title="Suggested discipline differs from your selection">
          You selected {DISCIPLINE_INFO[selectedDiscipline!].label}, but the AI placed this idea in{" "}
          {DISCIPLINE_INFO[interpretation.discipline].label}.
        </Alert>
      ) : null}

      <div className="rounded-md border border-accent/30 bg-accent/5 p-4">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-accent" aria-hidden />
          <SectionLabel className="text-accent">Primary engineering objective</SectionLabel>
        </div>
        <p className="mt-2 text-[15px] font-medium leading-relaxed text-ink">
          {interpretation.primaryObjective}
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <DetailBlock icon={Layers} label="Proposed system">
          <p className="text-sm leading-relaxed text-ink-muted">{interpretation.proposedSystem}</p>
        </DetailBlock>

        <DetailBlock icon={Layers} label="Main subsystems">
          {interpretation.mainSubsystems.length > 0 ? (
            <ol className="space-y-2.5">
              {interpretation.mainSubsystems.map((subsystem, index) => (
                <li key={`${index}-${subsystem.name}`} className="text-sm">
                  <p className="font-medium text-ink">
                    <span className="mr-1.5 font-mono text-xs text-accent">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {subsystem.name}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-ink-muted">{subsystem.function}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">
                    {subsystem.description}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-faint">No subsystems are proposed for this idea.</p>
          )}
        </DetailBlock>

        <DetailBlock icon={CircleExclamationPoint} label="Initial technical challenges">
          <BulletList items={interpretation.initialTechnicalChallenges} />
        </DetailBlock>

        <DetailBlock icon={ListChecks} label="Information still needed">
          <BulletList items={interpretation.requiredInformation} />
        </DetailBlock>

        <DetailBlock icon={Compass} label="Realism check">
          <p className="text-sm leading-relaxed text-ink-muted">{interpretation.realism.explanation}</p>
          {interpretation.realism.suggestedModifications.length > 0 ? (
            <div className="mt-3">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                Suggested modifications
              </p>
              <ul className="space-y-1.5">
                {interpretation.realism.suggestedModifications.map((item, index) => (
                  <li key={`${index}-${item}`} className="flex gap-2 text-sm leading-relaxed text-ink">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </DetailBlock>

        <DetailBlock icon={ShieldExclamationPoint} label="Safety considerations">
          <div
            className={cn(
              "mb-2 rounded border px-2.5 py-1.5 text-xs leading-relaxed",
              interpretation.safetyAssessment.status === "standard"
                ? "border-line bg-surface text-ink-muted"
                : interpretation.safetyAssessment.status === "supervision-advised"
                  ? "border-warn/30 bg-warn-soft text-warn"
                  : "border-danger/35 bg-danger-soft text-danger",
            )}
          >
            {interpretation.safetyAssessment.guidance}
          </div>
          {interpretation.safetyConsiderations.length > 0 ? (
            <BulletList items={interpretation.safetyConsiderations} />
          ) : (
            <p className="text-sm text-ink-faint">No specific hazards were identified at this level.</p>
          )}
        </DetailBlock>
      </div>

      <Card>
        <CardContent className="flex items-start gap-2.5 pt-4 sm:pt-5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
          <p className="text-xs leading-relaxed text-ink-faint">
            This interpretation is AI-generated and preliminary. It is not a verified engineering
            design. Budget, time, and tool checks are done later by FORGE&apos;s deterministic
            feasibility engine.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
