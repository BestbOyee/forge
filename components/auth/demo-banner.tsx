"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Play, RotateCcw } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { DEMO_PROJECT_ID } from "@/lib/demo/config";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";

/**
 * Persistent DEMO session bar.
 * It clearly labels the public demo and exposes the only Exit Demo and Reset
 * demo controls, so the demo is easy to operate during a live walkthrough.
 */
export function DemoBanner() {
  const { ready, mode, resetDemo, exitDemo } = useAuth();
  const hydrated = useHydrated();
  const router = useRouter();
  const [resetBusy, setResetBusy] = useState(false);
  const [exitBusy, setExitBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!hydrated || !ready || mode !== "demo") return null;

  async function handleReset() {
    setResetBusy(true);
    setError(null);
    setMessage(null);
    const result = await resetDemo();
    setResetBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessage("Demo workspace reset to the starting project.");
  }

  async function handleExit() {
    setExitBusy(true);
    setError(null);
    setMessage(null);
    const result = await exitDemo();
    setExitBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <section
      aria-label="DEMO session"
      className="border-b border-warn/25 bg-warn-soft/60"
    >
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-xs sm:px-6 lg:px-8">
        <span className="rounded-[4px] border border-warn/35 bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-warn">
          DEMO
        </span>
        <p className="min-w-0 flex-1 leading-relaxed text-ink">
          DEMO session. Changes stay isolated from guest and registered projects in this browser.
        </p>
        {message ? (
          <p role="status" className="font-medium text-ink">
            {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="font-medium text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/projects/${DEMO_PROJECT_ID}`}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
            Open demo project
          </Link>
          <Button
            variant="secondary"
            size="sm"
            loading={resetBusy}
            disabled={exitBusy}
            onClick={() => void handleReset()}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset demo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={exitBusy}
            disabled={resetBusy}
            onClick={() => void handleExit()}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden />
            Exit Demo
          </Button>
        </div>
      </div>
    </section>
  );
}
