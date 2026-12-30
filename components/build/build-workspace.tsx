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
  /** Hide duplicate task completion controls when the roadmap task owns completion. */
  externalCompletion?: boolean;
}

export function BuildWorkspace({
  project,
  onProjectChange,
  initialSection = "overview",
  initialTaskId = null,
  embedded = false,
  externalCompletion = false,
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
        <div className="overflow-hidden rounded-md border border-line bg-surface bg-forge-panel">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
                  Phase 06 · Build Workspace
                </p>
              </div>
              <h2 className="mt-2 text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                Build Workspace
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-muted">
                Move from simulated design to physical construction: follow project stages, record
                measurements and build logs, compare reality with predictions, run tests,
                troubleshoot, and improve the design with approval.
              </p>
            </div>
            <dl className="grid shrink-0 grid-cols-3 divide-x divide-line rounded-md border border-line bg-shell/50 sm:w-auto">
              <div className="px-3 py-2">
                <dt className="font-mono text-[9px] uppercase tracking-[0.1em] text-ink-faint">Tasks</dt>
                <dd className="mt-1 font-mono text-sm text-ink">
                  {overview.progress.completedTasks}/{overview.progress.totalTasks}
                </dd>
              </div>
              <div className="px-3 py-2">
                <dt className="font-mono text-[9px] uppercase tracking-[0.1em] text-ink-faint">Measured</dt>
                <dd className="mt-1 font-mono text-sm text-ink">{workspace.measurements.length}</dd>
              </div>
              <div className="px-3 py-2">
                <dt className="font-mono text-[9px] uppercase tracking-[0.1em] text-ink-faint">Open issues</dt>
                <dd className="mt-1 font-mono text-sm text-ink">{openIssues}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[232px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-md border border-line bg-surface p-2 xl:sticky xl:top-[72px]">
          <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-1">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
              Build sections
            </p>
            <span className="font-mono text-[10px] text-ink-faint">10</span>
          </div>
          <div
            role="tablist"
            aria-label="Build Workspace sections"
            className="flex gap-1 overflow-x-auto pb-1 xl:block xl:space-y-0.5 xl:overflow-visible xl:pb-0"
          >
            {BUILD_SECTIONS.map((section) => {
              const isActive = activeSection === section.id;
              const Icon = section.icon;
              const count = sectionCount(section.id);
              const groupLabel =
                section.group === "plan"
                  ? "Plan"
                  : section.group === "build"
                    ? "Build"
                    : section.group === "measure"
                      ? "Measure"
                      : "Improve";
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
                    "relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 xl:w-full",
                    isActive
                      ? "border-line bg-surface-raised text-ink"
                      : "border-transparent text-ink-muted hover:bg-surface-raised/50 hover:text-ink",
                  )}
                >
                  {isActive ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-1.5 left-0 hidden w-[2px] rounded-full bg-accent xl:block"
                    />
                  ) : null}
                  <Icon
                    className={cn("h-3.5 w-3.5 shrink-0", isActive ? "text-accent" : "text-ink-faint")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">{section.label}</span>
                  {count ? (
                    <span className="font-mono text-[10px] font-normal text-ink-faint">{count}</span>
                  ) : null}
                  <span className="sr-only">({groupLabel})</span>
                </button>
              );
            })}
          </div>
        </aside>

        <div
          role="tabpanel"
          id={`build-panel-${activeSection}`}
          aria-labelledby={`build-tab-${activeSection}`}
          className="min-w-0"
        >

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
            externalCompletion={externalCompletion}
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
    </div>
  );
}
