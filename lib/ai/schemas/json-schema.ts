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

/**
 * Zod emits `$defs`/`$ref` when one schema is reused inside another (for
 * example, the blueprint schema inside the alternatives schema). Gemini's
 * structured-output subset expects inline schemas, so resolve local refs
 * before sanitizing. Recursive schemas are not used in FORGE.
 */
function inlineLocalRefs(root: JsonObject): JsonObject {
  const defs: JsonObject = {
    ...((root.$defs as JsonObject | undefined) ?? {}),
    ...((root.definitions as JsonObject | undefined) ?? {}),
  };
  if (Object.keys(defs).length === 0) return root;

  const walk = (node: unknown, stack: ReadonlySet<string>): unknown => {
    if (Array.isArray(node)) return node.map((item) => walk(item, stack));
    if (!node || typeof node !== "object") return node;

    const input = node as JsonObject;
    if (typeof input.$ref === "string" && input.$ref.startsWith("#/")) {
      const name = input.$ref.split("/").pop() ?? "";
      const target = defs[name];
      if (target && !stack.has(name)) {
        const resolved = walk(target, new Set([...stack, name]));
        const siblings: JsonObject = { ...input };
        delete siblings.$ref;
        if (resolved && typeof resolved === "object" && !Array.isArray(resolved)) {
          return { ...(resolved as JsonObject), ...(walk(siblings, stack) as JsonObject) };
        }
        return resolved;
      }
      return input;
    }

    const output: JsonObject = {};
    for (const [key, value] of Object.entries(input)) {
      if (key === "$defs" || key === "definitions") continue;
      output[key] = walk(value, stack);
    }
    return output;
  };

  return walk(root, new Set<string>()) as JsonObject;
}

export function toGeminiJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as JsonObject;
  const inlined = inlineLocalRefs(jsonSchema);
  const sanitized = sanitizeNode(inlined) as JsonObject;
  delete sanitized.$schema;
  delete sanitized.$id;
  if (typeof sanitized.type !== "string") {
    sanitized.type = "object";
  }
  return sanitized;
}
