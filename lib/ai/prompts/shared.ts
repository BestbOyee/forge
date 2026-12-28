import type { ClarificationAnswer } from "@/types/ai";
import type { ProjectConstraints } from "@/types/project";
import { DISCIPLINE_INFO, EXPERIENCE_LEVEL_INFO } from "@/lib/engineering/disciplines";

export interface PromptParts {
  systemInstruction: string;
  userPrompt: string;
}

export const EDUCATIONAL_SAFETY_RULES = `
Safety and reliability rules (always apply):
- You support education. Never give instructions for weapons, ammunition, explosives, harmful devices, dangerous high-voltage construction, or hazardous propulsion systems.
- If a request asks for a weapon, a harmful device, or dangerous construction instructions, set the safety status to "restricted" (when the output has one). Do not give actionable build details. Explain briefly what is not supported.
- For safety-critical or regulated systems (for example mains electricity, lasers, chemicals, high pressure, rockets with motors, aircraft or drone flight, stored energy), set the safety status to "supervision-advised" when the output has one, and tell the student to work with qualified supervision and follow local rules and established safety standards.
- Never present AI estimates as verified facts or professional engineering advice. Clearly label rough costs, durations, and specifications as estimates. Use null or "unverified" when information is unknown instead of inventing it.
- Never invent exact supplier availability, live retail prices, measured product specifications, or manufacturer claims.
- Never claim component compatibility is verified. Compatibility must be checked by the student against real datasheets.
- Encourage understanding rather than blind execution.
`.trim();

export function formatBullets(items: ReadonlyArray<string>, emptyText = "None listed"): string {
  if (items.length === 0) return emptyText;
  return items.map((item) => `- ${item}`).join("\n");
}

export function formatTimeAvailability(time: ProjectConstraints["availableTime"]): string {
  const parts: string[] = [];
  if (time.hoursPerWeek != null) parts.push(`${time.hoursPerWeek} hours per week`);
  if (time.weeks != null) parts.push(`${time.weeks} weeks`);
  if (time.totalHours != null) parts.push(`${time.totalHours} total hours`);
  return parts.length > 0 ? parts.join(", ") : "Not provided";
}

/** Render the student's constraints and resources as shared prompt context. */
export function formatConstraintsBlock(constraints: ProjectConstraints): string {
  const discipline = DISCIPLINE_INFO[constraints.discipline];
  const experience = EXPERIENCE_LEVEL_INFO[constraints.experienceLevel];
  return `Student context:
- Selected discipline: ${discipline.label} (${discipline.id})
- Experience level: ${experience.label}
- Working mode: ${constraints.projectMode === "team" ? "Team project" : "Individual project"}
- Preferred project name: ${constraints.projectName?.trim() || "Not provided (suggest one)"}
- Available budget: ${constraints.budget == null ? "Not provided" : `USD ${constraints.budget}`}
- Available time: ${formatTimeAvailability(constraints.availableTime)}
- Desired project outcome: ${constraints.desiredOutcome.trim() || "Not specified"}

Available tools:
${formatBullets(constraints.availableTools)}

Available materials:
${formatBullets(constraints.availableMaterials)}

Available software / development environments:
${formatBullets(constraints.availableSoftware ?? [])}

Skills the student says they already have:
${formatBullets(constraints.possessedSkills ?? [])}`;
}

export function formatClarificationsBlock(clarifications: ReadonlyArray<ClarificationAnswer> | undefined): string {
  if (!clarifications || clarifications.length === 0) {
    return "Clarifying questions: None answered yet.";
  }
  return `Student answers to clarifying questions (student-provided facts):
${clarifications
  .map((item, index) => `${index + 1}. Q: ${item.question}\n   A: ${item.answer}`)
  .join("\n")}`;
}
