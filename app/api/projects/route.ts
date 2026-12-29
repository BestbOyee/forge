import type { EngineeringProject } from "@/types/project";
import { getServerAuth } from "@/lib/supabase/server";
import { projectFromRow } from "@/lib/supabase/project-store";
import { jsonOk } from "@/lib/utils/api";
import { authFailureResponse, storageFailureResponse } from "@/lib/api/project-route-helpers";

/** GET /api/projects — list the signed-in user's projects only. */
export async function GET() {
  const auth = await getServerAuth();
  if (auth.status !== "authenticated") return authFailureResponse(auth);

  try {
    const { data, error } = await auth.supabase
      .from("projects")
      .select("data")
      .eq("user_id", auth.user.id)
      .order("updated_at", { ascending: false });
    if (error) return storageFailureResponse("list projects");

    const projects = (Array.isArray(data) ? data : [])
      .map((row) => projectFromRow(row))
      .filter((project): project is EngineeringProject => project !== null)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));

    return jsonOk({ projects });
  } catch {
    return storageFailureResponse("list projects");
  }
}
