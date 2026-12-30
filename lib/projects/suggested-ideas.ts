import type {
  ComplexityLevel,
  EngineeringDiscipline,
  ExperienceLevel,
} from "@/types/engineering";

export interface SuggestedIdea {
  id: string;
  title: string;
  summary: string;
  discipline: EngineeringDiscipline;
  complexity: ComplexityLevel;
  /** Suggested starting budget in USD. Rough guidance only. */
  suggestedBudget: number;
  /** Suggested time commitment text. */
  suggestedTime: string;
  suggestedHoursPerWeek: number;
  suggestedWeeks: number;
  experienceLevel: ExperienceLevel;
  skills: string[];
  software: string[];
  /** Text used to prefill the project idea field. */
  ideaPrompt: string;
  desiredOutcome: string;
  tools: string[];
  materials: string[];
}

export const SUGGESTED_IDEAS: SuggestedIdea[] = [
  {
    id: "sensor-line-follower",
    title: "Sensor-guided line-following robot",
    summary:
      "Build a small wheeled robot that follows a dark line, then tune its sensors and control response.",
    discipline: "robotics-electronics",
    complexity: "moderate",
    suggestedBudget: 45,
    suggestedTime: "8 to 12 hours over 2 to 3 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "intermediate",
    skills: ["Basic circuits", "Microcontroller programming", "Simple debugging"],
    software: ["Arduino IDE"],
    ideaPrompt:
      "I want to build a small two-wheeled robot that follows a black line on white paper using two reflectance sensors. I want to understand how sensor readings change with distance from the line, tune the control code, and measure how fast and reliably it can follow a track with curves.",
    desiredOutcome:
      "A working robot that completes a simple curved track reliably and a short report of its sensor readings.",
    tools: ["Soldering iron", "Multimeter", "Screwdriver set", "Computer"],
    materials: ["Electrical tape", "White poster board", "Jumper wires", "Battery holder"],
  },
  {
    id: "plant-watering-monitor",
    title: "Soil-moisture plant watering monitor",
    summary:
      "Measure soil moisture, log readings, and turn a small pump or indicator on when the soil gets dry.",
    discipline: "robotics-electronics",
    complexity: "low",
    suggestedBudget: 35,
    suggestedTime: "5 to 8 hours over 1 to 2 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "beginner",
    skills: ["Basic circuits", "Sensor calibration", "Simple programming"],
    software: ["Arduino IDE"],
    ideaPrompt:
      "I want to build a low-cost device that measures soil moisture for a houseplant, shows the reading, and turns on a small water pump when the soil is too dry. I want to test the sensor in dry, damp, and wet soil and tune the threshold so it does not overwater the plant.",
    desiredOutcome: "A reliable moisture-triggered watering prototype with calibrated sensor thresholds.",
    tools: ["Multimeter", "Small screwdriver", "Computer"],
    materials: ["Plastic tubing", "Water container", "Tape", "Small plant pot"],
  },
  {
    id: "adjustable-glider",
    title: "Adjustable-center-of-gravity glider",
    summary:
      "Design and test a simple foam-board glider and study how the center of gravity and control surfaces change flight.",
    discipline: "aerospace",
    complexity: "moderate",
    suggestedBudget: 25,
    suggestedTime: "6 to 10 hours over 2 weeks",
    suggestedHoursPerWeek: 3,
    suggestedWeeks: 2,
    experienceLevel: "beginner",
    skills: ["Measuring and cutting accurately", "Basic physics of flight", "Recording test data"],
    software: ["Spreadsheet software"],
    ideaPrompt:
      "I want to design and build a simple foam-board glider with an adjustable weight position and movable elevator. I want to test how the center of gravity and elevator angle change glide distance and stability, and record results from repeated hand launches in a safe open area.",
    desiredOutcome:
      "A repeatable glide-test setup and data showing how weight position affects stable flight.",
    tools: ["Utility knife", "Ruler", "Balance scale", "Tape measure"],
    materials: ["Foam board", "Wooden skewers", "Hot glue sticks", "Modeling clay", "Coins for weights"],
  },
  {
    id: "descent-data-logger",
    title: "Small descent data logger",
    summary:
      "Build a lightweight payload that records motion and environmental data during a slow descent under a small parachute.",
    discipline: "aerospace",
    complexity: "high",
    suggestedBudget: 50,
    suggestedTime: "10 to 15 hours over 3 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 3,
    experienceLevel: "advanced",
    skills: ["Programming", "Data logging", "Careful assembly"],
    software: ["Arduino IDE", "Spreadsheet software"],
    ideaPrompt:
      "I want to build a small, lightweight data logger that records acceleration, height estimate, and temperature during a slow descent under a small parachute launched from a safe height. I want to compare the recorded descent data with my predictions and look for problems in the parachute or payload.",
    desiredOutcome:
      "A reusable data logger with at least three successful descent records and a short analysis.",
    tools: ["Computer", "Soldering iron", "Hot glue gun", "Scissors"],
    materials: ["Foam padding", "Thin string", "Trash bag plastic for parachute", "Small cardboard tube"],
  },
  {
    id: "gearbox-test-rig",
    title: "Hand-cranked gearbox test rig",
    summary:
      "Build a tabletop gear train that lifts a small load, then measure the trade-off between speed and lifting force.",
    discipline: "mechanical",
    complexity: "moderate",
    suggestedBudget: 30,
    suggestedTime: "7 to 10 hours over 2 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "intermediate",
    skills: ["Accurate measurement", "Using hand tools", "Basic torque and gear ratios"],
    software: ["Spreadsheet software"],
    ideaPrompt:
      "I want to build a hand-cranked gearbox test rig that lifts a small weight with different gear combinations. I want to measure how many turns are needed, how long the lift takes, and how the gear ratio changes the force needed, then compare the measurements with calculated gear ratios.",
    desiredOutcome:
      "A working gearbox rig and measured data confirming the speed-force trade-off of at least two gear ratios.",
    tools: ["Ruler", "Drill or awl", "Wrench set", "Stopwatch"],
    materials: ["Wooden board", "Wooden dowels", "Thin cord", "Plastic gears", "Small weights"],
  },
  {
    id: "bicycle-water-pump",
    title: "Small screw pump demonstration rig",
    summary:
      "Build a simple hand-cranked screw pump and measure how rotation speed and tilt angle affect water flow.",
    discipline: "mechanical",
    complexity: "moderate",
    suggestedBudget: 30,
    suggestedTime: "7 to 10 hours over 2 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "intermediate",
    skills: ["Assembly", "Flow measurement", "Recording data"],
    software: ["Spreadsheet software"],
    ideaPrompt:
      "I want to build a small tabletop hand-cranked screw pump that lifts water from one container to another. I want to test how the tilt angle and rotation speed affect flow rate, and record the data to find the most effective setup.",
    desiredOutcome: "A working pump rig and a flow-rate table for different angles and speeds.",
    tools: ["Hand saw", "Ruler", "Stopwatch", "Measuring cup"],
    materials: ["Clear plastic tube", "Wooden strips", "Flexible plastic sheet", "Bucket", "Tape"],
  },
  {
    id: "air-quality-monitor",
    title: "Low-cost classroom air quality monitor",
    summary:
      "Build a monitor that logs temperature, humidity, and particulate readings, then compare indoor and outdoor air.",
    discipline: "environmental",
    complexity: "moderate",
    suggestedBudget: 45,
    suggestedTime: "6 to 10 hours over 2 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "intermediate",
    skills: ["Sensor basics", "Data logging", "Careful record keeping"],
    software: ["Arduino IDE", "Spreadsheet software"],
    ideaPrompt:
      "I want to build a low-cost air quality monitor that logs temperature, humidity, and dust particulate readings. I want to compare readings in different locations such as a classroom, hallway, and outdoors, and look for patterns over time.",
    desiredOutcome:
      "A working logger and a comparison of air readings across at least three locations.",
    tools: ["Computer", "Small screwdriver", "Tape measure"],
    materials: ["Project enclosure", "USB cable", "Velcro tape", "Label tape"],
  },
  {
    id: "rainwater-filter-test",
    title: "Rainwater filter test rig",
    summary:
      "Build a small layered filter test rig and compare how different filter materials affect water clarity and flow rate.",
    discipline: "environmental",
    complexity: "low",
    suggestedBudget: 25,
    suggestedTime: "5 to 8 hours over 1 to 2 weeks",
    suggestedHoursPerWeek: 4,
    suggestedWeeks: 2,
    experienceLevel: "beginner",
    skills: ["Careful measuring", "Basic experimental method", "Safety and hygiene"],
    software: ["Spreadsheet software"],
    ideaPrompt:
      "I want to build a small gravity-fed filter test rig using layers of sand, gravel, and cloth. I want to compare how different layer thicknesses affect water clarity and flow rate using safe, non-drinking test water. I will not treat the output as drinking water.",
    desiredOutcome:
      "A repeatable test rig and a comparison table of flow rate and clarity for three filter setups.",
    tools: ["Scissors", "Ruler", "Stopwatch", "Measuring jug"],
    materials: ["Plastic bottles", "Washed sand", "Small gravel", "Cloth", "Cups for samples"],
  },
];

export function getSuggestedIdeas(discipline?: EngineeringDiscipline): SuggestedIdea[] {
  if (!discipline) return SUGGESTED_IDEAS;
  return SUGGESTED_IDEAS.filter((idea) => idea.discipline === discipline);
}

export function getSuggestedIdea(id: string): SuggestedIdea | null {
  return SUGGESTED_IDEAS.find((idea) => idea.id === id) ?? null;
}

/** Link to the new project wizard prefilled with a suggested idea. */
export function buildIdeaPrefillHref(idea: SuggestedIdea): string {
  const params = new URLSearchParams();
  params.set("preset", idea.id);
  params.set("name", idea.title);
  params.set("idea", idea.ideaPrompt);
  params.set("discipline", idea.discipline);
  params.set("outcome", idea.desiredOutcome);
  params.set("mode", "individual");
  params.set("experience", idea.experienceLevel);
  params.set("budget", String(idea.suggestedBudget));
  params.set("hours", String(idea.suggestedHoursPerWeek));
  params.set("weeks", String(idea.suggestedWeeks));
  params.set("tools", idea.tools.join(", "));
  params.set("materials", idea.materials.join(", "));
  params.set("software", idea.software.join(", "));
  params.set("skills", idea.skills.join(", "));
  return `/projects/new?${params.toString()}`;
}
