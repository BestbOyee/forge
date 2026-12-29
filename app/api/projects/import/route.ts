import type { EngineeringProject } from "@/types/project";
import { getServerAuth } from "@/lib/supabase/server";
import { projectFromRow, sanitizeProjectInput, toProjectRow } from "@/lib/supabase/project-store";
import { jsonError, jsonOk, readJsonBody, validationErrorResponse } from "@/lib/utils/api";
import { jsonValuesEqual } from "@/lib/utils/json";
import { authFailureResponse, storageFailureResponse } from "@/lib/api/project-route-helpers";
import { importProjectsRequestSchema } from "@/lib/validation/project-record";

const MAX_IMPORT_BODY_BYTES = 10_000_000;

type ImportStatus = "imported" | "duplicate" | "conflict" | "failed";

interface ImportResult {
  id: string;
  status: ImportStatus;
  verified: boolean;
  message: string;
}

/**
 * POST /api/projects/import
 * Body: { projects: EngineeringProject[] }
 *
 * Copies guest projects into the signed-in user's account. Duplicate ids are
 * never overwritten. Every inserted row is read back and compared before it is
 * reported as verified, so the browser can safely clear only verified copies.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request, { maxBytes: MAX_IMPORT_BODY_BYTES });
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = importProjectsRequestSchema.safeParse(bodyResult.body);
  if (!parsed.success) return validationErrorResponse(parsed.error);
  const projects = (parsed.data.projects as unknown as EngineeringProject[]).map(
    sanitizeProjectInput,
  );

  if (new Set(projects.map((project) => project.id)).size !== projects.length) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      "The guest project list contains duplicate project ids.",
    );
  }

  const auth = await getServerAuth();
  if (auth.status !== "authenticated") return authFailureResponse(auth);
  const ownerId = auth.user.id;
  const ids = projects.map((project) => project.id);

  try {
    const existingResult = await auth.supabase
      .from("projects")
      .select("id, data")
      .eq("user_id", ownerId)
      .in("id", ids);
    if (existingResult.error) return storageFailureResponse("check existing projects");

    const existingById = new Map<string, EngineeringProject | null>();
    for (const row of existingResult.data ?? []) {
      const record = row as { id?: unknown };
      if (typeof record.id === "string") {
        existingById.set(record.id, projectFromRow(row));
      }
    }

    const results: ImportResult[] = [];
    const toInsert: EngineeringProject[] = [];

    for (const project of projects) {
      if (existingById.has(project.id)) {
        const existing = existingById.get(project.id);
        if (existing && jsonValuesEqual(existing, project)) {
          results.push({
            id: project.id,
            status: "duplicate",
            verified: true,
            message: "Already in your account with the same data.",
          });
        } else {
          results.push({
            id: project.id,
            status: "conflict",
            verified: false,
            message:
              "A different project with this id is already in your account. The guest copy was kept.",
          });
        }
      } else {
        toInsert.push(project);
      }
    }

    if (toInsert.length > 0) {
      const insertRows = toInsert.map((project) => toProjectRow(ownerId, project));
      const insertResult = await auth.supabase.from("projects").insert(insertRows).select("id");
      if (insertResult.error) return storageFailureResponse("import projects");

      // Verify the stored rows before the browser removes any local data.
      const verifyResult = await auth.supabase
        .from("projects")
        .select("id, data")
        .eq("user_id", ownerId)
        .in(
          "id",
          toInsert.map((project) => project.id),
        );
      if (verifyResult.error) return storageFailureResponse("verify imported projects");

      const verifiedById = new Map<string, EngineeringProject | null>();
      for (const row of verifyResult.data ?? []) {
        const record = row as { id?: unknown };
        if (typeof record.id === "string") {
          verifiedById.set(record.id, projectFromRow(row));
        }
      }

      for (const project of toInsert) {
        const stored = verifiedById.get(project.id);
        if (stored && jsonValuesEqual(stored, project)) {
          results.push({
            id: project.id,
            status: "imported",
            verified: true,
            message: "Imported into your account.",
          });
        } else {
          results.push({
            id: project.id,
            status: "failed",
            verified: false,
            message:
              "The imported copy could not be verified, so the guest copy was kept in this browser.",
          });
        }
      }
    }

    const order = new Map(ids.map((id, index) => [id, index]));
    results.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

    const summary = {
      imported: results.filter((result) => result.status === "imported").length,
      duplicates: results.filter((result) => result.status === "duplicate").length,
      conflicts: results.filter((result) => result.status === "conflict").length,
      failed: results.filter((result) => result.status === "failed").length,
    };

    return jsonOk({ results, summary });
  } catch {
    return storageFailureResponse("import projects");
  }
}
