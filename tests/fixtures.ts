import type {
  AssistantProjectContext,
  AssistantResponse,
  BlueprintDraft,
  IdeaInterpretation,
} from "@/types/ai";
import type { EngineeringProject, ProjectConstraints, ProjectIdeaRequest } from "@/types/project";
import { normalizeBlueprintDraft } from "@/lib/engineering/components/normalize";
import { computeProjectFeasibility } from "@/lib/projects/workflow";

export const FIXED_TIME = "2026-12-27T12:00:00.000Z";

export const validInterpretation: IdeaInterpretation = {
  title: "Obstacle-aware distance sensing module",
  summary:
    "A small module that measures distance with an ultrasonic sensor, shows readings, and sounds a buzzer when an object is close. The student wants to understand sensor noise and threshold tuning.",
  primaryObjective:
    "Build and calibrate a distance-sensing module that reports readings on a display and activates a buzzer below a set distance.",
  discipline: "robotics-electronics",
  proposedSystem:
    "An ultrasonic sensor sends distance readings to a microcontroller. The microcontroller shows the value on a display and turns on a buzzer when the distance falls below a threshold.",
  mainSubsystems: [
    {
      name: "Sensing",
      description: "Ultrasonic distance sensor and its mounting.",
      function: "Measure the distance to the nearest object.",
    },
    {
      name: "Control and feedback",
      description: "Microcontroller, display, and buzzer.",
      function: "Process readings, show values, and trigger the alert.",
    },
  ],
  initialTechnicalChallenges: [
    "Ultrasonic readings can be noisy near soft or angled surfaces.",
    "The sensor and microcontroller must use compatible logic levels.",
  ],
  requiredInformation: [
    "Which microcontroller board the student can use.",
    "The distance range the project must measure.",
  ],
  safetyConsiderations: ["Low-voltage circuit only. Keep water away from electronics."],
  preliminaryComplexity: "low",
  realism: {
    assessment: "realistic",
    explanation:
      "The idea fits a beginner budget and timeline, and each subsystem can be tested separately.",
    suggestedModifications: [],
  },
  safetyAssessment: {
    status: "standard",
    guidance: "Use a low-voltage supply and keep the circuit dry.",
  },
};

export const validConstraints: ProjectConstraints = {
  discipline: "robotics-electronics",
  experienceLevel: "beginner",
  budget: 50,
  availableTools: ["Multimeter"],
  availableMaterials: ["Electrical tape"],
  availableTime: { hoursPerWeek: 4, weeks: 3, totalHours: 12 },
  desiredOutcome: "A calibrated distance alert module.",
};

export const validIdeaRequest: ProjectIdeaRequest = {
  ...validConstraints,
  idea: "I want to build a small distance-sensing module that shows readings and beeps when something gets close.",
};

export const validBlueprintDraft: BlueprintDraft = {
  objective:
    "Build and calibrate a distance-sensing module that shows readings and beeps below a set distance.",
  systemOverview:
    "An ultrasonic sensor measures distance. A microcontroller reads the sensor, prints values to a display, and switches on a buzzer below the threshold. All parts share a 5 V supply.",
  subsystems: [
    {
      id: "sub-sensing",
      name: "Sensing",
      description: "Ultrasonic sensor and its cable.",
      function: "Measure distance to the nearest object.",
      dependencies: [],
    },
    {
      id: "sub-feedback",
      name: "Feedback",
      description: "Microcontroller, display, and buzzer.",
      function: "Process readings, show values, and trigger the alert.",
      dependencies: ["sub-sensing"],
    },
  ],
  components: [
    {
      id: "comp-sensor",
      name: "Ultrasonic distance sensor",
      category: "sensors",
      quantity: 1,
      purpose: "Measure distance to objects.",
      estimatedCost: 4,
      specifications: ["3.3 V to 5 V compatible", "Measures about 2 cm to 200 cm"],
      compatibilityRequirements: ["5 V supply", "Logic level compatible with the microcontroller"],
      verificationStatus: "ai-estimated",
    },
    {
      id: "comp-mcu",
      name: "Microcontroller board",
      category: "electronics",
      quantity: 1,
      purpose: "Read the sensor and control the display and buzzer.",
      estimatedCost: 15,
      specifications: ["5 V logic", "At least 2 digital pins"],
      compatibilityRequirements: ["5 V USB power"],
      verificationStatus: "ai-estimated",
    },
    {
      id: "comp-wires",
      name: "Jumper wires",
      category: "electronics",
      quantity: 1,
      purpose: "Connect the components.",
      estimatedCost: null,
      specifications: [],
      compatibilityRequirements: [],
      verificationStatus: "unverified",
    },
  ],
  requiredTools: ["Multimeter", "Soldering iron"],
  requiredMaterials: ["Electrical tape"],
  requiredSkills: ["Reading a simple wiring diagram", "Basic programming"],
  stages: [
    {
      id: "stage-1",
      title: "Test the distance sensor",
      description: "Connect only the sensor and print readings to check how it behaves.",
      prerequisites: ["Basic programming"],
      requiredComponents: ["comp-sensor"],
      completionCriteria: ["Readings change when a hand moves closer and farther."],
      expectedResult: "Stable distance readings at three known distances.",
      estimatedDuration: "2-3 hours",
      estimatedDurationHours: 2.5,
    },
    {
      id: "stage-2",
      title: "Assemble the complete prototype",
      description: "Add the microcontroller, display, and buzzer, then set the alert threshold.",
      prerequisites: ["Test the distance sensor"],
      requiredComponents: ["comp-sensor", "comp-mcu", "comp-wires"],
      completionCriteria: ["The buzzer sounds below the set distance."],
      expectedResult: "A working distance alert prototype.",
      estimatedDuration: "4-6 hours",
      estimatedDurationHours: 5,
    },
  ],
  estimatedDifficulty: "low",
  technicalRisks: [
    {
      title: "Noisy sensor readings",
      description: "Ultrasonic readings may jump near soft or angled surfaces.",
      severity: "medium",
      mitigation: "Take several readings and use the median value.",
    },
  ],
  testingObjectives: [
    "Compare displayed readings with a ruler at 10 cm, 50 cm, and 100 cm.",
    "Check that the buzzer triggers consistently at the threshold distance.",
  ],
  safetyNotes: ["Use only a low-voltage supply and keep liquids away from the circuit."],
  safetyStatus: "standard",
  assumptions: ["The student has access to a computer for programming."],
  unverifiedItems: ["Exact sensor model and price are not verified."],
};

export const validAssistantResponse: AssistantResponse = {
  answer:
    "The ultrasonic sensor is needed because the microcontroller cannot measure distance on its own. It sends out a sound pulse and times the echo.",
  keyPoints: ["The sensor converts distance into an electrical signal.", "The readings are noisy, so test them first."],
  followUpQuestions: ["How do I test the sensor?"],
  safetyNotes: ["Use a low-voltage supply."],
};

export function makeProject(overrides: Partial<EngineeringProject> = {}): EngineeringProject {
  const blueprint = normalizeBlueprintDraft(validBlueprintDraft);
  const base: EngineeringProject = {
    id: "proj-1",
    title: validInterpretation.title,
    description: validInterpretation.summary,
    discipline: validInterpretation.discipline,
    originalIdea: validIdeaRequest.idea,
    objective: validInterpretation.primaryObjective,
    experienceLevel: "beginner",
    budget: 50,
    availableTools: ["Multimeter"],
    availableMaterials: ["Electrical tape"],
    availableTime: { hoursPerWeek: 4, weeks: 3, totalHours: 12 },
    desiredOutcome: validConstraints.desiredOutcome,
    complexity: blueprint.estimatedDifficulty,
    status: "blueprint-ready",
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
    interpretation: validInterpretation,
    blueprint,
    feasibility: null,
    assistantHistory: [],
  };
  const withProject = { ...base, ...overrides };
  return {
    ...withProject,
    feasibility: withProject.feasibility ?? computeProjectFeasibility(withProject, FIXED_TIME),
  };
}

export function makeAssistantContext(): AssistantProjectContext {
  const project = makeProject();
  return {
    projectId: project.id,
    title: project.title,
    discipline: project.discipline,
    experienceLevel: project.experienceLevel,
    summary: project.description,
    objective: project.objective,
    budget: project.budget,
    availableTimeHours: project.availableTime.totalHours,
    subsystems: (project.blueprint?.subsystems ?? []).map((s) => ({ name: s.name, function: s.function })),
    components: (project.blueprint?.components ?? []).map((c) => ({
      name: c.name,
      category: c.category,
      quantity: c.quantity,
      estimatedCost: c.estimatedCost,
      purpose: c.purpose,
      verificationStatus: c.verificationStatus,
      compatibilityRequirements: c.compatibilityRequirements,
    })),
    stages: (project.blueprint?.stages ?? []).map((s) => ({
      title: s.title,
      description: s.description,
      status: s.status,
      completionCriteria: s.completionCriteria,
      estimatedDurationHours: s.estimatedDurationHours,
      requiredComponentNames: [],
    })),
    safetyNotes: project.blueprint?.safetyNotes ?? [],
    unverifiedItems: project.blueprint?.unverifiedItems ?? [],
    feasibility: {
      overallStatus: project.feasibility!.overallAssessment.status,
      summary: project.feasibility!.overallAssessment.summary,
      recommendations: project.feasibility!.recommendations,
    },
    feasibilityInput: {
      components: project.blueprint!.components,
      availableBudget: project.budget,
      requiredTools: project.blueprint!.requiredTools,
      availableTools: project.availableTools,
      requiredMaterials: project.blueprint!.requiredMaterials,
      availableMaterials: project.availableMaterials,
      availableTimeHours: project.availableTime.totalHours,
      estimatedDurationHours: project.blueprint!.estimatedTotalHours,
      stagesWithoutTimeEstimate: 0,
      technicalRisks: project.blueprint!.technicalRisks,
    },
  };
}
