import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const nullableText = (max: number) => z.string().trim().max(max).nullable();

const measurementContextSchema = z.object({
  id: text(120),
  name: text(160),
  value: z.number().finite(),
  unit: text(40),
  kind: text(60),
  mode: text(40),
  conditions: z.string().trim().max(800),
  method: z.string().trim().max(300),
  instrument: z.string().trim().max(300),
  valueKind: text(40),
  timestamp: text(80),
});

const testContextSchema = z.object({
  id: text(120),
  name: text(200),
  objective: text(1000),
  hypothesis: z.string().trim().max(1000),
  subsystemName: nullableText(160),
  procedure: z.array(text(700)).min(1).max(25),
  conditions: z.string().trim().max(800),
  independentVariables: z.array(text(160)).max(20),
  dependentVariables: z.array(text(160)).max(20),
  controlledVariables: z.array(text(160)).max(20),
  expectedResults: text(1000),
  actualResults: z.string().trim().max(2000),
  resultStatus: nullableText(60),
  conclusions: z.string().trim().max(1200),
  nextSteps: z.string().trim().max(1000),
  measurements: z.array(measurementContextSchema).max(20),
});

export const buildAssistantContextSchema = z.object({
  kind: z.enum(["task-guidance", "issue-diagnosis", "discrepancy", "test-review"]),
  question: nullableText(1000),
  project: z.object({
    title: text(200),
    discipline: z.enum(["robotics-electronics", "aerospace", "mechanical", "environmental"]),
    experienceLevel: z.enum(["beginner", "intermediate", "advanced"]),
    objective: text(1600),
    safetyStatus: z.enum(["standard", "supervision-advised", "restricted"]),
    safetyNotes: z.array(text(500)).max(20),
    subsystems: z
      .array(
        z.object({
          name: text(160),
          function: text(800),
          componentNames: z.array(text(200)).max(30),
          dependencies: z.array(text(200)).max(30),
        }),
      )
      .max(20),
    components: z
      .array(
        z.object({
          name: text(200),
          catalogComponentId: nullableText(120),
          category: text(80),
          verificationStatus: text(80),
          subsystemName: nullableText(160),
          role: text(120),
          purpose: text(800),
          specificationNotes: z.array(text(500)).max(15),
          compatibilitySummary: nullableText(500),
          missingInformation: z.array(text(500)).max(15),
        }),
      )
      .max(40),
    compatibility: z
      .object({
        status: text(60),
        summaryText: text(1200),
        issues: z
          .array(
            z.object({
              title: text(200),
              status: text(60),
              summary: text(1000),
              nextSteps: z.array(text(400)).max(10),
            }),
          )
          .max(20),
      })
      .nullable(),
    feasibility: z.object({ overallStatus: text(60), summary: text(1200) }).nullable(),
    currentStage: z
      .object({
        title: text(200),
        status: text(60),
        completedTasks: z.number().int().min(0),
        totalTasks: z.number().int().min(0),
      })
      .nullable(),
    completedTaskTitles: z.array(text(200)).max(100),
    readyTaskTitles: z.array(text(200)).max(50),
    blockedTaskTitles: z.array(text(200)).max(50),
    openIssues: z
      .array(z.object({ title: text(200), severity: text(40), status: text(40) }))
      .max(30),
    recentMeasurements: z.array(measurementContextSchema).max(12),
    recentSimulationResults: z
      .array(
        z.object({
          experimentName: text(200),
          simulationName: text(200),
          modelVersion: text(80),
          outputs: z.array(z.object({ label: text(160), value: text(80), unit: text(40) })).max(30),
          assumptions: z.array(text(500)).max(20),
          limitations: z.array(text(500)).max(20),
        }),
      )
      .max(4),
    recentTests: z
      .array(
        z.object({
          name: text(200),
          status: text(60),
          resultStatus: nullableText(60),
          conclusions: z.string().trim().max(1000),
        }),
      )
      .max(4),
    recentBuildLogs: z
      .array(
        z.object({
          workPerformed: text(1200),
          observations: z.string().trim().max(1000),
          occurredAt: text(80),
        }),
      )
      .max(4),
  }),
  task: z
    .object({
      id: text(120),
      title: text(200),
      purpose: text(1000),
      subsystemName: nullableText(160),
      requiredComponentNames: z.array(text(200)).max(30),
      prerequisiteTitles: z.array(text(200)).max(30),
      instructions: z.array(text(700)).min(1).max(30),
      expectedResult: text(1000),
      completionCriteria: z.array(text(500)).max(20),
      verification: z.object({
        procedure: z.array(text(700)).max(20),
        expectedObservation: text(600),
        failureConditions: z.array(text(600)).max(20),
        troubleshooting: z.array(text(600)).max(20),
      }),
      commonProblems: z.array(text(600)).max(20),
      safetyConsiderations: z.array(text(500)).max(20),
      documentationBasis: text(500),
      missingInformation: z.array(text(500)).max(20),
    })
    .nullable(),
  issue: z
    .object({
      id: text(120),
      title: text(200),
      description: text(1600),
      severity: text(40),
      status: text(40),
      taskTitle: nullableText(200),
      componentName: nullableText(200),
      subsystemName: nullableText(160),
      evidence: z.string().trim().max(1200),
      possibleCauses: z.array(text(400)).max(12),
      attempts: z.array(z.object({ text: text(900), outcome: z.string().trim().max(900) })).max(20),
      relatedMeasurements: z.array(measurementContextSchema).max(12),
    })
    .nullable(),
  comparison: z
    .object({
      simulationName: text(200),
      conditionsEquivalent: text(40),
      conditionNotes: z.string().trim().max(1200),
      measurements: z.array(measurementContextSchema).max(20),
      entries: z
        .array(
          z.object({
            experimentName: text(200),
            measurementName: text(160),
            measuredValue: z.number().finite(),
            measuredUnit: text(40),
            measurementMode: text(40),
            predictedValue: z.number().finite().nullable(),
            predictedUnit: nullableText(40),
            predictedConvertedToMeasurementUnit: z.number().finite().nullable(),
            difference: z.number().finite().nullable(),
            differenceUnit: nullableText(40),
            percentDifference: z.number().finite().nullable(),
            comparable: z.boolean(),
            status: text(60),
            notes: z.array(text(500)).max(15),
          }),
        )
        .max(40),
      assumptions: z.array(text(500)).max(25),
      limitations: z.array(text(500)).max(25),
      possibleDiscrepancySources: z.array(text(400)).max(15),
      cautionNotes: z.array(text(500)).max(15),
    })
    .nullable(),
  test: testContextSchema.nullable(),
}).superRefine((value, ctx) => {
  if (value.kind === "task-guidance" && !value.task) {
    ctx.addIssue({
      code: "custom",
      path: ["task"],
      message: "Task guidance needs the current task context.",
    });
  }
  if (value.kind === "issue-diagnosis" && !value.issue) {
    ctx.addIssue({
      code: "custom",
      path: ["issue"],
      message: "Issue diagnosis needs the reported issue context.",
    });
  }
  if (value.kind === "discrepancy" && !value.comparison) {
    ctx.addIssue({
      code: "custom",
      path: ["comparison"],
      message: "Discrepancy analysis needs a simulation comparison context.",
    });
  }
  if (value.kind === "test-review" && !value.test) {
    ctx.addIssue({
      code: "custom",
      path: ["test"],
      message: "Test review needs a physical test context.",
    });
  }
});

export const buildAssistantRequestSchema = z.object({
  context: buildAssistantContextSchema,
});
