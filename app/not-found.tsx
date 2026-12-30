import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-start gap-4 py-16">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted">
        <Compass className="h-5 w-5" aria-hidden />
      </div>
      <div className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-[0.08em] text-accent">404</p>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">This page does not exist</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          The page may have moved, or the project is no longer available.
        </p>
      </div>
      <Link href="/dashboard" className={buttonClasses({ variant: "primary" })}>
        Go to dashboard
      </Link>
    </div>
  );
}
