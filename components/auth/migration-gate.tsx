"use client";

import { useCallback, useEffect, useState } from "react";
import type { EngineeringProject } from "@/types/project";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  GuestImportError,
  getMigrationDecision,
  importGuestProjects,
  readGuestProjects,
  setMigrationDecision,
  type GuestImportOutcome,
} from "@/lib/migration/guest-import";
import { useAuth } from "./auth-context";

/**
 * After sign-in or account creation, detect guest projects in this browser and
 * ask whether to import them. Guest data stays in localStorage until the server
 * verifies each imported project.
 */
export function MigrationGate() {
  const { ready, mode, user, refreshProjects } = useAuth();
  const userId = mode === "registered" ? (user?.id ?? null) : null;
  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<GuestImportOutcome | null>(null);

  useEffect(() => {
    let active = true;
    if (!ready || mode !== "registered" || !userId || getMigrationDecision(userId)) return;
    (async () => {
      const list = await readGuestProjects();
      if (!active) return;
      if (list.length === 0) {
        setOpen(false);
        return;
      }
      setProjects(list);
      setOutcome(null);
      setError(null);
      setOpen(true);
    })().catch(() => {
      // If local storage cannot be read, there is nothing to import.
    });
    return () => {
      active = false;
    };
  }, [ready, mode, userId]);

  const runImport = useCallback(async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      const list = await readGuestProjects();
      setProjects(list);
      if (list.length === 0) {
        setOutcome({
          results: [],
          imported: 0,
          duplicates: 0,
          conflicts: 0,
          failed: 0,
          clearedIds: [],
          remainingLocal: 0,
          message: "No guest projects were found in this browser.",
        });
        return;
      }
      const result = await importGuestProjects(userId, list);
      setOutcome(result);
      setProjects(await readGuestProjects());
      if (result.imported > 0 || result.duplicates > 0) refreshProjects();
    } catch (caught) {
      setOutcome(null);
      setError(
        caught instanceof GuestImportError
          ? caught.message
          : "FORGE could not import your guest projects. Your guest projects are still in this browser.",
      );
    } finally {
      setBusy(false);
    }
  }, [userId, refreshProjects]);

  function decline() {
    if (userId) setMigrationDecision(userId, "declined");
    setOpen(false);
  }

  function finish() {
    if (userId && outcome && outcome.failed === 0) {
      setMigrationDecision(userId, "completed");
    }
    setOpen(false);
  }

  if (!open || !ready || mode !== "registered" || !userId) return null;

  const count = projects.length;
  const hasOutcome = outcome !== null;
  const outcomeTone =
    outcome && outcome.failed > 0 ? "danger" : outcome && outcome.conflicts > 0 ? "warn" : "ok";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="migration-title"
        className="w-full max-w-md rounded-md border border-line bg-surface p-5 shadow-popover"
      >
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-accent">
          Guest project import
        </p>
        <h2 id="migration-title" className="mt-1.5 text-lg font-semibold tracking-[-0.01em] text-ink">
          {hasOutcome
            ? outcome.failed > 0
              ? "Import incomplete"
              : outcome.conflicts > 0
                ? "Import finished with notes"
                : "Import complete"
            : "Import your guest projects?"}
        </h2>

        {hasOutcome ? (
          <div className="mt-3 space-y-3">
            <Alert tone={outcomeTone}>{outcome.message}</Alert>
            {projects.length > 0 ? (
              <p className="text-xs leading-relaxed text-ink-muted">
                {projects.length} guest project{projects.length === 1 ? " still remains" : "s still remain"} in
                this browser. You can retry now or import later from the Account page.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            You have {count} guest project{count === 1 ? "" : "s"} saved in this browser. Import
            {count === 1 ? " it" : " them"} into your account? Guest projects stay in this browser
            until the import is checked and confirmed.
          </p>
        )}

        {error ? (
          <Alert tone="danger" className="mt-3" role="alert">
            {error}
          </Alert>
        ) : null}

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {hasOutcome ? (
            outcome.failed > 0 ? (
              <>
                <Button variant="secondary" onClick={finish} disabled={busy}>
                  Close
                </Button>
                <Button onClick={() => void runImport()} loading={busy}>
                  Try again
                </Button>
              </>
            ) : (
              <Button onClick={finish} autoFocus>
                Done
              </Button>
            )
          ) : error ? (
            <>
              <Button variant="secondary" onClick={decline}>
                Keep them in this browser
              </Button>
              <Button onClick={() => void runImport()} loading={busy}>
                Try again
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={decline} disabled={busy}>
                Keep them in this browser
              </Button>
              <Button onClick={() => void runImport()} loading={busy} autoFocus>
                Import {count} project{count === 1 ? "" : "s"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
