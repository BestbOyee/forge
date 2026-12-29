"use client";

import { useCallback, useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  GuestImportError,
  importGuestProjects,
  readGuestProjects,
  type GuestImportOutcome,
} from "@/lib/migration/guest-import";
import { useAuth } from "./auth-context";

/**
 * Manual import option on the Account page for registered users who still have
 * guest projects in this browser (for example after choosing "Keep them in this
 * browser" earlier).
 */
export function GuestImportCard() {
  const { user, refreshProjects, revision } = useAuth();
  const userId = user?.id ?? null;
  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<GuestImportOutcome | null>(null);

  const refreshLocal = useCallback(async () => {
    const list = await readGuestProjects();
    setProjects(list);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    if (!userId) return;
    (async () => {
      const list = await readGuestProjects();
      if (active) setProjects(list);
    })().catch(() => {});
    return () => {
      active = false;
    };
  }, [userId, revision]);

  if (!userId) return null;
  if (projects.length === 0 && !outcome && !error) return null;

  async function handleImport() {
    if (!userId) return;
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      const list = await refreshLocal();
      const result = await importGuestProjects(userId, list);
      setOutcome(result);
      await refreshLocal();
      if (result.imported > 0 || result.duplicates > 0) refreshProjects();
    } catch (caught) {
      setError(
        caught instanceof GuestImportError
          ? caught.message
          : "FORGE could not import your guest projects. Your guest projects are still in this browser.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Guest projects in this browser</CardTitle>
          <CardDescription>
            {projects.length > 0
              ? `${projects.length} guest project${projects.length === 1 ? "" : "s"} can be imported into your account. Guest copies stay in this browser until the import is verified.`
              : "No guest projects remain in this browser."}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {outcome ? (
          <Alert tone={outcome.failed > 0 ? "danger" : outcome.conflicts > 0 ? "warn" : "ok"}>
            {outcome.message}
          </Alert>
        ) : null}
        {projects.length > 0 ? (
          <Button onClick={() => void handleImport()} loading={busy}>
            <CloudUpload className="h-4 w-4" aria-hidden />
            Import guest projects to account
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
