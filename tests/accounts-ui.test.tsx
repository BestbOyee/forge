import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeProject } from "./fixtures";
import { LocalStorageProjectRepository } from "@/lib/storage/project-repository";
import {
  AuthContext,
  type AuthContextValue,
} from "@/components/auth/auth-context";
import { AccountMenu } from "@/components/auth/account-menu";
import { ProjectSettings } from "@/components/workflow/project-settings";
import { AccountModeNotice } from "@/components/auth/account-mode-notice";
import { AccountView } from "@/components/auth/account-view";
import { MigrationGate } from "@/components/auth/migration-gate";
import { GuestImportCard } from "@/components/auth/guest-import-card";
import { getMigrationDecision, setMigrationDecision } from "@/lib/migration/guest-import";

const navState = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

const actions = vi.hoisted(() => ({
  signInWithEmail: vi.fn(),
  signUpWithEmail: vi.fn(),
  resendVerificationEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => navState.params,
  usePathname: () => "/account",
  useRouter: () => ({
    push: navState.push,
    replace: navState.replace,
    refresh: navState.refresh,
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/lib/auth/actions", () => actions);

const REGISTERED_USER = {
  id: "user-1",
  email: "student@example.com",
  emailVerified: true,
};

function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    ready: true,
    configured: true,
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

function renderWithAuth(ui: ReactNode, auth: AuthContextValue = makeAuth()) {
  return { auth, ...render(<AuthContext value={auth}>{ui}</AuthContext>) };
}

function submitButton(name: string): HTMLButtonElement {
  const matches = screen
    .getAllByRole("button", { name })
    .filter((button) => button.getAttribute("type") === "submit");
  if (matches.length !== 1) {
    throw new Error(`Expected one submit button named ${name}, found ${matches.length}`);
  }
  return matches[0] as HTMLButtonElement;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  window.localStorage.clear();
  navState.params = new URLSearchParams();
  navState.push.mockReset();
  navState.replace.mockReset();
  navState.refresh.mockReset();
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.signOut.mockResolvedValue({ ok: true });
});

describe("account menu and guest indicator", () => {
  it("shows a visible guest indicator and the Guest / Sign in / Create account menu", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountMenu />);

    const trigger = screen.getByRole("button", { name: /Current mode: Guest/i });
    expect(trigger).toHaveTextContent("Guest");
    expect(screen.queryByText("Guest mode")).not.toBeInTheDocument();

    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: /Guest account menu/i })).toBeInTheDocument();
    expect(screen.getByText("Guest mode")).toBeInTheDocument();
    expect(screen.getByText(/do not sync to other devices/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create account/i })).toHaveAttribute(
      "href",
      "/account?mode=signup",
    );
    expect(screen.getByRole("link", { name: /Create account/i })).toHaveFocus();
    expect(screen.getByRole("link", { name: /Sign in/i })).toHaveAttribute(
      "href",
      "/account?mode=signin",
    );
    expect(screen.getByRole("link", { name: /Continue as guest/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );

    await user.keyboard("{Escape}");
    expect(screen.queryByText("Guest mode")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("shows account-aware storage wording in Project Settings", () => {
    renderWithAuth(
      <ProjectSettings project={makeProject()} onSave={async () => "saved"} />,
      makeAuth({ user: REGISTERED_USER, mode: "registered" }),
    );
    expect(screen.getByText("Cloud account")).toBeInTheDocument();
    expect(screen.getByText(/saved to your account/i)).toBeInTheDocument();
    expect(screen.queryByText("Local browser storage")).not.toBeInTheDocument();
  });

  it("shows the registered user's email and signs out from the account menu", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({ user: REGISTERED_USER, mode: "registered" });
    renderWithAuth(<AccountMenu />, auth);

    const trigger = screen.getByRole("button", {
      name: /Account menu for student@example.com/i,
    });
    await user.click(trigger);
    expect(screen.getByText("student@example.com")).toBeInTheDocument();
    expect(screen.getByText(/saved to your account/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(navState.push).toHaveBeenCalledWith("/projects");
    expect(navState.refresh).toHaveBeenCalled();
  });

  it("shows a sign-out error instead of leaving the page", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({
      user: REGISTERED_USER,
      mode: "registered",
      signOut: vi.fn(async () => ({ error: "Could not sign out right now." })),
    });
    renderWithAuth(<AccountMenu />, auth);
    await user.click(
      screen.getByRole("button", { name: /Account menu for student@example.com/i }),
    );
    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not sign out right now.");
    expect(navState.push).not.toHaveBeenCalled();
  });

  it("shows expired-session notice and a sign-in-again link", async () => {
    const user = userEvent.setup();
    renderWithAuth(
      <AccountMenu />,
      makeAuth({
        user: REGISTERED_USER,
        mode: "registered",
        notice: "Your session has expired. Sign in again to save changes to your account.",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: /Account menu for student@example.com/i }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("session has expired");
    expect(screen.getByRole("link", { name: /Sign in again/i })).toHaveAttribute(
      "href",
      "/account?mode=signin",
    );
  });
});

describe("account mode notice", () => {
  it("identifies guest mode and never claims automatic sync", () => {
    renderWithAuth(<AccountModeNotice showRegistered />);
    expect(screen.getByText("Guest mode")).toBeInTheDocument();
    expect(screen.getByText(/saved in this browser only/i)).toBeInTheDocument();
    expect(screen.getByText(/do not sync to other devices/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create an account/i })).toBeInTheDocument();
  });

  it("shows cloud account status for registered users", () => {
    renderWithAuth(
      <AccountModeNotice showRegistered />,
      makeAuth({ user: REGISTERED_USER, mode: "registered" }),
    );
    expect(screen.getByText("Cloud account")).toBeInTheDocument();
    expect(screen.getByText(/student@example.com/)).toBeInTheDocument();
  });
});

describe("account page forms", () => {
  it("validates sign-in fields, shows clear errors, and opens projects after sign-in", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountView />);

    await user.click(submitButton("Sign in"));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(actions.signInWithEmail).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Email"), "student@example.com");
    await user.type(screen.getByLabelText("Password"), "longenough1");
    actions.signInWithEmail.mockResolvedValueOnce({
      ok: false,
      error: "Email or password is incorrect.",
      needsVerification: false,
    });
    await user.click(submitButton("Sign in"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");

    actions.signInWithEmail.mockResolvedValueOnce({ ok: true });
    await user.click(submitButton("Sign in"));
    await waitFor(() => expect(navState.replace).toHaveBeenCalledWith("/projects"));
    expect(navState.refresh).toHaveBeenCalled();
  });

  it("shows verification resend controls for an unverified email", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountView />);
    await user.type(screen.getByLabelText("Email"), "student@example.com");
    await user.type(screen.getByLabelText("Password"), "longenough1");
    actions.signInWithEmail.mockResolvedValueOnce({
      ok: false,
      error: "Verify your email before signing in. Check your inbox for the verification link.",
      needsVerification: true,
      email: "student@example.com",
    });
    await user.click(submitButton("Sign in"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Verify your email");

    actions.resendVerificationEmail.mockResolvedValueOnce({
      ok: true,
      message: "Verification email sent. Check your inbox.",
    });
    await user.click(screen.getByRole("button", { name: /Resend verification email/i }));
    expect(await screen.findByRole("status")).toHaveTextContent("Verification email sent");
    expect(actions.resendVerificationEmail).toHaveBeenCalledWith("student@example.com");
  });

  it("validates sign-up, handles duplicate email, and shows email verification instructions", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountView />);
    await user.click(screen.getByRole("button", { name: /^Create account$/ }));

    await user.type(screen.getByLabelText("Email"), "student@example.com");
    await user.type(screen.getByLabelText("Password"), "longenough1");
    await user.type(screen.getByLabelText("Confirm password"), "different1");
    await user.click(submitButton("Create account"));
    expect(screen.getByText("The two passwords do not match.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Confirm password"));
    await user.type(screen.getByLabelText("Confirm password"), "longenough1");
    actions.signUpWithEmail.mockResolvedValueOnce({
      ok: false,
      error: "An account with this email already exists. Sign in instead.",
    });
    await user.click(submitButton("Create account"));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");

    actions.signUpWithEmail.mockResolvedValueOnce({
      ok: true,
      needsVerification: true,
      message: "Check your email for a verification link. Verify your address, then sign in to your account.",
    });
    await user.click(submitButton("Create account"));
    expect(await screen.findByRole("heading", { name: "Verify your email" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Check your email");
    expect(screen.getByRole("button", { name: /Resend verification email/i })).toBeInTheDocument();
  });

  it("opens projects immediately when sign-up returns a session", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountView />);
    await user.click(screen.getByRole("button", { name: /^Create account$/ }));
    await user.type(screen.getByLabelText("Email"), "new@example.com");
    await user.type(screen.getByLabelText("Password"), "longenough1");
    await user.type(screen.getByLabelText("Confirm password"), "longenough1");
    actions.signUpWithEmail.mockResolvedValueOnce({ ok: true, needsVerification: false });
    await user.click(submitButton("Create account"));
    await waitFor(() => expect(navState.replace).toHaveBeenCalledWith("/projects"));
  });

  it("requests a password reset link with validation", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountView />);
    await user.click(screen.getByRole("button", { name: /Forgot password\?/i }));
    expect(screen.getByRole("heading", { name: "Reset password" })).toBeInTheDocument();
    expect(navState.replace).toHaveBeenCalledWith("/account?mode=reset", { scroll: false });

    await user.click(submitButton("Send reset link"));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "student@example.com");
    actions.requestPasswordReset.mockResolvedValueOnce({
      ok: true,
      message: "If an account exists for that email, a password reset link is on its way.",
    });
    await user.click(submitButton("Send reset link"));
    expect(await screen.findByRole("status")).toHaveTextContent("password reset link");
    expect(actions.requestPasswordReset).toHaveBeenCalledWith("student@example.com");
  });

  it("sets a new password from a recovery session", async () => {
    const user = userEvent.setup();
    navState.params = new URLSearchParams("mode=new-password");
    renderWithAuth(
      <AccountView />,
      makeAuth({ user: REGISTERED_USER, mode: "registered" }),
    );
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("New password"), "newpassword1");
    await user.type(screen.getByLabelText("Confirm new password"), "newpassword1");
    actions.updatePassword.mockResolvedValueOnce({
      ok: true,
      message: "Your password has been updated.",
    });
    await user.click(submitButton("Update password"));
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(actions.updatePassword).toHaveBeenCalledWith("newpassword1");
    expect(screen.getByRole("button", { name: /Go to My Projects/i })).toBeInTheDocument();
  });

  it("shows signed-in status and sign-out on the account page", async () => {
    const user = userEvent.setup();
    const auth = makeAuth({ user: REGISTERED_USER, mode: "registered" });
    renderWithAuth(<AccountView />, auth);
    expect(screen.getByRole("heading", { name: "Signed in" })).toBeInTheDocument();
    expect(screen.getByText("student@example.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to My Projects" })).toHaveAttribute(
      "href",
      "/projects",
    );

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    await waitFor(() => expect(navState.replace).toHaveBeenCalledWith("/projects"));
  });

  it("identifies guest mode and offers a continue-as-guest entry point", () => {
    renderWithAuth(<AccountView />);
    expect(screen.getByText("No account needed")).toBeInTheDocument();
    expect(screen.getByText(/do not sync to other devices/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue as guest/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    const options = screen.getByRole("group", { name: "Account options" });
    expect(within(options).getByRole("button", { name: "Sign in" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(options).getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });
});

describe("guest-to-account migration interface", () => {
  async function seedGuestProjects(count = 2) {
    const local = new LocalStorageProjectRepository();
    const projects = Array.from({ length: count }, (_, index) =>
      makeProject({ id: `guest-${index + 1}`, title: `Guest project ${index + 1}` }),
    );
    for (const project of projects) await local.save(project);
    return { local, projects };
  }

  it("asks before importing and clears only verified local copies", async () => {
    const user = userEvent.setup();
    const { local } = await seedGuestProjects(2);
    const refreshProjects = vi.fn();
    const auth = makeAuth({
      user: REGISTERED_USER,
      mode: "registered",
      refreshProjects,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          results: [
            { id: "guest-1", status: "imported", verified: true },
            { id: "guest-2", status: "conflict", verified: false },
          ],
          summary: { imported: 1, duplicates: 0, conflicts: 1, failed: 0 },
        }),
      ),
    );

    renderWithAuth(<MigrationGate />, auth);
    const dialog = await screen.findByRole("dialog", { name: "Import your guest projects?" });
    expect(within(dialog).getByText(/You have 2 guest projects/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Import 2 projects" }));
    expect(await within(dialog).findByText("Import finished with notes")).toBeInTheDocument();
    expect(await local.get("guest-1")).toBeNull();
    expect(await local.get("guest-2")).not.toBeNull();
    expect(refreshProjects).toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getMigrationDecision(REGISTERED_USER.id)).toBe("completed");
    vi.unstubAllGlobals();
  });

  it("preserves guest data on failed migration and allows retry", async () => {
    const user = userEvent.setup();
    const { local } = await seedGuestProjects(1);
    const refreshProjects = vi.fn();
    const auth = makeAuth({
      user: REGISTERED_USER,
      mode: "registered",
      refreshProjects,
    });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        jsonResponse({
          results: [{ id: "guest-1", status: "imported", verified: true }],
          summary: { imported: 1, duplicates: 0, conflicts: 0, failed: 0 },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithAuth(<MigrationGate />, auth);
    const dialog = await screen.findByRole("dialog", { name: "Import your guest projects?" });
    await user.click(within(dialog).getByRole("button", { name: "Import 1 project" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /removed from this browser|still in this browser/i,
    );
    expect(await local.get("guest-1")).not.toBeNull();
    expect(getMigrationDecision(REGISTERED_USER.id)).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByText("Import complete")).toBeInTheDocument();
    expect(await local.get("guest-1")).toBeNull();
    expect(refreshProjects).toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(getMigrationDecision(REGISTERED_USER.id)).toBe("completed");
    vi.unstubAllGlobals();
  });

  it("lets the student keep guest projects in this browser", async () => {
    const user = userEvent.setup();
    const { local } = await seedGuestProjects(1);
    renderWithAuth(
      <MigrationGate />,
      makeAuth({ user: REGISTERED_USER, mode: "registered" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Import your guest projects?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Keep them in this browser" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await local.get("guest-1")).not.toBeNull();
    expect(getMigrationDecision(REGISTERED_USER.id)).toBe("declined");
  });

  it("does not prompt again after a decision was saved", async () => {
    const { local } = await seedGuestProjects(1);
    expect(await local.list()).toHaveLength(1);
    setMigrationDecision(REGISTERED_USER.id, "declined");
    renderWithAuth(
      <MigrationGate />,
      makeAuth({ user: REGISTERED_USER, mode: "registered" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("offers a manual import card on the account page", async () => {
    const user = userEvent.setup();
    const { local } = await seedGuestProjects(1);
    const refreshProjects = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          results: [{ id: "guest-1", status: "imported", verified: true }],
          summary: { imported: 1, duplicates: 0, conflicts: 0, failed: 0 },
        }),
      ),
    );
    renderWithAuth(
      <GuestImportCard />,
      makeAuth({ user: REGISTERED_USER, mode: "registered", refreshProjects }),
    );
    expect(await screen.findByText("Guest projects in this browser")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Import guest projects to account/i }),
    );
    expect(await screen.findByText(/1 imported into your account/i)).toBeInTheDocument();
    expect(await local.list()).toHaveLength(0);
    expect(refreshProjects).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("public demo account interface", () => {
  it("offers Demo account from the guest menu while keeping guest, sign-in, and create-account options", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountMenu />);
    await user.click(screen.getByRole("button", { name: /Current mode: Guest/i }));
    expect(screen.getByRole("link", { name: /Demo account/i })).toHaveAttribute(
      "href",
      "/account?mode=demo",
    );
    expect(screen.getByRole("link", { name: /Continue as guest/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create account/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign in/i })).toBeInTheDocument();
  });

  it("labels a demo account menu clearly", async () => {
    const user = userEvent.setup();
    renderWithAuth(<AccountMenu />, makeAuth({ mode: "demo" }));
    const trigger = screen.getByRole("button", {
      name: /Demo account menu\. Current session: DEMO/i,
    });
    expect(trigger).toHaveTextContent("DEMO");
    await user.click(trigger);
    expect(screen.getByText("Public demo workspace")).toBeInTheDocument();
    expect(screen.getByText(/isolated from guest and registered projects/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Demo account page/i })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("logs in from the dedicated demo form and shows credential errors", async () => {
    const user = userEvent.setup();
    navState.params = new URLSearchParams("mode=demo");
    const enterDemo = vi.fn(async () => ({ error: null as string | null }));
    const auth = makeAuth({ enterDemo });
    renderWithAuth(<AccountView />, auth);

    expect(screen.getByRole("heading", { name: "Demo account" })).toBeInTheDocument();
    expect(screen.getByText(/Do not store private data/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue as guest/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(screen.getByRole("button", { name: /Create account/i })).toBeInTheDocument();

    await user.click(submitButton("Enter demo workspace"));
    expect(screen.getByText("Enter the demo username.")).toBeInTheDocument();
    expect(screen.getByText("Enter the demo password.")).toBeInTheDocument();
    expect(enterDemo).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Username"), "DEMO");
    await user.type(screen.getByLabelText("Password"), "WRONG");
    enterDemo.mockResolvedValueOnce({
      error: "Demo username or password is incorrect. Use DEMO / DEMO.",
    });
    await user.click(submitButton("Enter demo workspace"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Demo username or password is incorrect");
    expect(enterDemo).toHaveBeenCalledWith("DEMO", "WRONG");
    expect(navState.replace).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "DEMO");
    enterDemo.mockResolvedValueOnce({ error: null });
    await user.click(submitButton("Enter demo workspace"));
    await waitFor(() => expect(enterDemo).toHaveBeenLastCalledWith("DEMO", "DEMO"));
    await waitFor(() =>
      expect(navState.replace).toHaveBeenCalledWith("/projects/demo-campus-rover"),
    );
  });

  it("hides account settings and shows the isolated demo state while DEMO is active", () => {
    navState.params = new URLSearchParams("mode=signin");
    renderWithAuth(<AccountView />, makeAuth({ mode: "demo" }));
    expect(screen.getByRole("heading", { name: "Demo workspace active" })).toBeInTheDocument();
    expect(screen.getByText(/Account settings are hidden/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sign out/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create account" })).not.toBeInTheDocument();
  });
});
