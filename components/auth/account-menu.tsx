"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Cloud, LogIn, LogOut, Play, UserPlus, UserRound } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/utils/format";
import { useAuth } from "./auth-context";
import { useHydrated } from "./use-hydrated";

/**
 * Header account entry point.
 * Guests see a visible "Guest" indicator and can continue, sign in, try the
 * demo, or create an account. Registered users see their email and sign out.
 * Demo sessions are clearly labelled DEMO.
 */
export function AccountMenu() {
  const { ready, mode, user, notice, signOut } = useAuth();
  const hydrated = useHydrated();
  const resolved = hydrated && ready;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const firstFocusable = popupRef.current?.querySelector<HTMLElement>(
      'a[href], button:not([disabled])',
    );
    firstFocusable?.focus();
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    setBusy(true);
    setError(null);
    const result = await signOut();
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.push("/projects");
    router.refresh();
  }

  const isDemo = resolved && mode === "demo";
  const isGuest = !isDemo && !user;
  const email = user?.email ?? "";
  const statusLabel = !resolved ? "Account" : isDemo ? "DEMO" : isGuest ? "Guest" : "Account";

  return (
    <div ref={containerRef} className="relative order-2 ml-auto sm:order-3 sm:ml-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "account-menu-popup" : undefined}
        aria-label={
          !resolved
            ? "Account menu"
            : isDemo
              ? "Demo account menu. Current session: DEMO"
              : isGuest
                ? "Account menu. Current mode: Guest"
                : `Account menu for ${email || "registered user"}`
        }
        onClick={() => {
          setError(null);
          setOpen((value) => !value);
        }}
        className={cn(
          "flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/55",
          isDemo
            ? "border-warn/30 bg-warn-soft/60 text-ink hover:border-warn/50"
            : isGuest
              ? "border-line bg-surface-raised/70 text-ink-muted hover:border-line-strong hover:bg-surface-raised hover:text-ink"
              : "border-accent/30 bg-accent/10 text-ink hover:border-accent/50",
        )}
      >
        {isDemo ? (
          <Play className="h-4 w-4 text-warn" aria-hidden />
        ) : isGuest ? (
          <UserRound className="h-4 w-4 text-ink-muted" aria-hidden />
        ) : (
          <Cloud className="h-4 w-4 text-accent" aria-hidden />
        )}
        <span className="hidden max-w-[12rem] truncate sm:inline">{statusLabel}</span>
        <span className="sm:hidden">{!resolved ? "Account" : isDemo ? "DEMO" : isGuest ? "Guest" : "Account"}</span>
        {notice ? (
          <span
            className="h-1.5 w-1.5 rounded-full bg-warn"
            aria-hidden
            title="Account notice"
          />
        ) : null}
        <ChevronDown
          className={cn("h-3.5 w-3.5 text-ink-faint transition-transform", open ? "rotate-180" : "")}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          ref={popupRef}
          id="account-menu-popup"
          role="dialog"
          className="absolute right-0 z-50 mt-2 animate-pop-in w-[min(20rem,calc(100vw-2rem))] rounded-md border border-line bg-surface-raised p-3.5 shadow-popover"
          aria-label={
            isDemo
              ? "Demo account menu"
              : isGuest
                ? "Guest account menu"
                : "Registered account menu"
          }
        >
          {isDemo ? (
            <>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-warn">
                DEMO session
              </p>
              <p className="mt-1 text-sm font-medium text-ink">Public demo workspace</p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Demo changes stay in this browser and are isolated from guest and registered
                projects. Use the DEMO bar to reset or exit at any time.
              </p>
              <div className="mt-3 flex flex-col gap-1.5">
                <Link
                  href="/account"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "secondary", size: "sm", className: "w-full" })}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden />
                  Demo account page
                </Link>
              </div>
            </>
          ) : isGuest ? (
            <>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
                Guest mode
              </p>
              <p className="mt-1 text-sm font-medium text-ink">You are using FORGE as a guest.</p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Guest projects stay in this browser only. They do not sync to other devices or
                browsers.
              </p>
              <div className="mt-3 flex flex-col gap-1.5">
                <Link
                  href="/account?mode=signup"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "primary", size: "sm", className: "w-full" })}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden />
                  Create account
                </Link>
                <Link
                  href="/account?mode=signin"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "secondary", size: "sm", className: "w-full" })}
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden />
                  Sign in
                </Link>
                <Link
                  href="/account?mode=demo"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "secondary", size: "sm", className: "w-full" })}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden />
                  Demo account
                </Link>
                <Link
                  href="/dashboard"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "ghost", size: "sm", className: "w-full" })}
                >
                  Continue as guest
                </Link>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
                When you create an account, FORGE can import your guest projects after you confirm.
                Local data stays until the import is verified.
              </p>
            </>
          ) : (
            <>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
                Registered account
              </p>
              <p className="mt-1 break-all text-sm font-medium text-ink">{email}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Projects are saved to your account and available when you sign in on any device.
              </p>
              {notice ? (
                <p
                  role="status"
                  className="mt-2 rounded-md border border-warn/30 bg-warn-soft px-2.5 py-2 text-xs leading-relaxed text-ink"
                >
                  {notice}
                </p>
              ) : null}
              <div className="mt-3 flex flex-col gap-1.5">
                {notice ? (
                  <Link
                    href="/account?mode=signin"
                    onClick={() => setOpen(false)}
                    className={buttonClasses({ variant: "outline", size: "sm", className: "w-full" })}
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden />
                    Sign in again
                  </Link>
                ) : null}
                <Link
                  href="/projects"
                  onClick={() => setOpen(false)}
                  className={buttonClasses({ variant: "secondary", size: "sm", className: "w-full" })}
                >
                  My Projects
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={busy}
                  onClick={() => void handleSignOut()}
                  className="w-full"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden />
                  Sign out
                </Button>
              </div>
              {error ? (
                <p role="alert" className="mt-2 text-xs leading-relaxed text-danger">
                  {error}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
