import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "@/components/auth/auth-provider";
import { useAuth } from "@/components/auth/auth-context";

const browserMock = vi.hoisted(() => ({
  getSupabaseBrowserClient: vi.fn(),
  isSupabaseConfigured: vi.fn(() => true),
}));

vi.mock("@/lib/supabase/browser", () => browserMock);

type AuthCallback = (event: string, session: unknown) => void;

function makeFakeClient(initialSession: unknown = null, verifiedUser: unknown = null) {
  let listener: AuthCallback | null = null;
  const unsubscribe = vi.fn();
  const signOut = vi.fn(async () => ({ error: null }));
  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: initialSession }, error: null })),
      getUser: vi.fn(async () => ({
        data: { user: verifiedUser },
        error: verifiedUser ? null : { name: "AuthSessionMissingError", message: "no session" },
      })),
      onAuthStateChange: vi.fn((callback: AuthCallback) => {
        listener = callback;
        return { data: { subscription: { unsubscribe } } };
      }),
      signOut,
    },
  };
  return {
    client,
    emit(event: string, session: unknown) {
      listener?.(event, session);
    },
    signOut,
    unsubscribe,
  };
}

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <span data-testid="mode">{auth.mode}</span>
      <span data-testid="email">{auth.user?.email ?? "none"}</span>
      <span data-testid="revision">{auth.revision}</span>
      <button type="button" onClick={() => void auth.signOut()}>
        Sign out
      </button>
    </div>
  );
}

beforeEach(() => {
  browserMock.getSupabaseBrowserClient.mockReset();
  browserMock.isSupabaseConfigured.mockReset();
  browserMock.isSupabaseConfigured.mockReturnValue(true);
});

describe("AuthProvider", () => {
  it("stays in guest mode when accounts are not configured", async () => {
    browserMock.isSupabaseConfigured.mockReturnValue(false);
    browserMock.getSupabaseBrowserClient.mockReturnValue(null);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("guest"));
    expect(screen.getByTestId("email")).toHaveTextContent("none");
  });

  it("restores a registered session and updates on sign-in and sign-out events", async () => {
    const session = { user: { id: "user-1", email: "student@example.com", email_confirmed_at: "2026-12-29T00:00:00Z" } };
    const fake = makeFakeClient(session, session.user);
    browserMock.getSupabaseBrowserClient.mockReturnValue(fake.client);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("registered"));
    expect(screen.getByTestId("email")).toHaveTextContent("student@example.com");

    fake.emit("SIGNED_OUT", null);
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("guest"));
    expect(Number(screen.getByTestId("revision").textContent)).toBeGreaterThanOrEqual(1);

    const newUser = { id: "user-2", email: "new@example.com", email_confirmed_at: null };
    fake.emit("SIGNED_IN", { user: newUser });
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("registered"));
    expect(screen.getByTestId("email")).toHaveTextContent("new@example.com");
  });

  it("signs out through the account action", async () => {
    const session = { user: { id: "user-1", email: "student@example.com", email_confirmed_at: "2026-12-29T00:00:00Z" } };
    const fake = makeFakeClient(session, session.user);
    browserMock.getSupabaseBrowserClient.mockReturnValue(fake.client);
    const user = userEvent.setup();

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("registered"));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(fake.signOut).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("guest"));
  });

  it("keeps guest mode available when the account service cannot be reached", async () => {
    const fake = makeFakeClient(null, null);
    fake.client.auth.getSession.mockRejectedValueOnce(new Error("Failed to fetch"));
    browserMock.getSupabaseBrowserClient.mockReturnValue(fake.client);

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("guest"));
    expect(fake.client.auth.getUser).not.toHaveBeenCalled();
  });
});
