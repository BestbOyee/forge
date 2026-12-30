import type { Metadata } from "next";
import { Suspense } from "react";
import { SimulationsView } from "@/components/simulation/simulations-view";

export const metadata: Metadata = {
  title: "Simulation Lab",
  description:
    "Interactive deterministic engineering simulations for DC motors, circuits, rovers, battery runtime, and projectile motion.",
};

export default function SimulationsPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4" aria-hidden>
          <div className="h-28 rounded-md border border-line bg-surface" />
          <div className="h-64 rounded-md border border-line bg-surface" />
        </div>
      }
    >
      <SimulationsView />
    </Suspense>
  );
}
