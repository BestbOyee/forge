import type { ProjectComponent } from "@/types/engineering";

/** Round a money value to cents without floating point drift. */
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isValidCost(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isValidQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Cost of one component line: estimated unit cost x quantity. `null` if unknown. */
export function calculateLineTotal(
  component: Pick<ProjectComponent, "quantity" | "estimatedCost">,
): number | null {
  if (!isValidCost(component.estimatedCost)) return null;
  if (!isValidQuantity(component.quantity)) return null;
  return roundCurrency(component.estimatedCost * component.quantity);
}

export interface CostLineItem {
  id: string;
  name: string;
  quantity: number;
  unitCost: number | null;
  lineTotal: number | null;
}

export interface CostSummary {
  /** Sum of every known line total, rounded to cents. */
  knownTotal: number;
  /** Names of components whose line total cannot be calculated. */
  unknownCostComponents: string[];
  itemCount: number;
  lineItems: CostLineItem[];
}

/** Deterministically sum component costs. Unknown costs are reported, never invented. */
export function summarizeComponentCosts(
  components: ReadonlyArray<Pick<ProjectComponent, "id" | "name" | "quantity" | "estimatedCost">>,
): CostSummary {
  const lineItems: CostLineItem[] = [];
  const unknownCostComponents: string[] = [];
  let totalCents = 0;

  for (const component of components) {
    const lineTotal = calculateLineTotal(component);
    const unitCost = isValidCost(component.estimatedCost)
      ? roundCurrency(component.estimatedCost)
      : null;
    lineItems.push({
      id: component.id,
      name: component.name,
      quantity: component.quantity,
      unitCost,
      lineTotal,
    });
    if (lineTotal == null) {
      unknownCostComponents.push(component.name);
    } else {
      totalCents += Math.round(lineTotal * 100);
    }
  }

  return {
    knownTotal: totalCents / 100,
    unknownCostComponents,
    itemCount: components.length,
    lineItems,
  };
}

/**
 * Compare known cost with a budget.
 * Remaining budget can be negative when over budget; overrun is never negative.
 */
export function calculateRemainingBudget(
  availableBudget: number | null,
  knownCost: number,
): { remainingBudget: number | null; overrunAmount: number } {
  if (availableBudget == null || !Number.isFinite(availableBudget) || availableBudget < 0) {
    return { remainingBudget: null, overrunAmount: 0 };
  }
  const remainingBudget = roundCurrency(availableBudget - knownCost);
  return {
    remainingBudget,
    overrunAmount: remainingBudget < 0 ? roundCurrency(Math.abs(remainingBudget)) : 0,
  };
}
