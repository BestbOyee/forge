import type { StageStatus } from "@/types/engineering";

/** Small helper so type errors flag unexpected stage states in tests. */
export function assertStageStarted(status: StageStatus): void {
  if (status !== "not-started") {
    throw new Error(`Expected stage status "not-started", got "${status}".`);
  }
}
