"use client";

import { useState } from "react";
import { ENGINEERING_DISCIPLINES, type EngineeringDiscipline } from "@/types/engineering";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { SUGGESTED_IDEAS, getSuggestedIdeas } from "@/lib/projects/suggested-ideas";
import { SuggestedIdeaRow } from "@/components/dashboard/suggested-idea-card";
import { cn } from "@/lib/utils/format";

type Filter = EngineeringDiscipline | "all";

export function ExploreCatalog() {
  const [filter, setFilter] = useState<Filter>("all");
  const ideas = filter === "all" ? SUGGESTED_IDEAS : getSuggestedIdeas(filter);

  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1.5 shadow-[0_1px_0_0_rgb(255_255_255/0.025)_inset]"
        role="group"
        aria-label="Filter starter ideas by discipline"
      >
        <FilterButton active={filter === "all"} onClick={() => setFilter("all")}>
          All ({SUGGESTED_IDEAS.length})
        </FilterButton>
        {ENGINEERING_DISCIPLINES.map((discipline) => (
          <FilterButton
            key={discipline}
            active={filter === discipline}
            onClick={() => setFilter(discipline)}
          >
            {DISCIPLINE_INFO[discipline].label} ({getSuggestedIdeas(discipline).length})
          </FilterButton>
        ))}
      </div>

      <p className="text-xs text-ink-faint" aria-live="polite">
        Showing {ideas.length} starter {ideas.length === 1 ? "idea" : "ideas"}. Each one prefills the
        project form so you can adjust it before FORGE interprets your idea.
      </p>

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
        <div className="hidden grid-cols-[minmax(0,1fr)_170px_190px_auto] gap-5 border-b border-line bg-shell/50 px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint lg:grid">
          <span>Project idea</span>
          <span>Starter budget</span>
          <span>Suggested time</span>
          <span className="sr-only">Action</span>
        </div>
        <ul className="divide-y divide-line">
          {ideas.map((idea) => (
            <SuggestedIdeaRow key={idea.id} idea={idea} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
        active
          ? "border-line bg-surface-raised text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.04)_inset]"
          : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
