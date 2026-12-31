"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Compass,
  Cpu,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

const PAGES: { href: string; label: string; icon: LucideIcon; hint?: string }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, hint: "Command center" },
  { href: "/projects", label: "My Projects", icon: FolderKanban, hint: "All saved projects" },
  { href: "/projects/new", label: "New project", icon: Plus, hint: "Start from an idea" },
  { href: "/explore", label: "Explore", icon: Compass, hint: "Starter ideas" },
  { href: "/assistant", label: "Engineering Assistant", icon: Bot, hint: "Project Q&A" },
  { href: "/components", label: "Component catalog", icon: Cpu, hint: "Parts and specs" },
  { href: "/account", label: "Account & settings", icon: Settings, hint: "Profile and data" },
];

/** Global command palette (⌘K / Ctrl+K) for navigation, projects, and quick actions. */
export function CommandMenu({ className }: { className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<EngineeringProject[]>([]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await getProjectRepository().list();
        if (!cancelled) setProjects(list);
      } catch {
        if (!cancelled) setProjects([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open command menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-line bg-surface/70 px-2 text-xs text-ink-faint transition-colors hover:border-line-strong hover:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 sm:px-2.5",
          className,
        )}
      >
        <Search className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden lg:inline">Search…</span>
        <Kbd className="ml-2 hidden lg:inline-flex">⌘K</Kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <Command label="Command menu">
          <CommandInput placeholder="Search pages, projects, and actions…" autoFocus />
          <CommandList>
            <CommandEmpty>No matching commands.</CommandEmpty>
            {projects.length > 0 ? (
              <>
                <CommandGroup heading="Projects">
                  {projects.slice(0, 6).map((project) => (
                    <CommandItem
                      key={project.id}
                      value={`project ${project.title} ${project.id}`}
                      onSelect={() => go(`/projects/${encodeURIComponent(project.id)}`)}
                    >
                      <FolderKanban aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{project.title}</span>
                      <CommandShortcut>Open</CommandShortcut>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}
            <CommandGroup heading="Navigate">
              {PAGES.map(({ href, label, icon: Icon, hint }) => (
                <CommandItem
                  key={href}
                  value={`${label} ${hint ?? ""}`}
                  onSelect={() => go(href)}
                >
                  <Icon aria-hidden />
                  <span className="min-w-0 flex-1">{label}</span>
                  {hint ? (
                    <span className="hidden truncate text-[11px] text-ink-faint sm:inline">{hint}</span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-[11px] text-ink-faint">
            <span>FORGE command menu</span>
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span>navigate</span>
              <Kbd>↵</Kbd>
              <span>open</span>
              <Kbd>esc</Kbd>
              <span>close</span>
            </span>
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}
