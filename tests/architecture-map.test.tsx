import { describe, expect, it } from "vitest";
import type { ComponentProps } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArchitectureMap } from "@/components/engineering/architecture-map";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { validBlueprintDraft } from "./fixtures";

function renderMap(overrides: Partial<ComponentProps<typeof ArchitectureMap>> = {}) {
  const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
  return render(
    <ArchitectureMap
      title="Obstacle-aware distance sensing module"
      subsystems={blueprint.subsystems}
      dependencies={blueprint.dependencyDetails ?? []}
      components={blueprint.components}
      {...overrides}
    />,
  );
}

describe("ArchitectureMap", () => {
  it("draws subsystems, selects details, and explains dependency failure effects", async () => {
    const user = userEvent.setup();
    renderMap();

    expect(
      screen.getByRole("img", { name: "System architecture diagram for Obstacle-aware distance sensing module" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 subsystems")).toBeInTheDocument();
    expect(screen.getByText("1 dependency links")).toBeInTheDocument();

    const sensingNode = screen.getByRole("button", { name: /Sensing subsystem, expanded/i });
    const feedbackNode = screen.getByRole("button", { name: /Feedback subsystem, expanded/i });
    expect(sensingNode).toHaveAttribute("aria-expanded", "true");
    expect(feedbackNode).toHaveAttribute("aria-expanded", "true");
    expect(sensingNode).toHaveAttribute("aria-pressed", "true");

    // The first subsystem is selected by default and its details are inspected.
    let details = screen.getByRole("region", { name: /Sensing subsystem details/i });
    expect(
      within(details).getByText(/Turn distance into an electrical signal/i),
    ).toBeInTheDocument();
    expect(within(details).getByText("Emit and receive ultrasonic pulses")).toBeInTheDocument();
    expect(within(details).getByText("Ultrasonic distance sensor")).toBeInTheDocument();

    // Selecting another subsystem shows its functions, components, and incoming dependency explanation.
    await user.click(feedbackNode);
    expect(feedbackNode).toHaveAttribute("aria-pressed", "true");
    details = screen.getByRole("region", { name: /Feedback subsystem details/i });
    expect(
      within(details).getByText(/Process sensor readings and give the student/i),
    ).toBeInTheDocument();
    expect(within(details).getByText("Microcontroller board")).toBeInTheDocument();
    expect(
      within(details).getByText(/Distance measurements from the sensing subsystem feed/i),
    ).toBeInTheDocument();
    expect(
      within(details).getByText(/Without valid distance readings, the feedback subsystem cannot/i),
    ).toBeInTheDocument();
    expect(
      within(details).getByText(/Triggering the buzzer consistently at the set distance/i),
    ).toBeInTheDocument();

    // The dependency map lists what breaks if a dependency is unavailable.
    const dependencyHeading = screen.getByRole("heading", {
      name: "What depends on what, and what breaks if it is missing",
    });
    expect(dependencyHeading).toBeInTheDocument();
    expect(
      screen.getAllByText(/Without valid distance readings, the feedback subsystem cannot/i).length,
    ).toBeGreaterThan(1);
  });

  it("collapses and expands individual subsystems and all subsystems together", async () => {
    const user = userEvent.setup();
    renderMap();

    const feedbackChevron = screen.getByRole("button", {
      name: "Collapse Feedback subsystem",
    });
    await user.click(feedbackChevron);

    expect(
      screen.getByRole("button", { name: /Feedback subsystem, collapsed/i }),
    ).toHaveAttribute("aria-expanded", "false");
    // Collapsed node hides its function summary text.
    expect(
      screen.queryByText("Process readings, show values, and trigger the alert."),
    ).not.toBeInTheDocument();

    // Selecting the collapsed node expands it again so its function can be read.
    await user.click(screen.getByRole("button", { name: /Feedback subsystem, collapsed/i }));
    expect(
      screen.getByRole("button", { name: /Feedback subsystem, expanded/i }),
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(
      screen.getByRole("button", { name: /Sensing subsystem, collapsed/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Feedback subsystem, collapsed/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand all" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Expand all" }));
    expect(
      screen.getByRole("button", { name: /Sensing subsystem, expanded/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Feedback subsystem, expanded/i }),
    ).toBeInTheDocument();
  });

  it("supports keyboard selection and falls back when explained dependencies are missing", () => {
    renderMap({ dependencies: [] });

    const sensingNode = screen.getByRole("button", { name: /Sensing subsystem, expanded/i });
    fireEvent.keyDown(sensingNode, { key: "Enter" });
    expect(sensingNode).toHaveAttribute("aria-pressed", "true");

    const feedbackNode = screen.getByRole("button", { name: /Feedback subsystem, expanded/i });
    fireEvent.keyDown(feedbackNode, { key: " " });
    expect(feedbackNode).toHaveAttribute("aria-pressed", "true");

    // Fallback dependency explanation is generated from subsystem names.
    expect(screen.getByText("1 dependency links")).toBeInTheDocument();
    expect(
      screen.getAllByText(/Feedback depends on Sensing\./i).length,
    ).toBeGreaterThan(0);

    // Chevron keyboard toggle.
    const collapseChevron = screen.getByRole("button", { name: "Collapse Feedback subsystem" });
    fireEvent.keyDown(collapseChevron, { key: "Enter" });
    expect(
      screen.getByRole("button", { name: /Feedback subsystem, collapsed/i }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when there are no subsystems", () => {
    render(
      <ArchitectureMap
        title="Empty project"
        subsystems={[]}
        dependencies={[]}
        components={[]}
      />,
    );
    expect(screen.getByText("No subsystems are listed yet.")).toBeInTheDocument();
  });
});
