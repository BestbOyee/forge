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
- Never invent exact supplier availability, live retail prices, or measured product specifications.
- Encourage understanding rather than blind execution.
`.trim();

export function formatBullets(items: ReadonlyArray<string>, emptyText = "None listed"): string {
  if (items.length === 0) return emptyText;
  return items.map((item) => `- ${item}`).join("\n");
}
