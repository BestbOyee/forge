import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { SuggestedIdea } from "@/lib/projects/suggested-ideas";
import { buildIdeaPrefillHref } from "@/lib/projects/suggested-ideas";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { ComplexityBadge } from "@/components/engineering/badges";
import { formatUsd } from "@/lib/utils/format";

export function SuggestedIdeaRow({ idea }: { idea: SuggestedIdea }) {
  return (
    <li className="grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-surface-raised/35 sm:px-5 lg:grid-cols-[minmax(0,1fr)_170px_190px_auto] lg:items-center lg:gap-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="outline">{DISCIPLINE_INFO[idea.discipline].label}</Badge>
          <ComplexityBadge complexity={idea.complexity} />
        </div>
        <h3 className="mt-2 text-sm font-semibold leading-snug tracking-[-0.01em] text-ink">
          {idea.title}
        </h3>
        <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
          {idea.summary}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:contents">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
            Starter budget
          </p>
          <p className="mt-1 font-mono text-[13px] text-ink">~{formatUsd(idea.suggestedBudget)}</p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
            Suggested time
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">{idea.suggestedTime}</p>
        </div>
      </div>

      <div className="lg:justify-self-end">
        <Link
          href={buildIdeaPrefillHref(idea)}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Use this idea
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </li>
  );
}
