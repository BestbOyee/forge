import { z } from "zod";

/**
 * Convert a Zod schema into a JSON Schema object that fits the Gemini
 * structured-output subset.
 *
 * - Gemini receives the shape only. Numeric/string/length constraints are
 *   still enforced locally with Zod after the response arrives.
 * - Bounds (minimum/maximum) and array length limits are removed because
 *   Gemini rejects complex constrained schemas ("too many states for serving").
 * - Nullable unions (`anyOf: [X, {type: "null"}]`) become `type: [X, "null"]`,
 *   which Gemini accepts and Zod still validates.
 * - Unsupported keywords are removed.
 * - `const` is converted to a single-value `enum`.
 */

type JsonObject = Record<string, unknown>;

const DROPPED_KEYS = new Set([
  "$schema",
  "$id",
  "minLength",
  "maxLength",
  "pattern",
  "minProperties",
  "maxProperties",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "uniqueItems",
  "contains",
  "minContains",
  "maxContains",
  "propertyNames",
  "default",
  "examples",
  "contentEncoding",
  "contentMediaType",
]);

function isNullSchema(node: unknown): boolean {
  return (
    Boolean(node) &&
    typeof node === "object" &&
    (node as JsonObject).type === "null"
  );
}

/**
 * Merge `anyOf: [X, { type: "null" }]` into a single schema with
 * `type: [X.type, "null"]`. Returns null when the node is not that shape.
 */
function mergeNullableAnyOf(input: JsonObject): JsonObject | null {
  const anyOf = input.anyOf;
  if (!Array.isArray(anyOf)) return null;

  const nullBranches = anyOf.filter(isNullSchema);
  const valueBranches = anyOf.filter((branch) => !isNullSchema(branch));
  if (nullBranches.length !== 1 || valueBranches.length !== 1) return null;

  const branch = sanitizeNode(valueBranches[0]);
  if (!branch || typeof branch !== "object" || Array.isArray(branch)) return null;
  const branchObject = branch as JsonObject;
  if (typeof branchObject.type !== "string") return null;

  const merged: JsonObject = {
    ...branchObject,
    type: [branchObject.type, "null"],
  };
  if (Array.isArray(branchObject.enum) && !branchObject.enum.includes(null)) {
    merged.enum = [...branchObject.enum, null];
  }

  for (const [key, value] of Object.entries(input)) {
    if (key === "anyOf") continue;
    merged[key] = sanitizeNode(value);
  }
  return merged;
}

function sanitizeNode(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeNode);
  }
  if (!node || typeof node !== "object") {
    return node;
  }

  const input = node as JsonObject;
  const merged = mergeNullableAnyOf(input);
  if (merged) return merged;

  const output: JsonObject = {};

  for (const [key, value] of Object.entries(input)) {
    if (DROPPED_KEYS.has(key)) continue;

    if (key === "const") {
      output.enum = [value];
      continue;
    }

    output[key] = sanitizeNode(value);
  }

  // Remove empty `required` arrays to keep the schema clean.
  if (Array.isArray(output.required) && output.required.length === 0) {
    delete output.required;
  }

  return output;
}

export function toGeminiJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as JsonObject;
  const sanitized = sanitizeNode(jsonSchema) as JsonObject;
  delete sanitized.$schema;
  delete sanitized.$id;
  if (typeof sanitized.type !== "string") {
    sanitized.type = "object";
  }
  return sanitized;
}
