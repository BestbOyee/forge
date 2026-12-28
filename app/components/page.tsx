import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { ComponentExplorer } from "@/components/catalog/component-explorer";
import { CATALOG_COMPONENTS, CATALOG_VERSION } from "@/lib/catalog/data";

export const metadata: Metadata = {
  title: "Component Explorer",
  description:
    "Browse FORGE's structured engineering component catalog with verification status, sources, and student-friendly specifications.",
};

export default function ComponentsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Component intelligence"
        title="Component Explorer"
        description="Discover engineering parts, check how their specifications were verified, and learn what each value means before you select parts for a project. Browse by discipline, category, interface, or verification status."
        actions={
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
            Catalog {CATALOG_VERSION}
          </span>
        }
      />
      <Alert tone="info" className="mb-5">
        Specifications are stored as structured values with explicit units, sources, and
        verification statuses. Missing values stay unknown. Prices appear only when a reliable
        source records them; FORGE is not a store and has no cart, stock, or checkout.
      </Alert>
      <ComponentExplorer catalog={CATALOG_COMPONENTS} />
    </div>
  );
}
