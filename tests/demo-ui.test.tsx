import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-context";
import { DemoBanner } from "@/components/auth/demo-banner";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: nav.push,
    replace: nav.replace,
    refresh: nav.refresh,
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/projects/demo-campus-rover",
  useSearchParams: () => new URLSearchParams(),
}));

function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    ready: true,
    configured: false,
    user: null,
    mode: "guest",
    revision: 0,
    notice: null,
    signOut: vi.fn(async () => ({ error: null })),
    enterDemo: vi.fn(async () => ({ error: null })),
    exitDemo: vi.fn(async () => ({ error: null })),
    resetDemo: vi.fn(async () => ({ error: null })),
    refreshProjects: vi.fn(),
    dismissNotice: vi.fn(),
    ...overrides,
  };
}

function renderWithAuth(ui: ReactNode, auth: AuthContextValue) {
  return { auth, ...render(<AuthContext value={auth}>{ui}</AuthContext>) };
}

beforeEach(() => {
  nav.push.mockReset();
  nav.replace.mockReset();
  nav.refresh.mockReset();
});

describe("demo session interface", () => {
  it("shows a DEMO banner with an example project link, Reset demo, and Exit Demo", () => {
    const auth = makeAuth({ mode: "demo" });
    renderWithAuth(<DemoBanner />, auth);

    expect(screen.getByRole("region", { name: "DEMO session" })).toBeInTheDocument();
    expect(screen.getByText(/Changes stay isolated from guest and registered projects/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open demo project/i })).toHaveAttribute(
      "href",
      "/projects/demo-campus-rover",
    );
    expect(screen.getByRole("button", { name: /Reset demo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Exit Demo/i })).toBeInTheDocument();
  });

  it("resets the demo and reports success", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({ mode: "demo" });
    renderWithAuth(<DemoBanner />, auth);
    await user.click(screen.getByRole("button", { name: /Reset demo/i }));
    await waitFor(() => expect(auth.resetDemo).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Demo workspace reset to the starting project.",
    );
  });

  it("shows reset errors without leaving the demo", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({
      mode: "demo",
      resetDemo: vi.fn(async () => ({ error: "Browser storage is full." })),
    });
    renderWithAuth(<DemoBanner />, auth);
    await user.click(screen.getByRole("button", { name: /Reset demo/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Browser storage is full.");
    expect(auth.exitDemo).not.toHaveBeenCalled();
  });

  it("exits the demo and returns to the public landing page", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({ mode: "demo" });
    renderWithAuth(<DemoBanner />, auth);
    await user.click(screen.getByRole("button", { name: /Exit Demo/i }));
    await waitFor(() => expect(auth.exitDemo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/"));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("stays hidden for guest and registered sessions", () => {
    const guest = renderWithAuth(<DemoBanner />, makeAuth());
    expect(screen.queryByRole("region", { name: "DEMO session" })).not.toBeInTheDocument();
    guest.unmount();

    const registered = makeAuth({
      mode: "registered",
      user: { id: "user-1", email: "student@example.com", emailVerified: true },
    });
    renderWithAuth(<DemoBanner />, registered);
    expect(screen.queryByRole("region", { name: "DEMO session" })).not.toBeInTheDocument();
  });

  it("identifies demo mode in page notices", () => {
    renderWithAuth(<AccountModeNotice />, makeAuth({ mode: "demo" }));
    expect(screen.getByText("DEMO session")).toBeInTheDocument();
    expect(screen.getByText(/public demo workspace/i)).toBeInTheDocument();
  });
});
