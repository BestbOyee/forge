import type { BuildTask } from "@/types/blueprint";
import type { WorkflowStageStep } from "@/types/workflow";

const ASSEMBLY_TASK_PATTERN =
  /\b(physical assembly|assembly|layout|mount|mounting|chassis|enclosure|bracket|frame|position|place)\b/i;

/**
 * Show the 3D Studio action only on tasks that design or modify the physical
 * assembly. The dedicated design task always qualifies. Build tasks qualify
 * only when their own wording describes physical layout or assembly work.
 */
export function taskOffersStudio(
  step: Pick<WorkflowStageStep, "id" | "label" | "tool">,
  buildTask?: Pick<BuildTask, "title" | "purpose" | "description"> | null,
): boolean {
  if (step.tool === "studio" || step.id === "design-studio") return true;
  const text = [step.label, buildTask?.title, buildTask?.purpose, buildTask?.description]
    .filter(Boolean)
    .join(" ");
  return ASSEMBLY_TASK_PATTERN.test(text);
}
