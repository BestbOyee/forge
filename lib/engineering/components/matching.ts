/**
 * Deterministic, explainable matching for tools and materials.
 *
 * Matching is by name only: case-insensitive, punctuation-free, and an
 * available item matches a required item when the available name equals the
 * required name or contains it as whole words. Condition, quality, and
 * quantity are NOT checked.
 */

export function normalizeResourceName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resourceMatches(required: string, available: string): boolean {
  const requiredName = normalizeResourceName(required);
  const availableName = normalizeResourceName(available);
  if (!requiredName || !availableName) return false;
  if (availableName === requiredName) return true;
  return ` ${availableName} `.includes(` ${requiredName} `);
}

/** Clean a resource list: trim, collapse spaces, drop blanks, remove case-insensitive duplicates. */
export function cleanResourceList(items: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    const key = normalizeResourceName(cleaned) || cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

/**
 * Return required items that have no match in the available list.
 * The original required labels are kept for display.
 */
export function findMissingResources(
  required: ReadonlyArray<string>,
  available: ReadonlyArray<string>,
): string[] {
  const cleanedRequired = cleanResourceList(required);
  const cleanedAvailable = cleanResourceList(available);
  return cleanedRequired.filter(
    (item) => !cleanedAvailable.some((availableItem) => resourceMatches(item, availableItem)),
  );
}
