import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { SuggestedIdea } from "@/lib/projects/suggested-ideas";
import { buildIdeaPrefillHref } from "@/lib/projects/suggested-ideas";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ComplexityBadge } from "@/components/engineering/badges";
import { formatUsd } from "@/lib/utils/format";

export function SuggestedIdeaCard({ idea }: { idea: SuggestedIdea }) {
  return (
    <Card className="flex h-full flex-col transition-colors duration-150 hover:border-line-strong">
      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="outline">{DISCIPLINE_INFO[idea.discipline].label}</Badge>
          <ComplexityBadge complexity={idea.complexity} />
        </div>
        <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">{idea.title}</h3>
        <p className="text-sm leading-relaxed text-ink-muted">{idea.summary}</p>
        <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
          <div>
            <dt className="font-mono text-[11px] text-ink-faint">Starter budget</dt>
            <dd className="mt-1 font-mono text-[13px] text-ink">~{formatUsd(idea.suggestedBudget)}</dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] text-ink-faint">Suggested time</dt>
            <dd className="mt-1 leading-relaxed text-ink-muted">{idea.suggestedTime}</dd>
          </div>
        </dl>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 sm:px-5">
        <span className="font-mono text-[11px] text-ink-faint">Starter idea</span>
        <Link
          href={buildIdeaPrefillHref(idea)}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          Use this idea
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}
