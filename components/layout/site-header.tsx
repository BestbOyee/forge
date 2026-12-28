"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Compass,
  Cpu,
  FlaskConical,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils/format";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    icon: LayoutDashboard,
    isActive: (pathname) => pathname === "/dashboard",
  },
  {
    href: "/projects/new",
    label: "Idea Studio",
    shortLabel: "Idea Studio",
    icon: Sparkles,
    isActive: (pathname) => pathname === "/projects/new",
  },
  {
    href: "/projects",
    label: "My Projects",
    shortLabel: "Projects",
    icon: FolderKanban,
    isActive: (pathname) =>
      pathname === "/projects" ||
      (pathname.startsWith("/projects/") && pathname !== "/projects/new"),
  },
  {
    href: "/explore",
    label: "Explore",
    shortLabel: "Explore",
    icon: Compass,
    isActive: (pathname) => pathname.startsWith("/explore"),
  },
  {
    href: "/simulations",
    label: "Simulation Lab",
    shortLabel: "Sim Lab",
    icon: FlaskConical,
    isActive: (pathname) => pathname.startsWith("/simulations"),
  },
  {
    href: "/components",
    label: "Components",
    shortLabel: "Parts",
    icon: Cpu,
    isActive: (pathname) => pathname.startsWith("/components"),
  },
  {
    href: "/assistant",
    label: "Engineering Assistant",
    shortLabel: "Assistant",
    icon: MessageSquare,
    isActive: (pathname) => pathname.startsWith("/assistant"),
  },
];

function HeaderShell({ pathname }: { pathname: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/85">
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="FORGE home">
          <span
            aria-hidden
            className="flex h-8 w-8 items-center justify-center rounded-md border border-accent/50 bg-accent/10 font-mono text-sm font-bold text-accent"
          >
            F
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-mono text-sm font-semibold tracking-[0.22em] text-ink">FORGE</span>
            <span className="mt-1 hidden text-[10px] uppercase tracking-[0.14em] text-ink-faint sm:block">
              From imagination to engineering
            </span>
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="order-3 -mx-1 w-full overflow-x-auto pb-0.5 sm:order-2 sm:mx-0 sm:ml-auto sm:w-auto sm:overflow-visible"
        >
          <ul className="flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon, isActive }) => {
              const active = pathname !== "" && isActive(pathname);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm transition-colors",
                      active
                        ? "border-accent/40 bg-accent/10 text-ink"
                        : "border-transparent text-ink-muted hover:bg-surface hover:text-ink",
                    )}
                  >
                    <Icon
                      className={cn("h-4 w-4", active ? "text-accent" : "text-ink-faint")}
                      aria-hidden
                    />
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  return <HeaderShell pathname={pathname ?? ""} />;
}

export function SiteHeaderFallback() {
  return <HeaderShell pathname="" />;
}
