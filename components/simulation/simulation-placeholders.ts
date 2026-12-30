export interface SimulationPlaceholders {
  experimentName: string;
  hypothesis: string;
  aiQuestion: string;
}

const DEFAULT_PLACEHOLDERS: SimulationPlaceholders = {
  experimentName: "Example: Higher supply voltage",
  hypothesis:
    "Example: Increasing the supply voltage will increase the motor's steady-state rotational speed.",
  aiQuestion: "Example: Why does the motor slow down when I increase the load?",
};

const PLACEHOLDERS_BY_SIMULATION: Record<string, SimulationPlaceholders> = {
  "dc-motor": DEFAULT_PLACEHOLDERS,
  "dc-circuit": {
    experimentName: "Example: Add a series resistor",
    hypothesis: "Example: Adding series resistance will reduce the circuit current.",
    aiQuestion: "Example: Why does the current drop when I add resistance in series?",
  },
  "rover-movement": {
    experimentName: "Example: Wider obstacle spacing",
    hypothesis:
      "Example: A larger gap between obstacles will let the rover finish the course faster.",
    aiQuestion: "Example: Why does the rover slow down near the target?",
  },
  "battery-life": {
    experimentName: "Example: Lower average load",
    hypothesis:
      "Example: Reducing the average load current will extend the estimated runtime.",
    aiQuestion: "Example: Why does runtime fall faster when I add a second motor?",
  },
  projectile: {
    experimentName: "Example: Launch at 10° instead of 15°",
    hypothesis:
      "Example: A shallower launch angle will shorten the flight but still give a long horizontal glide.",
    aiQuestion: "Example: Why does the range drop when I launch the glider too steeply?",
  },
};

/** Model-specific examples for blank experiment and AI fields. */
export function getSimulationPlaceholders(simulationId: string): SimulationPlaceholders {
  return PLACEHOLDERS_BY_SIMULATION[simulationId] ?? DEFAULT_PLACEHOLDERS;
}
