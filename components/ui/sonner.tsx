"use client";

import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

/** Global toast notifications, styled to match the FORGE surface system. */
export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      theme="dark"
      position="bottom-right"
      gap={8}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-lg !border !border-line !bg-surface-raised !text-ink !shadow-popover !text-[13px]",
          title: "!font-medium !text-ink",
          description: "!text-ink-muted",
          actionButton: "!bg-accent !text-accent-ink !rounded-md",
          cancelButton: "!bg-surface-elevated !text-ink-muted !rounded-md",
          success: "[&_[data-icon]]:!text-ok",
          error: "[&_[data-icon]]:!text-danger",
        },
      }}
      {...props}
    />
  );
}
