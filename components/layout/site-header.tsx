"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Compass,
  Cpu,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import type { EngineeringProject } from "@/types/project";
import { PROJECT_STATUS_INFO } from "@/lib/engineering/disciplines";
import { getProjectRepository } from "@/lib/storage/project-repository";
import { cn } from "@/lib/utils";
import { AccountMenu } from "@/components/auth/account-menu";
import { useAuthRevision } from "@/components/auth/auth-context";
import { CommandMenu } from "@/components/layout/command-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    isActive: (pathname) => pathname === "/dashboard",
  },
  {
    href: "/projects",
    label: "My Projects",
    icon: FolderKanban,
    isActive: (pathname) =>
      pathname === "/projects" ||
      (pathname.startsWith("/projects/") && pathname !== "/projects/new"),
  },
  {
    href: "/explore",
    label: "Explore",
    icon: Compass,
    isActive: (pathname) => pathname.startsWith("/explore"),
  },
  {
    href: "/assistant",
    label: "Engineering Assistant",
    icon: MessageSquare,
    isActive: (pathname) => pathname.startsWith("/assistant"),
  },
  {
    href: "/components",
    label: "Component catalog",
    icon: Cpu,
    isActive: (pathname) => pathname.startsWith("/components"),
  },
];

const STATUS_DOT: Record<EngineeringProject["status"], string> = {
  interpreted: "bg-warn",
  "blueprint-ready": "bg-info",
  "in-progress": "bg-accent",
  completed: "bg-ok",
};

function currentProjectId(pathname: string): string | null {
  const match = pathname.match(/^\/projects\/([^/]+)/);
  if (!match || match[1] === "new") return null;
  return decodeURIComponent(match[1]);
}

function sectionLabel(pathname: string): string {
  if (pathname === "/") return "Overview";
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/projects") return "My Projects";
  if (pathname === "/projects/new") return "New project";
  if (pathname.startsWith("/projects/") && pathname.endsWith("/report")) return "Engineering report";
  if (pathname.startsWith("/projects/")) return "Project workspace";
  if (pathname === "/explore") return "Explore";
  if (pathname.startsWith("/components")) return "Component catalog";
  if (pathname === "/simulations") return "Simulation Lab";
  if (pathname.startsWith("/assistant")) return "Engineering Assistant";
  if (pathname.startsWith("/account")) return "Account";
  return "Workspace";
}

function BrandMark() {
  return (
    <span
      aria-hidden
      className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-accent/40 bg-gradient-to-br from-accent/25 via-accent/10 to-transparent font-mono text-xs font-bold text-accent shadow-[0_1px_0_0_rgb(255_255_255/0.08)_inset]"
    >
      F
    </span>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const link = (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
        collapsed && "justify-center px-0",
        active
          ? "bg-surface-raised text-ink shadow-[inset_0_1px_0_0_rgb(255_255_255/0.04)] before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[2px] before:rounded-full before:bg-accent"
          : "text-ink-muted hover:bg-surface-raised/60 hover:text-ink",
      )}
    >
      <Icon
        className={cn(
          "h-4 w-4 shrink-0 transition-colors",
          active ? "text-accent" : "text-ink-faint group-hover:text-ink-muted",
        )}
        aria-hidden
      />
      {!collapsed ? <span className="truncate">{label}</span> : null}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    );
  }
  return link;
}

function ProjectSwitcher({
  projects,
  pathname,
  onNavigate,
}: {
  projects: EngineeringProject[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const routeProjectId = currentProjectId(pathname);
  const activeId = routeProjectId ?? projects[0]?.id ?? "";
  const current = projects.find((project) => project.id === activeId) ?? null;

  function chooseProject(nextId: string) {
    setOpen(false);
    onNavigate?.();
    if (nextId === routeProjectId) return;
    router.push(`/projects/${encodeURIComponent(nextId)}`);
  }

  if (projects.length === 0) {
    return (
      <div className="px-1">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
          Current project
        </p>
        <p className="mt-1.5 text-xs text-ink-muted">No saved projects yet.</p>
        <Link
          href="/projects/new"
          onClick={onNavigate}
          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-strong"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Start a project
        </Link>
      </div>
    );
  }

  return (
    <div>
      <p
        id="shell-project-label"
        className="block px-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint"
      >
        Current project
      </p>
      <div className="mt-1.5">
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <button
              id="shell-project-button"
              type="button"
              aria-labelledby="shell-project-label shell-project-button"
              title={current?.title}
              className="flex min-h-9 w-full items-start justify-between gap-2 rounded-md border border-line bg-surface-raised/80 px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-raised focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 data-[state=open]:border-accent/50"
            >
              <span className="min-w-0 whitespace-normal break-words leading-snug">
                {current?.title ?? "Select a project…"}
              </span>
              <ChevronDown
                className={cn(
                  "mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150",
                  open && "rotate-180 text-accent",
                )}
                aria-hidden
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={4}
            className="max-h-72 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
          >
            <DropdownMenuLabel>Switch project</DropdownMenuLabel>
            {projects.map((project) => {
              const selected = project.id === activeId;
              return (
                <DropdownMenuItem
                  key={project.id}
                  onSelect={() => chooseProject(project.id)}
                  className={cn(
                    "items-start whitespace-normal break-words text-xs leading-snug",
                    selected && "bg-accent/10 text-ink",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                      selected ? "bg-accent" : STATUS_DOT[project.status],
                    )}
                  />
                  <span className="min-w-0 flex-1">{project.title}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {current ? (
        <div className="mt-2 flex items-center gap-2 px-1">
          <span
            aria-hidden
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[current.status])}
          />
          <span className="truncate text-[11px] text-ink-muted">
            {PROJECT_STATUS_INFO[current.status].label}
          </span>
        </div>
      ) : (
        <p className="mt-2 px-1 text-[11px] text-ink-faint">Open a project to switch context.</p>
      )}
    </div>
  );
}

function SidebarNav({
  pathname,
  collapsed,
  onNavigate,
}: {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav
      aria-label={collapsed ? "Primary collapsed" : "Primary"}
      className="flex-1 overflow-y-auto px-2 py-4"
    >
      {!collapsed ? (
        <p className="px-2.5 pb-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
          Workspace
        </p>
      ) : null}
      <ul className="space-y-0.5">
        {NAV_ITEMS.map(({ href, label, icon, isActive }) => (
          <li key={href}>
            <NavLink
              href={href}
              label={label}
              icon={icon}
              active={pathname !== "" && isActive(pathname)}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>

      {!collapsed ? (
        <div className="mt-6 border-t border-line pt-4">
          <p className="px-2.5 pb-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-faint">
            Project tools
          </p>
          <p className="px-2.5 text-[11px] leading-relaxed text-ink-faint">
            Open a project to work through its roadmap, blueprint, simulations, build workspace,
            and report.
          </p>
        </div>
      ) : null}
    </nav>
  );
}

function AccountLink({
  pathname,
  collapsed,
  onNavigate,
}: {
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const active = pathname.startsWith("/account");
  return (
    <NavLink
      href="/account"
      label="Account & settings"
      icon={Settings}
      active={active}
      collapsed={collapsed}
      onNavigate={onNavigate}
    />
  );
}

function MobileDrawer({
  pathname,
  projects,
  onClose,
}: {
  pathname: string;
  projects: EngineeringProject[];
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <Sheet open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <SheetContent
        side="left"
        showCloseButton={false}
        aria-describedby={undefined}
        aria-label="Navigation"
        className="gap-0 bg-shell"
      >
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-3">
          <Link
            href="/"
            onClick={onClose}
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            aria-label="FORGE home"
          >
            <BrandMark />
            <span className="font-mono text-sm font-semibold tracking-[0.18em] text-ink">FORGE</span>
          </Link>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="border-b border-line px-3 py-3">
          <ProjectSwitcher projects={projects} pathname={pathname} onNavigate={onClose} />
        </div>
        <SidebarNav pathname={pathname} onNavigate={onClose} />
        <div className="border-t border-line p-2">
          <AccountLink pathname={pathname} collapsed={false} onNavigate={onClose} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function SiteHeader() {
  const pathname = usePathname() ?? "";
  const authRevision = useAuthRevision();
  const [projects, setProjects] = useState<EngineeringProject[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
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
  }, [authRevision, pathname]);

  const activeProject = (() => {
    const id = currentProjectId(pathname);
    return id ? (projects.find((project) => project.id === id) ?? null) : null;
  })();

  function closeMenu() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    document.documentElement.dataset.sidebarCollapsed = next ? "true" : "false";
  }

  const section = sectionLabel(pathname);
  const isProjectRoute = pathname.startsWith("/projects/") && pathname !== "/projects/new";
  const isNewProject = pathname === "/projects/new";

  return (
    <>
      <aside
        aria-label="Application sidebar"
        className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-[linear-gradient(180deg,#0d0e11_0%,#0b0c0e_100%)] lg:flex"
        style={{ width: "var(--shell-sidebar)" }}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b border-line",
            collapsed ? "justify-center px-2" : "gap-2.5 px-4",
          )}
        >
          <Link
            href="/"
            aria-label="FORGE home"
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          >
            <BrandMark />
            {!collapsed ? (
              <span className="flex flex-col leading-none">
                <span className="font-mono text-[13px] font-semibold tracking-[0.2em] text-ink">
                  FORGE
                </span>
                <span className="mt-1 text-[10px] tracking-[0.01em] text-ink-faint">
                  Engineering platform
                </span>
              </span>
            ) : null}
          </Link>
        </div>

        <div
          className={cn(
            "shrink-0 border-b border-line",
            collapsed ? "flex justify-center py-3" : "px-3 py-3",
          )}
        >
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href={activeProject ? `/projects/${activeProject.id}` : "/projects"}
                  aria-label={activeProject ? `Current project: ${activeProject.title}` : "Projects"}
                  title={activeProject ? activeProject.title : "Projects"}
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                >
                  <FolderKanban className="h-4 w-4" aria-hidden />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">
                {activeProject ? activeProject.title : "Projects"}
              </TooltipContent>
            </Tooltip>
          ) : (
            <ProjectSwitcher projects={projects} pathname={pathname} />
          )}
        </div>

        <SidebarNav pathname={pathname} collapsed={collapsed} />

        <div className="shrink-0 space-y-0.5 border-t border-line p-2">
          <AccountLink pathname={pathname} collapsed={collapsed} />
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[12px] text-ink-faint transition-colors hover:bg-surface-raised/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" aria-hidden />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/80 backdrop-blur-xl">
        <div className="shell-offset">
          <div className="mx-auto flex h-14 w-full max-w-[1360px] items-center gap-2.5 px-4 sm:gap-3 sm:px-6 lg:px-8">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-[13px]">
              <span className="font-medium text-ink">{section}</span>
              {isProjectRoute && activeProject ? (
                <>
                  <span aria-hidden className="text-line-strong">
                    /
                  </span>
                  <span className="max-w-[36vw] truncate text-ink-muted sm:max-w-[280px]">
                    {activeProject.title}
                  </span>
                </>
              ) : null}
            </div>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <CommandMenu />
              {isProjectRoute && activeProject ? (
                <Link
                  href={`/projects/${activeProject.id}/report`}
                  className="hidden h-8 items-center gap-1.5 rounded-md border border-line bg-surface/70 px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink sm:inline-flex"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden />
                  Report
                </Link>
              ) : !isNewProject ? (
                <Link
                  href="/projects/new"
                  className="hidden h-8 items-center gap-1.5 rounded-md border border-line bg-surface/70 px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink sm:inline-flex"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  New project
                </Link>
              ) : null}
              <AccountMenu />
            </div>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <MobileDrawer pathname={pathname} projects={projects} onClose={closeMenu} />
      ) : null}
    </>
  );
}

export function SiteHeaderFallback() {
  return (
    <>
      <aside
        aria-hidden
        className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-shell lg:flex"
        style={{ width: "var(--shell-sidebar)" }}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <BrandMark />
          <span className="font-mono text-[13px] font-semibold tracking-[0.2em] text-ink">FORGE</span>
        </div>
      </aside>
      <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/80 backdrop-blur-xl">
        <div className="shell-offset">
          <div className="mx-auto flex h-14 w-full max-w-[1360px] items-center px-4 sm:px-6 lg:px-8">
            <span className="text-[13px] font-medium text-ink-muted">Workspace</span>
          </div>
        </div>
      </header>
    </>
  );
}
