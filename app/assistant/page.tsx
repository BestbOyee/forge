import type { Metadata } from "next";
import { Suspense } from "react";
import { AssistantView } from "@/components/assistant/assistant-view";

export const metadata: Metadata = {
  title: "Engineering Assistant",
  description: "Ask contextual questions about your engineering project.",
};

export default function AssistantPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4" aria-hidden>
          <div className="h-20 rounded-md border border-line bg-surface" />
          <div className="h-[440px] rounded-md border border-line bg-surface" />
        </div>
      }
    >
      <AssistantView />
    </Suspense>
  );
}
