"use client";

import { useEffect } from "react";
import { CircleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[forge] Unexpected page error", error.name);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-start gap-4 py-16">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-danger/35 bg-danger-soft text-danger">
        <CircleExclamationPoint className="h-5 w-5" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-ink">Something went wrong on this page</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          FORGE hit an unexpected problem. Your saved projects are still in this browser. Try the
          page again, or return to the dashboard.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={reset}>Try again</Button>
        <a
          href="/dashboard"
          className="inline-flex h-9 items-center justify-center rounded-md border border-line bg-surface-raised px-4 text-sm font-medium text-ink hover:border-line-strong"
        >
          Go to dashboard
        </a>
      </div>
    </div>
  );
}
