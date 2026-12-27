"use client";

import { useState } from "react";
import { ENGINEERING_DISCIPLINES, type EngineeringDiscipline } from "@/types/engineering";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { SUGGESTED_IDEAS, getSuggestedIdeas } from "@/lib/projects/suggested-ideas";
import { SuggestedIdeaCard } from "@/components/dashboard/suggested-idea-card";
import { cn } from "@/lib/utils/format";

type Filter = EngineeringDiscipline | "all";

export function ExploreCatalog() {
  const [filter, setFilter] = useState<Filter>("all");
  const ideas = filter === "all" ? SUGGESTED_IDEAS : getSuggestedIdeas(filter);

  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-1.5"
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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {ideas.map((idea) => (
          <SuggestedIdeaCard key={idea.id} idea={idea} />
        ))}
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
        "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-accent/50 bg-accent/10 text-ink"
          : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
