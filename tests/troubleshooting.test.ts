import { describe, expect, it } from "vitest";
import type { EngineeringProject } from "@/types/project";
import type { TroubleshootingSuggestionResponse } from "@/types/ai";
import {
  completeBuildTask,
  generateProjectBuildBlueprint,
  startBuildTask,
} from "@/lib/blueprint/workflow";
import {
  AI_STEP_FALLBACK_NOTE,
  applyAiTroubleshootingSuggestions,
  buildTroubleshootingAiContext,
  buildTroubleshootingRecord,
  countCausesByCertainty,
  isUnsafeDiagnosticStep,
  summarizeTroubleshootingForAi,
} from "@/lib/blueprint/troubleshooting";
import {
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { FIXED_TIME, makeProject } from "./fixtures";

const RECORD_TIME = "2026-12-28T10:00:00.000Z";

function makeLinkedProject(): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", FIXED_TIME);
  project = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", FIXED_TIME);
  project = selectCatalogComponentForProject(project, "comp-wires", "generic-jumper-wires", FIXED_TIME);
  project = rerunProjectCompatibility(project, FIXED_TIME);
  return generateProjectBuildBlueprint(project, FIXED_TIME);
}

function ensureCompleted(
  project: EngineeringProject,
  taskId: string,
  timestamp = "2026-12-28T09:00:00.000Z",
): EngineeringProject {
  let currentProject = project;
  const task = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error(`Missing task ${taskId}`);
  if (task.status === "completed") return currentProject;
  for (const prereqId of task.prerequisiteTaskIds) {
    currentProject = ensureCompleted(currentProject, prereqId, timestamp);
  }
  let updatedTask = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId)!;
  if (updatedTask.status === "ready") {
    currentProject = startBuildTask(currentProject, taskId, timestamp);
    updatedTask = currentProject.buildBlueprint!.tasks.find((item) => item.id === taskId)!;
  }
  if (updatedTask.status !== "completed") {
    currentProject = completeBuildTask(
      currentProject,
      taskId,
      { confirm: true, note: "Completed during troubleshooting test setup." },
      timestamp,
    );
  }
  return currentProject;
}

describe("project-aware troubleshooting", () => {
  it("uses the actual project configuration, compatibility results, and build tasks", () => {
    const project = makeLinkedProject();
    expect(project.compatibility!.summary.incompatible).toBeGreaterThan(0);

    const record = buildTroubleshootingRecord(
      project,
      "The distance sensor gives wrong readings",
      RECORD_TIME,
    );
    expect(record.source).toBe("deterministic");
    expect(record.status).toBe("open");
    expect(record.createdAt).toBe(RECORD_TIME);
    expect(record.subsystemId).toBe("sub-sensing");
    expect(record.subsystemName).toBe("Sensing");
    expect(record.componentIds).toContain("comp-sensor");
    expect(record.relatedTaskIds.length).toBeGreaterThan(0);

    // Confirmed deterministic compatibility conflict and plausible hardware/software causes.
    const confirmed = record.causes.filter((cause) => cause.certainty === "confirmed");
    expect(confirmed.length).toBeGreaterThan(0);
    expect(confirmed.some((cause) => /incompatib/i.test(cause.title))).toBe(true);
    expect(confirmed.some((cause) => cause.relatedResultIds.length > 0)).toBe(true);
    expect(record.causes.some((cause) => cause.certainty === "plausible")).toBe(true);
    for (const cause of record.causes) {
      expect(cause.explanation.length).toBeGreaterThan(10);
      expect(["confirmed", "plausible", "unverified"]).toContain(cause.certainty);
    }
    const counts = countCausesByCertainty(record.causes);
    expect(counts.confirmed + counts.plausible + counts.unverified).toBe(record.causes.length);

    // Targeted questions and safe steps explain what they test.
    expect(record.questions.length).toBeGreaterThan(0);
    expect(record.steps.length).toBeGreaterThan(0);
    for (const item of [...record.questions, ...record.steps]) {
      expect(item.prompt.length).toBeGreaterThan(8);
      expect(item.whyItMatters.length).toBeGreaterThan(5);
      expect(item.whatItTests.length).toBeGreaterThan(5);
    }
    expect(
      record.questions.some((question) => /incompatib|condition|documentation/i.test(question.prompt)),
    ).toBe(true);
    expect(
      record.steps.some(
        (step) => /do not power/i.test(step.prompt) && /compatibility|resolved/i.test(step.prompt),
      ),
    ).toBe(true);
    for (const step of record.steps) {
      expect(isUnsafeDiagnosticStep(step.prompt)).toBe(false);
    }
    expect(record.safetyNotes.length).toBeGreaterThan(0);

    // AI context is built from the same real project data.
    const context = buildTroubleshootingAiContext(project, record);
    expect(context.projectTitle).toBe(project.title);
    expect(context.components.some((component) => component.catalogComponentId === "hc-sr04")).toBe(
      true,
    );
    expect(context.components.some((component) => component.catalogComponentId === "raspberry-pi-pico")).toBe(
      true,
    );
    expect(context.compatibility?.summary.incompatible).toBeGreaterThan(0);
    expect(context.tasks.some((task) => record.relatedTaskIds.includes(task.id))).toBe(true);
    expect(context.subsystems.some((subsystem) => subsystem.name === "Sensing")).toBe(true);
    const deterministic = summarizeTroubleshootingForAi(record);
    expect(deterministic.affectedSubsystem).toBe("Sensing");
    expect(deterministic.causes.length).toBe(record.causes.length);
    expect(deterministic.diagnosticQuestions.length).toBe(record.questions.length);
    expect(deterministic.diagnosticSteps.length).toBe(record.steps.length);
  });

  it("reports unknown causes as unverified instead of claiming a root cause", () => {
    const project = makeLinkedProject();
    const record = buildTroubleshootingRecord(
      project,
      "The gadget behaves strangely",
      RECORD_TIME,
    );
    expect(record.subsystemName).toBeNull();
    expect(record.causes.length).toBeGreaterThan(0);
    expect(record.causes.every((cause) => cause.certainty === "unverified")).toBe(true);
    expect(
      record.causes.some((cause) =>
        /not enough project evidence/i.test(cause.title),
      ),
    ).toBe(true);
    expect(record.questions.some((question) => /which subsystem/i.test(question.prompt))).toBe(true);
    // No false confirmation.
    expect(record.causes.some((cause) => cause.certainty === "confirmed")).toBe(false);
  });

  it("surfaces conflicting evidence when completed work coexists with a known incompatibility", () => {
    const project = makeLinkedProject();
    const sensorTask = project.buildBlueprint!.tasks.find(
      (task) => task.scope === "component" && task.primaryComponentId === "comp-sensor",
    )!;
    const withCompleted = ensureCompleted(project, sensorTask.id);
    const record = buildTroubleshootingRecord(
      withCompleted,
      "The distance sensor gives wrong readings",
      RECORD_TIME,
    );
    expect(record.conflictingEvidence.length).toBeGreaterThan(0);
    const conflicts = record.conflictingEvidence.join(" ");
    expect(conflicts).toMatch(/incompatib/i);
    expect(conflicts).toMatch(/completed/i);
    expect(
      record.relatedTaskIds.includes(sensorTask.id) ||
        record.relatedTaskIds.some((id) =>
          withCompleted.buildBlueprint!.tasks.find((task) => task.id === id)?.status === "completed",
        ),
    ).toBe(true);
  });

  it("recommends qualified supervision and avoids dangerous steps for hazard-related problems", () => {
    const project = makeLinkedProject();
    const record = buildTroubleshootingRecord(
      project,
      "The battery gets hot and the rover resets when the motors start",
      RECORD_TIME,
    );
    expect(record.supervisionRecommended).toBe(true);
    const safety = record.safetyNotes.join(" ");
    expect(safety).toMatch(/supervision/i);
    expect(safety).toMatch(/smoke|burn|swell/i);
    expect(safety).toMatch(/battery/i);
    for (const step of record.steps) {
      expect(isUnsafeDiagnosticStep(step.prompt)).toBe(false);
      expect(step.whatItTests.length).toBeGreaterThan(5);
    }
    expect(isUnsafeDiagnosticStep("Short the battery terminals to test current.")).toBe(true);
    expect(isUnsafeDiagnosticStep("Bypass the fuse and try again.")).toBe(true);
    expect(isUnsafeDiagnosticStep("Never short the battery terminals.")).toBe(false);
    expect(isUnsafeDiagnosticStep("Disconnect power before changing any wiring.")).toBe(false);
  });

  it("merges AI suggestions without confirming causes or keeping unsafe diagnostic steps", () => {
    const project = makeLinkedProject();
    const record = buildTroubleshootingRecord(
      project,
      "The distance sensor gives wrong readings",
      RECORD_TIME,
    );
    const suggestions = {
      summary: "Check the logic-level mismatch and sensor supply before changing the code.",
      hypotheses: [
        {
          title: "Sensor is powered outside its documented range",
          explanation:
            "A supply outside the sensor's documented range can make readings unstable or damage the module.",
          certainty: "plausible",
          rationale: "The project includes a 5 V sensor and a 3.3 V controller.",
          safetyNote: "Measure the supply before adjusting wiring.",
        },
        {
          title: "Loose ground connection",
          explanation:
            "An intermittent ground can cause noise and changing readings without an obvious wiring fault.",
          certainty: "confirmed",
          rationale: "Intermittent readings can come from a loose shared ground.",
          safetyNote: null,
        },
      ],
      diagnosticQuestions: ["What voltage do you measure at the sensor supply while it is running?"],
      diagnosticSteps: [
        "Short the battery terminals to test the power path.",
        "Measure the sensor supply voltage with the meter on the correct DC range and compare it with the documented range.",
      ],
      safetyNotes: ["Disconnect power before changing wiring."],
    } as unknown as TroubleshootingSuggestionResponse;

    const merged = applyAiTroubleshootingSuggestions(record, suggestions, "2026-12-28T10:05:00.000Z");
    expect(record.source).toBe("deterministic");
    expect(record.ai).toBeNull();
    expect(merged.source).toBe("deterministic-and-ai");
    expect(merged.ai).not.toBeNull();
    expect(merged.ai!.summary).toContain("logic-level mismatch");
    expect(merged.ai!.hypotheses).toHaveLength(2);
    expect(merged.ai!.hypotheses[0].certainty).toBe("plausible");
    // Any "confirmed" claim from AI is downgraded.
    expect(merged.ai!.hypotheses[1].certainty).toBe("unverified");
    expect(merged.ai!.hypotheses.some((hypothesis) => (hypothesis.certainty as string) === "confirmed")).toBe(
      false,
    );

    // Deterministic causes are preserved; AI hypotheses are labelled and never confirmed.
    for (const originalCause of record.causes) {
      expect(merged.causes.some((cause) => cause.id === originalCause.id)).toBe(true);
    }
    const aiCauses = merged.causes.filter((cause) => cause.id.startsWith("cause-ai-hyp-"));
    expect(aiCauses.length).toBeGreaterThan(0);
    for (const cause of aiCauses) {
      expect(cause.title.startsWith("AI hypothesis:")).toBe(true);
      expect(cause.certainty).not.toBe("confirmed");
    }
    expect(merged.causes.some((cause) => cause.certainty === "confirmed" && cause.id.startsWith("cause-ai-hyp-"))).toBe(
      false,
    );

    // Unsafe AI steps are removed; the fallback safety note is added.
    expect(merged.steps.some((step) => /short the battery/i.test(step.prompt))).toBe(false);
    expect(merged.steps.some((step) => /measure the sensor supply voltage/i.test(step.prompt))).toBe(
      true,
    );
    expect(merged.safetyNotes).toContain(AI_STEP_FALLBACK_NOTE);
    for (const step of merged.steps) {
      expect(isUnsafeDiagnosticStep(step.prompt)).toBe(false);
    }
    expect(merged.questions.some((question) => /what voltage do you measure/i.test(question.prompt))).toBe(
      true,
    );
    // Conflicting evidence and record identity are retained.
    expect(merged.conflictingEvidence).toEqual(record.conflictingEvidence);
    expect(merged.id).toBe(record.id);
    expect(merged.problem).toBe(record.problem);
  });
});
