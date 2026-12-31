"use client";

import type { ComponentProps } from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-md border border-line bg-surface-subtle p-1",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] border border-transparent px-2.5 py-1.5 text-xs font-medium text-ink-muted outline-none transition-colors hover:bg-surface-raised/50 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/45 disabled:pointer-events-none disabled:opacity-45 data-[state=active]:border-line data-[state=active]:bg-surface-raised data-[state=active]:text-ink [&_svg]:h-3.5 [&_svg]:w-3.5",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn("mt-4 outline-none focus-visible:ring-2 focus-visible:ring-accent/40", className)}
      {...props}
    />
  );
}
