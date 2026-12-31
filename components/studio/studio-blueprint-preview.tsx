"use client";

import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { StudioConnectionStatus, StudioDesign, StudioViewPreset } from "@/types/studio";
import { analyzeStudioDesign } from "@/lib/studio/analysis";
import { studioDocumentOf } from "@/lib/studio/design";
import { focusBoundsForInstanceIds } from "@/lib/studio/spatial";
import { getStudioCatalogComponent } from "@/lib/studio/library";
import { StudioScene } from "./studio-scene";

export interface StudioBlueprintPreviewProps {
  design: StudioDesign;
  selectedInstanceId: string | null;
  onSelectInstance: (instanceId: string | null) => void;
}

export function StudioBlueprintPreview({
  design,
  selectedInstanceId,
  onSelectInstance,
}: StudioBlueprintPreviewProps) {
  const [viewRequest, setViewRequest] = useState<{ preset: StudioViewPreset; nonce: number }>({
    preset: "perspective",
    nonce: 0,
  });
  const [webglState, setWebglState] = useState<"checking" | "ok" | "unavailable">("checking");

  useEffect(() => {
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
        setWebglState(context ? "ok" : "unavailable");
      } catch {
        setWebglState("unavailable");
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const studioDoc = useMemo(() => studioDocumentOf(design), [design]);
  const analysis = useMemo(() => {
    try {
      return analyzeStudioDesign(studioDoc);
    } catch {
      return null;
    }
  }, [studioDoc]);
  const connectionStatuses = useMemo(() => {
    const statuses: Record<string, StudioConnectionStatus | "invalid"> = {};
    for (const connection of analysis?.connections ?? []) {
      statuses[connection.connectionId] = connection.status;
    }
    return statuses;
  }, [analysis]);

  const selectedComponent = selectedInstanceId
    ? design.components.find((component) => component.id === selectedInstanceId) ?? null
    : null;
  const selectedName = selectedComponent
    ? getStudioCatalogComponent(selectedComponent.catalogComponentId)?.name ??
      selectedComponent.catalogComponentId
    : null;

  const focusRequest = useMemo(() => {
    if (!selectedInstanceId) return null;
    const bounds = focusBoundsForInstanceIds(design.components, [selectedInstanceId]);
    if (!bounds) return null;
    return {
      center: bounds.center,
      radiusCm: bounds.radiusCm,
      nonce: design.updatedAt ? Date.parse(design.updatedAt) || 1 : 1,
    };
  }, [design.components, design.updatedAt, selectedInstanceId]);

  function resetView() {
    setViewRequest((current) => ({
      preset: "perspective",
      nonce: current.nonce + 1,
    }));
  }

  return (
    <div className="overflow-hidden rounded-md border border-line bg-[#0b0d10]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-forge-panel px-2.5 py-1.5">
        <p className="font-mono text-[10px] text-ink-faint">
          Drag to rotate · scroll to zoom · click a part to inspect
        </p>
        <button
          type="button"
          onClick={resetView}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Reset view
        </button>
      </div>
      <div
        data-testid="blueprint-assembly-preview"
        className="relative h-[330px] w-full sm:h-[380px]"
      >
        {webglState === "unavailable" ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs leading-relaxed text-ink-muted">
            The 3D preview could not start because WebGL is unavailable. The component breakdown
            and BOM below still reflect the saved assembly.
          </div>
        ) : webglState === "checking" ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-muted">
            Preparing assembly preview…
          </div>
        ) : (
          <StudioScene
            components={design.components}
            connections={design.connections ?? []}
            connectionStatuses={connectionStatuses}
            selectedId={selectedInstanceId}
            selectedConnectionId={null}
            selectedPointId={null}
            visiblePointInstanceIds={[]}
            snapTargetPointId={null}
            snapPreview={null}
            highlightedInstanceIds={[]}
            highlightTone={null}
            focusRequest={focusRequest}
            toolMode="select"
            connectionMode={false}
            previewMode
            inspectable
            snapEnabled={false}
            snapIncrement={1}
            viewRequest={viewRequest}
            onSelect={onSelectInstance}
            onSelectConnection={() => undefined}
            onConnectionPointClick={() => undefined}
            onTransformStart={() => undefined}
            onTransformLive={() => undefined}
            onTransformEnd={() => undefined}
          />
        )}
        {selectedName ? (
          <div
            data-testid="blueprint-preview-selected"
            className="pointer-events-none absolute bottom-2 left-2 right-2 truncate rounded border border-accent/35 bg-shell/85 px-2 py-1 text-[11px] text-ink backdrop-blur"
          >
            Selected: {selectedName}
          </div>
        ) : null}
      </div>
    </div>
  );
}
