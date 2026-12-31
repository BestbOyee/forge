"use client";

import { useState } from "react";
import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Kbd } from "@/components/ui/kbd";

const GROUPS = [
  {
    id: "viewport",
    label: "Viewport",
    rows: [
      ["Orbit camera", ["Drag"]],
      ["Pan camera", ["Right-drag"]],
      ["Zoom", ["Wheel"]],
      ["Reset camera", ["Reset camera button"]],
    ],
  },
  {
    id: "editing",
    label: "Editing",
    rows: [
      ["Move / rotate / select", ["Toolbar modes"]],
      ["Duplicate selected part", ["Duplicate"]],
      ["Delete selected part", ["Delete"]],
      ["Undo / redo", ["Undo", "Redo"]],
      ["Snap move to grid", ["SNAP"]],
    ],
  },
  {
    id: "assistant",
    label: "AI",
    rows: [
      ["Send prompt", ["Enter"]],
      ["New line", ["Shift", "Enter"]],
      ["Apply or reject changes", ["Review card"]],
      ["Command menu anywhere", ["⌘", "K"]],
    ],
  },
] as const;

export function StudioShortcutsDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Studio keyboard shortcuts"
          title="Viewport and editing controls"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-subtle text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        >
          <Keyboard className="h-4 w-4" aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Studio controls</DialogTitle>
          <DialogDescription>
            Quick reference for navigating and editing the 3D assembly. All changes stay under your
            control and are saved as design revisions.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="viewport">
          <TabsList className="w-full">
            {GROUPS.map((group) => (
              <TabsTrigger key={group.id} value={group.id} className="flex-1 justify-center">
                {group.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {GROUPS.map((group) => (
            <TabsContent key={group.id} value={group.id} className="mt-3">
              <dl className="divide-y divide-line rounded-lg border border-line bg-surface-subtle/50">
                {group.rows.map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <dt className="text-[13px] text-ink-muted">{label}</dt>
                    <dd className="flex flex-wrap items-center justify-end gap-1">
                      {keys.map((key) => (
                        <Kbd key={key} className="h-auto px-1.5 py-0.5 text-[10px] text-ink-muted">
                          {key}
                        </Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
