import type { EngineeringProject } from "@/types/project";
import { getServerAuth } from "@/lib/supabase/server";
import {
  PROJECT_CONFLICT_MESSAGE,
  projectFromRow,
  sanitizeProjectInput,
  toProjectRow,
} from "@/lib/supabase/project-store";
import {
  MAX_PROJECT_BODY_BYTES,
  jsonError,
  jsonOk,
  readJsonBody,
  validationErrorResponse,
} from "@/lib/utils/api";
import {
  authFailureResponse,
  storageFailureResponse,
  type ProjectRouteContext,
} from "@/lib/api/project-route-helpers";
import { projectIdSchema, saveProjectRequestSchema } from "@/lib/validation/project-record";

function invalidIdResponse() {
  return jsonError(400, "VALIDATION_ERROR", "The project id is not valid.");
}

/** GET /api/projects/[projectId] — return one owned project or null. */
export async function GET(_request: Request, context: ProjectRouteContext) {
  const { projectId: rawId } = await context.params;
  const idResult = projectIdSchema.safeParse(rawId);
  if (!idResult.success) return invalidIdResponse();

  const auth = await getServerAuth();
  if (auth.status !== "authenticated") return authFailureResponse(auth);

  try {
    const { data, error } = await auth.supabase
      .from("projects")
      .select("data")
      .eq("user_id", auth.user.id)
      .eq("id", idResult.data)
      .maybeSingle();
    if (error) return storageFailureResponse("get project");
    return jsonOk({ project: projectFromRow(data) });
  } catch {
    return storageFailureResponse("get project");
  }
}

/** PUT /api/projects/[projectId] — create or update an owned project. */
export async function PUT(request: Request, context: ProjectRouteContext) {
  const { projectId: rawId } = await context.params;
  const idResult = projectIdSchema.safeParse(rawId);
  if (!idResult.success) return invalidIdResponse();
  const projectId = idResult.data;

  const bodyResult = await readJsonBody(request, { maxBytes: MAX_PROJECT_BODY_BYTES });
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = saveProjectRequestSchema.safeParse(bodyResult.body);
  if (!parsed.success) return validationErrorResponse(parsed.error);
  const project = sanitizeProjectInput(parsed.data.project as unknown as EngineeringProject);
  if (project.id !== projectId) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      "The project id in the request body does not match the URL.",
    );
  }

  const auth = await getServerAuth();
  if (auth.status !== "authenticated") return authFailureResponse(auth);
  // Ownership always comes from the validated session, never from the request body.
  const ownerId = auth.user.id;

  try {
    const existingResult = await auth.supabase
      .from("projects")
      .select("id, data")
      .eq("user_id", ownerId)
      .eq("id", projectId)
      .maybeSingle();
    if (existingResult.error) return storageFailureResponse("load existing project");

    const existingRow = existingResult.data as { data?: unknown } | null;
    const existingProject = projectFromRow(existingRow);
    const expectedUpdatedAt = parsed.data.expectedUpdatedAt ?? null;
    if (
      existingRow &&
      expectedUpdatedAt != null &&
      existingProject &&
      existingProject.updatedAt !== expectedUpdatedAt
    ) {
      return jsonError(409, "PROJECT_CONFLICT", PROJECT_CONFLICT_MESSAGE);
    }

    const row = toProjectRow(ownerId, project);
    const writeResult = existingRow
      ? await auth.supabase
          .from("projects")
          .update(row)
          .eq("user_id", ownerId)
          .eq("id", projectId)
          .select("data")
          .single()
      : await auth.supabase.from("projects").insert(row).select("data").single();

    if (writeResult.error) {
      if (writeResult.error.code === "23505") {
        return jsonError(409, "PROJECT_CONFLICT", PROJECT_CONFLICT_MESSAGE);
      }
      if (writeResult.error.code === "42501") {
        return jsonError(403, "FORBIDDEN", "You do not have permission to change this project.");
      }
      return storageFailureResponse("save project");
    }

    const saved = projectFromRow(writeResult.data);
    if (!saved) return storageFailureResponse("verify saved project");
    return jsonOk({ project: saved });
  } catch {
    return storageFailureResponse("save project");
  }
}

/** DELETE /api/projects/[projectId] — delete an owned project. */
export async function DELETE(_request: Request, context: ProjectRouteContext) {
  const { projectId: rawId } = await context.params;
  const idResult = projectIdSchema.safeParse(rawId);
  if (!idResult.success) return invalidIdResponse();

  const auth = await getServerAuth();
  if (auth.status !== "authenticated") return authFailureResponse(auth);

  try {
    const { error } = await auth.supabase
      .from("projects")
      .delete()
      .eq("user_id", auth.user.id)
      .eq("id", idResult.data);
    if (error) return storageFailureResponse("delete project");
    return jsonOk({ ok: true });
  } catch {
    return storageFailureResponse("delete project");
  }
}
