import type {
  AlternativesDraft,
  AssistantProjectContext,
  AssistantResponse,
  BlueprintDraft,
  ClarifyingQuestionsResult,
  IdeaInterpretation,
} from "@/types/ai";
import type { EngineeringAnalysis } from "@/types/engineering";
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
      purpose: "Turn distance into an electrical signal the controller can read.",
      description: "Ultrasonic sensor and its cable.",
      function: "Measure distance to the nearest object.",
      requiredFunctions: ["Emit and receive ultrasonic pulses", "Report distance values to the controller"],
      associatedComponents: ["comp-sensor", "comp-wires"],
      dependencies: [],
      majorChallenges: ["Ultrasonic readings can be noisy near soft or angled surfaces."],
      completionCriteria: ["Readings change reliably as a hand moves closer and farther."],
    },
    {
      id: "sub-feedback",
      name: "Feedback",
      purpose: "Process sensor readings and give the student a visible and audible result.",
      description: "Microcontroller, display, and buzzer.",
      function: "Process readings, show values, and trigger the alert.",
      requiredFunctions: ["Read sensor values", "Show distance on a display", "Sound a buzzer below the threshold"],
      associatedComponents: ["comp-mcu"],
      dependencies: ["sub-sensing"],
      majorChallenges: ["Triggering the buzzer consistently at the set distance."],
      completionCriteria: ["The display shows distance and the buzzer sounds below the threshold."],
    },
  ],
  components: [
    {
      id: "comp-sensor",
      name: "Ultrasonic distance sensor",
      category: "sensors",
      quantity: 1,
      purpose: "Measure distance to objects.",
      whyNeeded: "The microcontroller cannot measure distance without a sensor.",
      subsystem: "sub-sensing",
      estimatedCost: 4,
      costBasis: "Typical low-cost educational sensor module price range; not a quote.",
      specifications: ["3.3 V to 5 V compatible", "Measures about 2 cm to 200 cm"],
      compatibilityRequirements: ["5 V supply", "Logic level compatible with the microcontroller"],
      supportingComponents: ["Jumper wires"],
      verificationStatus: "ai-estimated",
    },
    {
      id: "comp-mcu",
      name: "Microcontroller board",
      category: "electronics",
      quantity: 1,
      purpose: "Read the sensor and control the display and buzzer.",
      whyNeeded: "It runs the distance logic and drives the display and buzzer.",
      subsystem: "sub-feedback",
      estimatedCost: 15,
      costBasis: "Rough price for a common beginner board; not a quote.",
      specifications: ["5 V logic", "At least 2 digital pins"],
      compatibilityRequirements: ["5 V USB power"],
      supportingComponents: ["USB cable"],
      verificationStatus: "ai-estimated",
    },
    {
      id: "comp-wires",
      name: "Jumper wires",
      category: "electronics",
      quantity: 1,
      purpose: "Connect the components.",
      whyNeeded: "The sensor and board must be wired together.",
      subsystem: "sub-sensing",
      estimatedCost: null,
      costBasis: null,
      specifications: [],
      compatibilityRequirements: [],
      supportingComponents: [],
      verificationStatus: "unverified",
    },
  ],
  dependencyDetails: [
    {
      subsystem: "sub-feedback",
      dependsOn: "sub-sensing",
      description: "Distance measurements from the sensing subsystem feed the control logic.",
      ifUnavailable: "Without valid distance readings, the feedback subsystem cannot show values or trigger the buzzer.",
    },
  ],
  requiredTools: ["Multimeter", "Soldering iron"],
  requiredMaterials: ["Electrical tape"],
  requiredSoftware: [],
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
      phase: "testing",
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
      phase: "integration",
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

export const validClarificationResult: ClarifyingQuestionsResult = {
  needsClarification: true,
  summary: "The idea is clear about distance sensing but does not say what the module should do when an object is close.",
  questions: [
    {
      id: "alert-behavior",
      question: "What should the module do when an object is close?",
      whyItMatters: "The answer decides whether the design needs a buzzer, a display, or both.",
      required: true,
      hint: "For example: show the distance and beep below 30 cm.",
    },
    {
      id: "distance-range",
      question: "What distance range do you need to measure?",
      whyItMatters: "The range affects which sensor is suitable and how readings should be calibrated.",
      required: false,
      hint: "For example: 5 cm to 100 cm.",
    },
  ],
};

export const validEngineeringAnalysis: EngineeringAnalysis = {
  requirements: {
    problemStatement:
      "A student needs a low-cost way to measure distance and get a clear alert when an object comes too close.",
    objective:
      "Build and calibrate a distance-sensing module that reports readings and activates a buzzer below a set distance.",
    expectedCapabilities: [
      "Measure distance in front of the sensor",
      "Show distance readings on a display",
      "Sound a buzzer below a set threshold",
    ],
    operatingEnvironment: "A dry indoor desk or classroom table, powered by a low-voltage supply.",
    performanceRequirements: [
      "Reliable readings across the student's chosen distance range",
      "Buzzer triggers below the chosen threshold",
    ],
    knownConstraints: [
      "Budget of USD 50",
      "12 hours available over 3 weeks",
      "Beginner experience with a multimeter and electrical tape only",
    ],
    technicalUncertainties: [
      "Actual sensor accuracy and noise near soft or angled surfaces",
      "Exact threshold distance that gives reliable alerts",
    ],
    items: [
      {
        id: "req-objective",
        text: "Build a calibrated distance-sensing module with a display and buzzer alert.",
        source: "student",
      },
      {
        id: "req-budget",
        text: "Keep the total cost within the USD 50 budget.",
        source: "student",
      },
      {
        id: "req-range",
        text: "The module will measure distances from about 10 cm to 100 cm.",
        source: "assumption",
      },
      {
        id: "req-threshold",
        text: "The exact alarm threshold distance still needs to be chosen.",
        source: "needs-clarification",
      },
    ],
  },
  disciplines: [
    {
      discipline: "robotics-electronics",
      role: "Sensor integration, circuit wiring, and microcontroller control",
      whyRelevant:
        "The module depends on an ultrasonic sensor, a microcontroller, and a buzzer working together on a low-voltage circuit.",
    },
    {
      discipline: "mechanical",
      role: "Sensor mounting and enclosure",
      whyRelevant:
        "The ultrasonic sensor must face the target squarely and stay at a stable height for readings to be consistent.",
    },
  ],
  challenges: [
    {
      id: "challenge-noise",
      title: "Noisy distance readings",
      description:
        "Ultrasonic sensors can report jumping values when the target is soft, angled, or moving, so raw readings may be unreliable.",
      whyItMatters: "Unstable readings would make the buzzer trigger at the wrong time.",
      subsystem: "Sensing",
      whatToLearn: ["Averaging repeated readings", "Testing how surfaces affect readings"],
      approaches: ["Take several readings and use the median value", "Test at three fixed distances with a ruler"],
    },
    {
      id: "challenge-threshold",
      title: "Reliable alert threshold",
      description:
        "Choosing and calibrating the distance at which the buzzer turns on requires repeatable test measurements.",
      whyItMatters: "A threshold that is too high or too low makes the alert unreliable.",
      subsystem: "Feedback",
      whatToLearn: ["Simple calibration", "Recording test measurements"],
      approaches: ["Measure the actual trigger distance at several trials", "Adjust the threshold in code after each test"],
    },
  ],
  assumptions: [
    "The module will be used indoors on a desk at low voltage.",
    "The student can use a computer to program the microcontroller.",
  ],
  missingInformation: ["The preferred alarm threshold distance."],
};

const simplifiedDistanceAlternative: AlternativesDraft["alternatives"][number] = {
      id: "simplified-distance-alert",
      name: "Simplified distance alert",
      summary:
        "Keeps the distance-sensing goal but uses a basic single-sensor alert without a display.",
      changes: ["Remove the display from the first version", "Use one sensor and a buzzer only"],
      remainsSame: ["Ultrasonic distance sensing", "Buzzer alert below a threshold"],
      capabilitiesLost: ["Displaying the live distance value"],
      capabilitiesPreserved: ["Calibrating a sensor", "Triggering an alert at a set distance"],
      fitsConstraintsBecause: ["Fewer components lowers the cost", "Simpler wiring fits a beginner"],
      newComponents: ["Buzzer"],
      newSkills: ["Basic threshold programming"],
      evolutionPath: "Add a display later after the sensor and buzzer work reliably.",
      blueprint: {
        ...structuredClone(validBlueprintDraft),
        objective:
          "Build a simple distance alert that sounds a buzzer when an object is closer than a set distance.",
        systemOverview:
          "An ultrasonic sensor measures distance. A microcontroller reads the sensor and turns on a buzzer when an object is closer than the threshold. The parts share a 5 V supply.",
        subsystems: [
          {
            id: "sub-sensing",
            name: "Sensing",
            purpose: "Measure the distance to the nearest object.",
            description: "Ultrasonic sensor and jumper wires.",
            function: "Measure distance to the nearest object.",
            requiredFunctions: ["Measure distance", "Send readings to the controller"],
            associatedComponents: ["comp-sensor"],
            dependencies: [],
            majorChallenges: ["Noisy readings on soft surfaces"],
            completionCriteria: ["Readings change as a hand moves closer."],
          },
          {
            id: "sub-alert",
            name: "Alert",
            purpose: "Trigger a buzzer when the object is too close.",
            description: "Microcontroller and buzzer.",
            function: "Read the sensor and sound a buzzer below the threshold.",
            requiredFunctions: ["Read sensor values", "Drive the buzzer"],
            associatedComponents: ["comp-mcu", "comp-buzzer"],
            dependencies: ["sub-sensing"],
            majorChallenges: ["Setting a reliable threshold"],
            completionCriteria: ["The buzzer sounds below the set distance."],
          },
        ],
        components: [
          validBlueprintDraft.components[0],
          validBlueprintDraft.components[1],
          {
            id: "comp-buzzer",
            name: "Piezo buzzer",
            category: "actuators",
            quantity: 1,
            purpose: "Sound an audible alert.",
            whyNeeded: "The student needs an audible warning below the threshold.",
            subsystem: "sub-alert",
            estimatedCost: 2,
            costBasis: "Typical low-cost buzzer module price range.",
            specifications: ["3 V to 5 V compatible"],
            compatibilityRequirements: ["Matches the microcontroller logic voltage"],
            supportingComponents: ["Jumper wires"],
            verificationStatus: "ai-estimated",
          },
        ],
        dependencyDetails: [
          {
            subsystem: "sub-alert",
            dependsOn: "sub-sensing",
            description: "Distance readings from the sensor feed the alert logic.",
            ifUnavailable: "Without distance readings, the alert subsystem cannot trigger the buzzer.",
          },
        ],
        requiredTools: ["Multimeter"],
        requiredMaterials: ["Electrical tape"],
        requiredSoftware: [],
        requiredSkills: ["Reading a simple wiring diagram", "Basic programming"],
        stages: validBlueprintDraft.stages,
      },
};

export const validAlternativeDraft: AlternativesDraft = {
  alternatives: [
    simplifiedDistanceAlternative,
    {
      ...structuredClone(simplifiedDistanceAlternative),
      id: "sensor-only-distance-probe",
      name: "Sensor-only distance probe",
      summary:
        "Keeps ultrasonic distance sensing and calibration but removes the buzzer and display. The student prints readings over serial and logs measurements.",
      changes: ["Remove the buzzer and display", "Read distance values over a serial connection"],
      remainsSame: ["Ultrasonic distance sensing", "Calibration practice against known distances"],
      capabilitiesLost: ["Audible buzzer alert below a threshold", "Displaying the live distance value"],
      capabilitiesPreserved: ["Measuring distance with a sensor", "Testing sensor noise and calibration"],
      fitsConstraintsBecause: [
        "Fewer parts and simpler code fit a tight budget",
        "Focuses on one skill at a time for a beginner",
      ],
      newComponents: ["USB cable for serial output"],
      newSkills: ["Reading serial monitor output"],
      evolutionPath:
        "Add a buzzer, then a display, after the sensor readings are stable and calibrated.",
    },
  ],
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
    projectMode: "individual",
    availableSoftware: [],
    possessedSkills: [],
    clarifications: [],
    engineeringAnalysis: validEngineeringAnalysis,
    alternatives: [],
    originalBlueprint: null,
    selectedAlternative: null,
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
