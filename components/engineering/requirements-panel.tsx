import {
  CircleExclamationPoint,
  Compass,
  Cpu,
  Info,
  Layers,
  ListChecks,
  Target,
  Wrench,
} from "lucide-react";
import type { IdeaInterpretation } from "@/types/ai";
import type {
  EngineeringAnalysis,
  EngineeringChallenge,
  RequirementSource,
} from "@/types/engineering";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { SectionLabel } from "@/components/ui/card";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { REQUIREMENT_SOURCE_LABELS } from "@/lib/engineering/labels";
import { cn } from "@/lib/utils/format";

const SOURCE_STYLES: Record<RequirementSource, { box: string; badge: BadgeTone; dot: string }> = {
  student: { box: "border-ok/25 bg-ok-soft/40", badge: "ok", dot: "bg-ok" },
  assumption: { box: "border-warn/25 bg-warn-soft/40", badge: "warn", dot: "bg-warn" },
  "needs-clarification": { box: "border-info/25 bg-info-soft/40", badge: "info", dot: "bg-info" },
};

const SOURCE_ORDER: RequirementSource[] = ["student", "assumption", "needs-clarification"];

const SOURCE_DESCRIPTIONS: Record<RequirementSource, string> = {
  student: "Facts you gave, or that follow directly from your constraints.",
  assumption: "Working assumptions FORGE made. They are not confirmed facts.",
  "needs-clarification": "Open questions that still need a decision.",
};

function BulletList({ items, emptyText }: { items: string[]; emptyText?: string }) {
  if (items.length === 0) {
    return emptyText ? <p className="text-xs leading-relaxed text-ink-faint">{emptyText}</p> : null;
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

function RequirementBlock({
  label,
  items,
  emptyText,
}: {
  label: string;
  items: string[];
  emptyText: string;
}) {
  return (
    <div className="rounded-md border border-line bg-surface-subtle p-3.5">
      <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">{label}</h3>
      <div className="mt-2">
        <BulletList items={items} emptyText={emptyText} />
      </div>
    </div>
  );
}

function ChallengeCard({ challenge, index }: { challenge: EngineeringChallenge; index: number }) {
  return (
    <article className="rounded-md border border-line bg-surface-subtle p-4">
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-accent/40 bg-accent/10 font-mono text-xs text-accent"
          aria-hidden
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{challenge.title}</h3>
            <Badge tone="outline">
              <Layers className="h-3 w-3" aria-hidden />
              {challenge.subsystem}
            </Badge>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{challenge.description}</p>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            <span className="font-medium text-ink">Why it matters:</span> {challenge.whyItMatters}
          </p>
          <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                What you will learn
              </p>
              {challenge.whatToLearn.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {challenge.whatToLearn.map((item) => (
                    <Badge key={item} tone="neutral">
                      {item}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-faint">Not listed yet.</p>
              )}
            </div>
            <div>
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                Approaches to try
              </p>
              <ul className="space-y-1">
                {challenge.approaches.map((item, approachIndex) => (
                  <li key={`${approachIndex}-${item}`} className="flex gap-1.5 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Engineering problem definition, requirement sources, discipline analysis, and
 * technical challenges produced by the engineering analysis step.
 */
export function RequirementsPanel({
  analysis,
  interpretation,
}: {
  analysis: EngineeringAnalysis | null;
  interpretation?: IdeaInterpretation | null;
}) {
  if (!analysis) {
    return (
      <div className="rounded-md border border-dashed border-line bg-surface-subtle p-5">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          <Info className="h-4 w-4 text-info" aria-hidden />
          No engineering analysis is stored for this project yet
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          This project was created before Phase 2, or the analysis step was skipped. You can generate
          the problem definition, disciplines, and technical challenges from the stored
          interpretation. The existing blueprint stays as it is.
        </p>
        {interpretation ? (
          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            Interpretation available: {interpretation.title}. Objective: {interpretation.primaryObjective}
          </p>
        ) : null}
      </div>
    );
  }

  const { requirements, disciplines, challenges, assumptions, missingInformation } = analysis;
  const grouped = SOURCE_ORDER.map((source) => ({
    source,
    items: requirements.items.filter((item) => item.source === source),
  }));

  return (
    <div className="space-y-6">
      <section aria-labelledby="problem-definition-heading" className="space-y-3">
        <div>
          <SectionLabel>Engineering problem definition</SectionLabel>
          <h3 id="problem-definition-heading" className="mt-1 text-base font-semibold tracking-tight text-ink">
            What problem this project solves
          </h3>
        </div>

        <div className="rounded-md border border-accent/30 bg-accent/5 p-4">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-accent" aria-hidden />
            <SectionLabel className="text-accent">Problem statement</SectionLabel>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink">{requirements.problemStatement}</p>
          <div className="mt-3 border-t border-accent/20 pt-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Engineering objective
            </p>
            <p className="mt-1 text-sm font-medium leading-relaxed text-ink">{requirements.objective}</p>
          </div>
        </div>

        <div className="rounded-md border border-line bg-surface-subtle p-4">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-info" aria-hidden />
            <SectionLabel>Operating environment</SectionLabel>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            {requirements.operatingEnvironment}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <RequirementBlock
            label="Expected capabilities"
            items={requirements.expectedCapabilities}
            emptyText="No capabilities listed yet."
          />
          <RequirementBlock
            label="Performance requirements to verify"
            items={requirements.performanceRequirements}
            emptyText="No performance targets listed yet."
          />
          <RequirementBlock
            label="Known constraints"
            items={requirements.knownConstraints}
            emptyText="No constraints captured yet."
          />
          <RequirementBlock
            label="Technical uncertainties"
            items={requirements.technicalUncertainties}
            emptyText="No major uncertainties listed."
          />
        </div>
      </section>

      <section aria-labelledby="requirement-sources-heading" className="space-y-3">
        <div>
          <SectionLabel>Requirement sources</SectionLabel>
          <h3 id="requirement-sources-heading" className="mt-1 text-base font-semibold tracking-tight text-ink">
            What is known, assumed, and still open
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-faint">
            Assumptions are never treated as facts. Open items are decisions you still need to make.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {grouped.map(({ source, items }) => {
            const style = SOURCE_STYLES[source];
            return (
              <div key={source} className={cn("rounded-md border p-3.5", style.box)}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={style.badge} dot>
                    {REQUIREMENT_SOURCE_LABELS[source]}
                  </Badge>
                  <span className="font-mono text-[10px] text-ink-faint">{items.length}</span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                  {SOURCE_DESCRIPTIONS[source]}
                </p>
                {items.length > 0 ? (
                  <ul className="mt-2.5 space-y-2">
                    {items.map((item) => (
                      <li key={item.id} className="flex gap-2 text-sm leading-relaxed text-ink">
                        <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", style.dot)} aria-hidden />
                        <span>{item.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-xs text-ink-faint">Nothing in this group.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="disciplines-heading" className="space-y-3">
        <div>
          <SectionLabel>Discipline analysis</SectionLabel>
          <h3 id="disciplines-heading" className="mt-1 text-base font-semibold tracking-tight text-ink">
            Engineering disciplines involved
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-faint">
            A project can involve several disciplines even when you select one primary discipline.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {disciplines.map((entry) => (
            <div key={entry.discipline} className="rounded-md border border-line bg-surface-subtle p-4">
              <div className="flex items-start gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-accent"
                  aria-hidden
                >
                  <Cpu className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-ink">
                    {DISCIPLINE_INFO[entry.discipline].label}
                  </h4>
                  <p className="mt-0.5 text-xs font-medium text-accent">{entry.role}</p>
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">{entry.whyRelevant}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="challenges-heading" className="space-y-3">
        <div>
          <SectionLabel>Technical challenges</SectionLabel>
          <h3 id="challenges-heading" className="mt-1 text-base font-semibold tracking-tight text-ink">
            What will be hard, and how to approach it
          </h3>
        </div>
        <div className="space-y-3">
          {challenges.map((challenge, index) => (
            <ChallengeCard key={challenge.id} challenge={challenge} index={index} />
          ))}
        </div>
      </section>

      {assumptions.length > 0 || missingInformation.length > 0 ? (
        <section className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
          {assumptions.length > 0 ? (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <CircleExclamationPoint className="h-4 w-4 text-warn" aria-hidden />
                Working assumptions
              </h3>
              <BulletList items={assumptions} />
            </div>
          ) : null}
          {missingInformation.length > 0 ? (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                <ListChecks className="h-4 w-4 text-info" aria-hidden />
                Information still missing
              </h3>
              <BulletList items={missingInformation} />
            </div>
          ) : null}
        </section>
      ) : null}

      <p className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
        <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          This analysis is AI preliminary. Requirements marked as assumptions or open items are not
          confirmed. Budget, time, and resource checks are calculated separately by FORGE&apos;s
          deterministic engine.
        </span>
      </p>
    </div>
  );
}
