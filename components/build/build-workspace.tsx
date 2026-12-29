"use client";

import { useState } from "react";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Hammer,
  History,
  LayoutDashboard,
  LifeBuoy,
  Package,
  Ruler,
  TestTube,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import type { BuildSectionId } from "@/types/build";
import { ensureBuildWorkspace } from "@/lib/build/workspace";
import { deriveConstructionStages } from "@/lib/build/stages";
import { getBuildOverview } from "@/lib/build/report";
import { cn } from "@/lib/utils/format";
import { commitProjectChange, type ProjectChangeHandler } from "@/lib/utils/project-change";
import { OverviewSection } from "./overview-section";
import { StagesSection } from "./stages-section";
import { InstructionsSection } from "./instructions-section";
import { ResourcesSection } from "./resources-section";
import { MeasurementsSection } from "./measurements-section";
import { LogSection } from "./log-section";
import { TestsSection } from "./tests-section";
import { ComparisonsSection } from "./comparisons-section";
import { IssuesSection } from "./issues-section";
import { HistorySection } from "./history-section";

const BUILD_SECTIONS: {
  id: BuildSectionId;
  label: string;
  icon: typeof LayoutDashboard;
  group: "plan" | "build" | "measure" | "improve";
}[] = [
  { id: "overview", label: "Build Overview", icon: LayoutDashboard, group: "plan" },
  { id: "stages", label: "Construction Stages", icon: Hammer, group: "plan" },
  { id: "instructions", label: "Build Instructions", icon: BookOpen, group: "plan" },
  { id: "resources", label: "Materials & Tools", icon: Package, group: "build" },
  { id: "log", label: "Engineering Log", icon: ClipboardList, group: "build" },
  { id: "measurements", label: "Measurements", icon: Ruler, group: "measure" },
  { id: "tests", label: "Experiments & Tests", icon: TestTube, group: "measure" },
  { id: "comparisons", label: "Simulation vs Reality", icon: BarChart3, group: "measure" },
  { id: "issues", label: "Issues & Troubleshooting", icon: LifeBuoy, group: "improve" },
  { id: "history", label: "Build History & Report", icon: History, group: "improve" },
];

export interface BuildWorkspaceProps {
  project: EngineeringProject;
  onProjectChange: ProjectChangeHandler;
  /** Initial section when embedded in a roadmap stage. */
  initialSection?: BuildSectionId;
  /** Initial task when opened from a next action. */
  initialTaskId?: string | null;
  /** Compact mode when embedded in a roadmap stage workspace. */
  embedded?: boolean;
}

export function BuildWorkspace({
  project,
  onProjectChange,
  initialSection = "overview",
  initialTaskId = null,
  embedded = false,
}: BuildWorkspaceProps) {
  const [activeSection, setActiveSection] = useState<BuildSectionId>(initialSection);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId);
  const [notice, setNotice] = useState<string | null>(null);

  const workspace = ensureBuildWorkspace(project);
  const overview = getBuildOverview(project);
  const stages = deriveConstructionStages(project, workspace.inventory);
  const openIssues = workspace.issues.filter((issue) => issue.status === "open" || issue.status === "investigating").length;

  function navigate(section: BuildSectionId, taskId?: string | null) {
    setNotice(null);
    if (taskId) setSelectedTaskId(taskId);
    setActiveSection(section);
  }

  async function handleProjectChange(next: EngineeringProject, message?: string) {
    const saved = await commitProjectChange(onProjectChange, next);
    if (saved && message) setNotice(message);
    return saved;
  }

  function sectionCount(id: BuildSectionId): string | null {
    if (id === "stages") {
      return stages.length > 0 ? `${overview.progress.completedTasks}/${overview.progress.totalTasks}` : null;
    }
    if (id === "resources") {
      const missing =
        overview.components.missingNames.length + overview.missingMaterials.length + overview.missingTools.length;
      return missing > 0 ? String(missing) : null;
    }
    if (id === "measurements") return workspace.measurements.length > 0 ? String(workspace.measurements.length) : null;
    if (id === "tests") return workspace.tests.length > 0 ? String(workspace.tests.length) : null;
    if (id === "comparisons") return workspace.comparisons.length > 0 ? String(workspace.comparisons.length) : null;
    if (id === "issues") return openIssues > 0 ? String(openIssues) : null;
    return null;
  }

  return (
    <div className="space-y-4">
      {embedded ? null : (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">Phase 6 · Build Workspace</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">Build Workspace</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-muted">
              Move from simulated design to physical construction: follow project stages, record measurements and build logs,
              compare reality with predictions, run tests, troubleshoot, and improve the design with approval.
            </p>
          </div>
        </div>
      )}

      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div role="tablist" aria-label="Build Workspace sections" className="inline-flex min-w-full gap-0.5 border-b border-line">
          {BUILD_SECTIONS.map((section) => {
            const isActive = activeSection === section.id;
            const Icon = section.icon;
            const count = sectionCount(section.id);
            return (
              <button
                key={section.id}
                type="button"
                role="tab"
                id={`build-tab-${section.id}`}
                aria-selected={isActive}
                aria-controls={`build-panel-${section.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => navigate(section.id)}
                className={cn(
                  "-mb-px inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-md border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  isActive
                    ? "border-accent bg-surface-subtle/60 text-ink"
                    : "border-transparent text-ink-muted hover:bg-surface-subtle hover:text-ink",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", isActive ? "text-accent" : "text-ink-faint")} aria-hidden />
                {section.label}
                {count ? <span className="font-mono text-[10px] font-normal text-ink-faint">{count}</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" id={`build-panel-${activeSection}`} aria-labelledby={`build-tab-${activeSection}`}>
        {activeSection === "overview" ? (
          <OverviewSection project={project} overview={overview} onNavigate={navigate} notice={notice} />
        ) : null}
        {activeSection === "stages" ? (
          <StagesSection
            project={project}
            stages={stages}
            onOpenTask={(taskId) => {
              setSelectedTaskId(taskId);
              setActiveSection("instructions");
            }}
          />
        ) : null}
        {activeSection === "instructions" ? (
          <InstructionsSection
            project={project}
            selectedTaskId={selectedTaskId}
            onSelectTask={setSelectedTaskId}
            onProjectChange={handleProjectChange}
            onNotice={setNotice}
          />
        ) : null}
        {activeSection === "resources" ? (
          <ResourcesSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "measurements" ? (
          <MeasurementsSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "log" ? (
          <LogSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "tests" ? (
          <TestsSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "comparisons" ? (
          <ComparisonsSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "issues" ? (
          <IssuesSection project={project} onProjectChange={handleProjectChange} onNotice={setNotice} />
        ) : null}
        {activeSection === "history" ? <HistorySection project={project} notice={notice} /> : null}
      </div>
    </div>
  );
}
