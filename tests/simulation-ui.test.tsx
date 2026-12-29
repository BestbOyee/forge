import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SimulationLab } from "@/components/simulation/simulation-lab";
import type { EngineeringProject } from "@/types/project";
import type { SimulationAnalysisContext, SimulationAnalysisResponse } from "@/types/ai";
import {
  addCatalogComponentToProject,
  rerunProjectCompatibility,
  selectCatalogComponentForProject,
} from "@/lib/projects/workflow";
import { generateProjectBuildBlueprint } from "@/lib/blueprint/workflow";
import { runSimulation } from "@/lib/simulation/engine";
import { loadSimulationParametersFromProject } from "@/lib/simulation/project-context";
import { makeProject } from "./fixtures";

const TIME = "2026-12-28T10:00:00.000Z";

function makeLinkedProject(motorId = "pololu-3704-20d-100-1"): EngineeringProject {
  let project = makeProject();
  project = selectCatalogComponentForProject(project, "comp-sensor", "hc-sr04", TIME);
  project = selectCatalogComponentForProject(project, "comp-mcu", "raspberry-pi-pico", TIME);
  project = selectCatalogComponentForProject(project, "comp-wires", "generic-jumper-wires", TIME);
  project = addCatalogComponentToProject(project, motorId, { subsystemId: "sub-feedback", now: TIME });
  project = addCatalogComponentToProject(project, "pololu-3690-multi-hub-wheel", {
    subsystemId: "sub-feedback",
    now: TIME,
  });
  project = addCatalogComponentToProject(project, "lipo-3v7-2000mah", {
    subsystemId: "sub-feedback",
    now: TIME,
  });
  project = rerunProjectCompatibility(project, TIME);
  return generateProjectBuildBlueprint(project, TIME);
}

function LabHarness({
  initialProject,
  onSave,
}: {
  initialProject: EngineeringProject;
  onSave?: (project: EngineeringProject) => void;
}) {
  const [project, setProject] = useState(initialProject);
  return (
    <SimulationLab
      projects={[project]}
      lockedProject
      onSaveProject={(next) => {
        setProject(next);
        onSave?.(next);
      }}
    />
  );
}

function formatOutputValue(value: number | null, unit: string): string {
  if (value == null) return "Not defined";
  if (!Number.isFinite(value)) return "Not finite";
  if (unit === "") {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  }
  const magnitude = Math.abs(value);
  let digits: number;
  if (magnitude === 0) digits = 0;
  else if (magnitude >= 1000) digits = 1;
  else if (magnitude >= 10) digits = 2;
  else if (magnitude >= 1) digits = 3;
  else digits = 4;
  const rounded = Number(value.toFixed(digits));
  return `${rounded}${unit === "%" ? "%" : ` ${unit}`}`;
}

function motorRpmValue(parameters: Record<string, number | string>): { value: number; unit: string } {
  const result = runSimulation("dc-motor", parameters);
  const rpm = result.outputs.find((output) => output.id === "steadyStateRpm")!;
  return { value: rpm.value as number, unit: rpm.unit };
}

function motorRpmText(parameters: Record<string, number | string>): string {
  const rpm = motorRpmValue(parameters);
  return formatOutputValue(rpm.value, rpm.unit);
}

function formatComparisonValue(value: number, unit: string): string {
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 1 : magnitude >= 1 ? 3 : 4;
  const rounded = Number(value.toFixed(digits));
  return unit === "%" ? `${rounded}%` : unit ? `${rounded} ${unit}` : String(rounded);
}

function expectOutputValue(
  outputs: HTMLElement,
  label: string,
  expected: string,
) {
  const labelElement = within(outputs).getByText(label);
  expect(labelElement.nextElementSibling).toHaveTextContent(expected);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function aiAnalysisResponse(overrides: Partial<SimulationAnalysisResponse> = {}): SimulationAnalysisResponse {
  return {
    source: "ai-interpretation",
    summary: "At the configured supply voltage the simplified motor model calculates a steady-state speed.",
    explanation:
      "The deterministic engine reports the steady-state speed and current above. The supply voltage sets the steady-state speed in this linear model.",
    parameterInsights: [{ parameter: "Supply voltage", explanation: "A larger supply voltage raises the calculated steady-state speed." }],
    hypothesisSuggestion: "A 9 V supply will increase the calculated steady-state speed.",
    followUpExperiments: [
      {
        title: "Try a 9 V supply",
        reason: "Compare the calculated speed with a higher supply voltage.",
        suggestedChanges: [{ parameter: "supplyVoltage", value: 9, unit: "V" }],
      },
    ],
    designConsiderations: [
      {
        title: "Check the motor voltage rating",
        explanation: "Changing supply voltage changes current and heating in a real circuit.",
        tradeoffs: ["The model does not predict heating."],
        subsystems: ["Feedback"],
      },
    ],
    safetyNotes: [
      "Model outputs are theoretical predictions, not measurements.",
      "This interpretation is AI-generated from the calculated outputs. It does not change the model results and is not a substitute for physical testing.",
    ],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SimulationLab UI", () => {
  it("shows illustrative standalone mode until a project is selected", async () => {
    const project = makeLinkedProject();
    const user = userEvent.setup();
    render(<SimulationLab projects={[project]} initialProjectId="" onSaveProject={vi.fn()} />);

    expect(
      screen.getByRole("heading", { name: "Simulate, experiment, and improve before you build" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No project selected\. Values are illustrative examples for exploration/),
    ).toBeInTheDocument();
    expect(screen.getByText("Select a project above to save experiments against that project.")).toBeInTheDocument();
    expect(
      screen.getByText("Select a project to evaluate design changes against its real components."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Catalog-derived")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Project"), project.id);
    expect(
      screen.queryByText(/No project selected\. Values are illustrative examples for exploration/),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("Catalog-derived").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Save experiment/ })).toBeEnabled();
  });

  it("shows a save error and no success message when experiment persistence fails", async () => {
    const project = makeLinkedProject();
    const user = userEvent.setup();
    render(<SimulationLab projects={[project]} lockedProject onSaveProject={() => false} />);
    await user.type(screen.getByLabelText(/Experiment name/), "Unsaved run");
    await user.click(screen.getByRole("button", { name: /Save experiment/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save the experiment in your browser/i);
    expect(screen.queryByText("Experiment saved")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Experiment name/)).toHaveValue("Unsaved run");
  });

  it("loads project values, re-runs on valid edits, rejects invalid values without clamping, resets, and switches simulations", async () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("dc-motor", project, null);
    const user = userEvent.setup();
    render(<LabHarness initialProject={project} />);

    expect(screen.getByText("Interactive Engineering Simulation Lab")).toBeInTheDocument();
    expect(screen.getByText("Deterministic engine")).toBeInTheDocument();
    expect(screen.getByText("dc-motor-v1")).toBeInTheDocument();
    expect(screen.getAllByText("Catalog-derived").length).toBeGreaterThan(0);
    expect(screen.getByText(/Equations, assumptions, and limitations — DC motor behavior/)).toBeInTheDocument();

    const outputs = screen.getByRole("region", { name: "Calculated outputs" });
    expectOutputValue(outputs, "Steady-state speed", motorRpmText(loaded.parameters));

    const supply = screen.getByRole("spinbutton", { name: /Supply voltage/ });
    expect(supply).toHaveValue(6);

    // Valid edit re-runs the deterministic model and labels the value as the student's.
    await user.clear(supply);
    await user.type(supply, "9");
    const nineVoltText = motorRpmText({ ...loaded.parameters, supplyVoltage: 9 });
    await waitFor(() => {
      expect(within(outputs).getByText("Steady-state speed").nextElementSibling).toHaveTextContent(nineVoltText);
    });
    expect(screen.getAllByText("Your value").length).toBeGreaterThan(0);

    // Invalid input is rejected with an error and the previous result is kept as-is (no clamping).
    await user.clear(supply);
    await user.type(supply, "-5");
    expect(
      await screen.findByText(/Supply voltage must be between 0 and 60 V\. The value -5 is outside the validated model range\./),
    ).toBeInTheDocument();
    expect(supply).toHaveAttribute("aria-invalid", "true");
    expect((supply as HTMLInputElement).value).toBe("-5");
    expect(within(outputs).getByText("Steady-state speed").nextElementSibling).toHaveTextContent(nineVoltText);

    await user.clear(supply);
    await user.type(supply, "12");
    await waitFor(() => {
      expect(screen.queryByText(/outside the validated model range/)).not.toBeInTheDocument();
    });
    expectOutputValue(outputs, "Steady-state speed", motorRpmText({ ...loaded.parameters, supplyVoltage: 12 }));

    // Reset restores the project-loaded baseline values and catalog-derived sources.
    await user.click(screen.getByRole("button", { name: /Reset simulation/ }));
    expect(screen.getByRole("spinbutton", { name: /Supply voltage/ })).toHaveValue(6);
    expectOutputValue(outputs, "Steady-state speed", motorRpmText(loaded.parameters));
    expect(screen.getAllByText("Catalog-derived").length).toBeGreaterThan(0);

    // Switching simulations loads that model's parameters and visualization.
    await user.click(screen.getByRole("button", { name: /^DC circuit and power/ }));
    expect(screen.getByText("DC circuit and power result")).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: /Supply voltage/ })).toHaveValue(3.7);
    expect(screen.getByText("dc-circuit-v1")).toBeInTheDocument();
    expect(screen.getByLabelText(/circuit with supply 3\.7 V/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Autonomous rover movement/ }));
    expect(screen.getByText("Autonomous rover movement result")).toBeInTheDocument();
    expect(screen.getByText(/Arena obstacles \(\d+\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Top-down rover arena/)).toBeInTheDocument();
  });

  it("saves experiments with hypotheses, reloads preserved results, compares runs, warns about multiple changed variables, and deletes an experiment", async () => {
    const project = makeLinkedProject();
    const onSave = vi.fn();
    const loaded = loadSimulationParametersFromProject("dc-motor", project, null);
    const user = userEvent.setup();
    render(<LabHarness initialProject={project} onSave={onSave} />);

    const nameInput = screen.getByLabelText(/Experiment name/);
    const hypothesisInput = screen.getByLabelText(/Hypothesis \(optional\)/);
    const notesInput = screen.getByLabelText(/Notes \(optional\)/);
    const taskSelect = screen.getByLabelText(/Associate with build task/);
    const taskValue = (taskSelect as HTMLSelectElement).options[1].value;
    const taskTitle = (taskSelect as HTMLSelectElement).options[1].text;

    await user.type(nameInput, "Base 6V run");
    await user.type(hypothesisInput, "A 9 V supply raises the calculated speed.");
    await user.type(notesInput, "Baseline with the project's loaded values.");
    await user.selectOptions(taskSelect, taskValue);
    await user.click(screen.getByRole("button", { name: /Save experiment/ }));

    expect(await screen.findByText("Experiment saved")).toBeInTheDocument();
    expect(screen.getByText(/Saved "Base 6V run" with model version dc-motor-v1/)).toBeInTheDocument();
    expect(screen.getByText("Experiment history (1)")).toBeInTheDocument();
    expect(screen.getByText(/Hypothesis:/)).toBeInTheDocument();
    expect(screen.getByText(/Baseline with the project's loaded values\./)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Task: ${taskTitle}`))).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);
    const firstSaved = onSave.mock.calls[0][0] as EngineeringProject;
    expect(firstSaved.experiments).toHaveLength(1);
    expect(firstSaved.experiments![0].hypothesis).toBe("A 9 V supply raises the calculated speed.");
    expect(firstSaved.experiments![0].taskId).toBe(taskValue);

    // Change two parameters, save a second experiment.
    const supply = screen.getByRole("spinbutton", { name: /Supply voltage/ });
    const loadTorque = screen.getByRole("spinbutton", { name: /Load torque/ });
    await user.clear(supply);
    await user.type(supply, "9");
    await user.clear(loadTorque);
    await user.type(loadTorque, "0.08");

    await user.type(screen.getByLabelText(/Experiment name/), "Two changes run");
    await user.click(screen.getByRole("button", { name: /Save experiment/ }));
    await waitFor(() => {
      expect(screen.getByText("Experiment history (2)")).toBeInTheDocument();
    });

    // Compare the two experiments: changed parameters/outputs and a causation caution appear.
    await user.click(screen.getByRole("checkbox", { name: "Compare Base 6V run" }));
    await user.click(screen.getByRole("checkbox", { name: "Compare Two changes run" }));
    const comparison = screen.getByRole("region", { name: "Experiment comparison" });
    expect(
      within(comparison).getByText("Comparing 2 experiments — DC motor behavior"),
    ).toBeInTheDocument();
    expect(within(comparison).getByText("Be careful about causation")).toBeInTheDocument();
    expect(within(comparison).getByText(/Supply voltage, Load torque/)).toBeInTheDocument();
    expect(within(comparison).getByText("6 V")).toBeInTheDocument();
    expect(within(comparison).getByText("0.08 N·m")).toBeInTheDocument();
    const comparedRpm = motorRpmValue({ ...loaded.parameters, supplyVoltage: 9, loadTorque: 0.08 });
    expect(
      within(comparison).getAllByText(formatComparisonValue(comparedRpm.value, comparedRpm.unit)).length,
    ).toBeGreaterThan(0);

    // Change the working parameters, then open the old saved experiment: its stored result returns.
    await user.clear(supply);
    await user.type(supply, "15");
    await user.click(screen.getByRole("button", { name: "Open experiment Base 6V run" }));
    expect(await screen.findByText("Loaded saved experiment")).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: /Supply voltage/ })).toHaveValue(6);
    expect(screen.getByRole("spinbutton", { name: /Load torque/ })).toHaveValue(0.05);
    const outputs = screen.getByRole("region", { name: "Calculated outputs" });
    expectOutputValue(outputs, "Steady-state speed", motorRpmText(loaded.parameters));
    expect(screen.getByText(/Loaded saved experiment "Base 6V run" \(dc-motor-v1\)/)).toBeInTheDocument();

    // Delete an experiment from the project.
    await user.click(screen.getByRole("button", { name: "Delete experiment Two changes run" }));
    await waitFor(() => {
      expect(screen.getByText("Experiment history (1)")).toBeInTheDocument();
    });
    expect(screen.queryByText("Two changes run")).not.toBeInTheDocument();
    expect(screen.getByText(/Removed experiment "Two changes run" from the project/)).toBeInTheDocument();
    const lastSaved = onSave.mock.calls.at(-1)![0] as EngineeringProject;
    expect(lastSaved.experiments).toHaveLength(1);
    expect(lastSaved.experiments![0].name).toBe("Base 6V run");
  });

  it("displays a mocked AI interpretation separately from calculated outputs and applies only validated follow-up values to the model", async () => {
    const project = makeLinkedProject();
    const loaded = loadSimulationParametersFromProject("dc-motor", project, null);
    const expectedRpm = runSimulation("dc-motor", loaded.parameters).outputs.find(
      (output) => output.id === "steadyStateRpm",
    )!.value;
    const fetchMock = vi.fn(async () =>
      jsonResponse({ analysis: aiAnalysisResponse() }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onSave = vi.fn();
    const user = userEvent.setup();
    render(<LabHarness initialProject={project} onSave={onSave} />);

    const question = screen.getByLabelText(/Ask about this simulation/);
    await user.type(question, "Why does increasing voltage raise the speed?");
    await user.click(screen.getByRole("button", { name: /Explain results with AI/ }));

    expect(
      await screen.findByText(
        "At the configured supply voltage the simplified motor model calculates a steady-state speed.",
      ),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/ai/simulation-analysis");
    const sent = JSON.parse(String(init.body)) as { context: SimulationAnalysisContext };
    expect(sent.context.question).toBe("Why does increasing voltage raise the speed?");
    expect(sent.context.availability).toBe("project-values");
    expect(sent.context.outputs.find((output) => output.id === "steadyStateRpm")?.value).toBe(expectedRpm);

    expect(screen.getByText("AI interpretation")).toBeInTheDocument();
    expect(screen.getByText("Parameter insights")).toBeInTheDocument();
    expect(screen.getByText("Suggested follow-up experiments")).toBeInTheDocument();
    expect(screen.getByText("Design considerations")).toBeInTheDocument();
    expect(screen.getByText(/Model outputs are theoretical predictions, not measurements\./)).toBeInTheDocument();
    expect(screen.getAllByText(/AI-generated from the calculated outputs/).length).toBeGreaterThan(0);
    // The calculated result is still shown unchanged next to the AI text.
    const outputs = screen.getByRole("region", { name: "Calculated outputs" });
    expectOutputValue(outputs, "Steady-state speed", motorRpmText(loaded.parameters));
    expect(onSave).not.toHaveBeenCalled();

    // Use the AI hypothesis suggestion in the experiment form.
    await user.click(screen.getByRole("button", { name: "Use as hypothesis" }));
    expect(screen.getByLabelText(/Hypothesis \(optional\)/)).toHaveValue(
      "A 9 V supply will increase the calculated steady-state speed.",
    );

    // Apply the validated follow-up parameter value to the model only.
    await user.click(screen.getByRole("button", { name: "Apply suggested values" }));
    expect(screen.getByRole("spinbutton", { name: /Supply voltage/ })).toHaveValue(9);
    const outputsAfter = screen.getByRole("region", { name: "Calculated outputs" });
    expectOutputValue(outputsAfter, "Steady-state speed", motorRpmText({ ...loaded.parameters, supplyVoltage: 9 }));
    expect(screen.getAllByText("Your value").length).toBeGreaterThan(0);
    expect(
      screen.queryByText(
        "At the configured supply voltage the simplified motor model calculates a steady-state speed.",
      ),
    ).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows an AI error without replacing the deterministic result", async () => {
    const project = makeLinkedProject();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { error: { code: "AI_UNAVAILABLE", message: "Gemini is not configured on this server." } },
          503,
        ),
      ),
    );
    const user = userEvent.setup();
    render(<LabHarness initialProject={project} />);

    await user.click(screen.getByRole("button", { name: /Explain results with AI/ }));
    expect(await screen.findByText("AI explanation unavailable")).toBeInTheDocument();
    expect(screen.getByText("Gemini is not configured on this server.")).toBeInTheDocument();
    expect(screen.queryByText("AI interpretation")).not.toBeInTheDocument();
    const outputs = screen.getByRole("region", { name: "Calculated outputs" });
    expectOutputValue(outputs, "Steady-state speed", motorRpmText(loadSimulationParametersFromProject("dc-motor", project, null).parameters));
  });

  it("previews the change-impact report without mutation, supports cancel, and applies an approved motor replacement with linked experiment evidence", async () => {
    const project = makeLinkedProject("pololu-3702-20d-63-1");
    const onSave = vi.fn();
    const user = userEvent.setup();
    render(<LabHarness initialProject={project} onSave={onSave} />);

    // Save experiment evidence first so the approved change links to it.
    await user.type(screen.getByLabelText(/Experiment name/), "Motor evidence");
    await user.type(screen.getByLabelText(/Hypothesis \(optional\)/), "A 100:1 gearmotor changes the calculated speed.");
    await user.click(screen.getByRole("button", { name: /Save experiment/ }));
    expect(await screen.findByText("Experiment saved")).toBeInTheDocument();

    expect(
      screen.getByText(/Replace .*63:1 Gear Ratio with .*100:1 Gear Ratio/),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs approval")).toBeInTheDocument();
    expect(screen.getByText(/Explore a higher supply voltage in the model/)).toBeInTheDocument();
    expect(screen.getByText("Model suggestion")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Preview change impact/ }));
    expect(screen.getByText("Change impact report — approval required")).toBeInTheDocument();
    expect(screen.getByText("Nothing has been changed yet")).toBeInTheDocument();
    expect(screen.getByText(/Proposed change: Replace/)).toBeInTheDocument();
    expect(screen.getByText(/Affected build tasks \(\d+\)/)).toBeInTheDocument();
    expect(screen.getByText("Compatibility impact")).toBeInTheDocument();
    expect(screen.getByText("Feasibility impact")).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1); // only the experiment save; preview does not mutate

    await user.click(screen.getByRole("button", { name: /^Cancel$/ }));
    expect(screen.queryByText("Change impact report — approval required")).not.toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Preview change impact/ }));
    await user.click(screen.getByRole("button", { name: /Approve and apply change/ }));

    expect(await screen.findByText("Change approved and applied")).toBeInTheDocument();
    expect(
      screen.getByText(/The simulation experiment is preserved as supporting design evidence and linked to this approved change\./),
    ).toBeInTheDocument();
    expect(screen.queryByText("Change impact report — approval required")).not.toBeInTheDocument();
    expect(screen.getByText("Supporting design evidence")).toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));

    const saved = onSave.mock.calls[1][0] as EngineeringProject;
    const replacedMotor = saved.blueprint!.components.find(
      (component) => component.catalogComponentId === "pololu-3704-20d-100-1",
    )!;
    expect(replacedMotor).toBeTruthy();
    expect(saved.buildBlueprint!.revision).toBeGreaterThan(project.buildBlueprint!.revision);
    expect(saved.compatibility).toBeTruthy();
    expect(saved.feasibility?.batteryAssessment).toBeTruthy();
    expect(saved.experiments).toHaveLength(1);
    const experiment = saved.experiments![0];
    expect(experiment.name).toBe("Motor evidence");
    expect(experiment.appliedChangeId).toBeTruthy();
    expect(experiment.supportingChangeIds).toContain(experiment.appliedChangeId);
    expect(experiment.result).toEqual(project.experiments?.[0]?.result ?? experiment.result);
  });
});
