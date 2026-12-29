import type { EngineeringProject } from "@/types/project";

/**
 * A project change callback may persist asynchronously and report success.
 * Returning false (or rejecting) means the change was NOT saved and the UI
 * must not show a success notice.
 */
export type ProjectChangeHandler = (
  next: EngineeringProject,
) => Promise<boolean | void> | boolean | void;

export async function commitProjectChange(
  onChange: ProjectChangeHandler | undefined,
  next: EngineeringProject,
): Promise<boolean> {
  if (!onChange) return false;
  try {
    const result = await onChange(next);
    return result !== false;
  } catch {
    return false;
  }
}
