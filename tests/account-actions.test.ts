import { beforeEach, describe, expect, it, vi } from "vitest";

const browserMock = vi.hoisted(() => ({
  getSupabaseBrowserClient: vi.fn(),
  isSupabaseConfigured: vi.fn(() => true),
}));

vi.mock("@/lib/supabase/browser", () => browserMock);

import {
  requestPasswordReset,
  resendVerificationEmail,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  updatePassword,
} from "@/lib/auth/actions";

function fakeAuthClient(overrides: Record<string, ReturnType<typeof vi.fn>> = {}) {
  const auth = {
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    resend: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    ...overrides,
  };
  return { auth };
}

beforeEach(() => {
  browserMock.getSupabaseBrowserClient.mockReset();
  browserMock.getSupabaseBrowserClient.mockReturnValue(fakeAuthClient());
});

describe("account auth actions", () => {
  it("returns a clear message when accounts are not configured", async () => {
    browserMock.getSupabaseBrowserClient.mockReturnValue(null);
    const result = await signInWithEmail("student@example.com", "longenough1");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Accounts are not available");
      expect(result.error).toContain("guest");
    }
  });

  it("signs in with email and password and maps invalid credentials", async () => {
    const client = fakeAuthClient();
    browserMock.getSupabaseBrowserClient.mockReturnValue(client);
    client.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: { access_token: "token" }, user: { id: "user-1" } },
      error: null,
    });
    expect(await signInWithEmail(" student@example.com ", "longenough1")).toEqual({ ok: true });
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "student@example.com",
      password: "longenough1",
    });

    client.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });
    const failed = await signInWithEmail("student@example.com", "wrongpass1");
    expect(failed).toEqual({
      ok: false,
      error: "Email or password is incorrect.",
      needsVerification: false,
      email: undefined,
    });
  });

  it("reports unverified email sign-in so the user can resend verification", async () => {
    const client = fakeAuthClient();
    browserMock.getSupabaseBrowserClient.mockReturnValue(client);
    client.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });
    const failed = await signInWithEmail("student@example.com", "longenough1");
    expect(failed).toMatchObject({
      ok: false,
      needsVerification: true,
      email: "student@example.com",
    });
    if (!failed.ok) expect(failed.error).toContain("Verify your email");

    client.auth.resend.mockResolvedValueOnce({ data: {}, error: null });
    const resent = await resendVerificationEmail("student@example.com");
    expect(resent.ok).toBe(true);
    expect(client.auth.resend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "signup",
        email: "student@example.com",
        options: expect.objectContaining({
          emailRedirectTo: expect.stringContaining("/auth/callback?next=%2Fprojects"),
        }),
      }),
    );
  });

  it("creates accounts, handles duplicate emails, and reports when email verification is required", async () => {
    const client = fakeAuthClient();
    browserMock.getSupabaseBrowserClient.mockReturnValue(client);

    client.auth.signUp.mockResolvedValueOnce({
      data: { user: { id: "user-1", identities: [{ id: "identity" }] }, session: null },
      error: null,
    });
    const verify = await signUpWithEmail("student@example.com", "longenough1");
    expect(verify.ok).toBe(true);
    expect(verify).toMatchObject({ needsVerification: true });
    expect(client.auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "student@example.com",
        password: "longenough1",
        options: expect.objectContaining({
          emailRedirectTo: expect.stringContaining("/auth/callback?next=%2Fprojects"),
        }),
      }),
    );

    client.auth.signUp.mockResolvedValueOnce({
      data: { user: { id: "user-1", identities: [] }, session: null },
      error: null,
    });
    const duplicate = await signUpWithEmail("student@example.com", "longenough1");
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.error).toContain("already exists");

    client.auth.signUp.mockResolvedValueOnce({
      data: { user: { id: "user-1", identities: [] }, session: null },
      error: { code: "user_already_exists", message: "User already registered" },
    });
    const duplicateError = await signUpWithEmail("student@example.com", "longenough1");
    expect(duplicateError.ok).toBe(false);
    if (!duplicateError.ok) expect(duplicateError.error).toContain("already exists");

    client.auth.signUp.mockResolvedValueOnce({
      data: { user: { id: "user-2", identities: [{ id: "id" }] }, session: { access_token: "t" } },
      error: null,
    });
    const immediate = await signUpWithEmail("new@example.com", "longenough1");
    expect(immediate).toEqual({ ok: true, needsVerification: false });
  });

  it("requests password reset, updates password, and maps expired reset sessions", async () => {
    const client = fakeAuthClient();
    browserMock.getSupabaseBrowserClient.mockReturnValue(client);
    client.auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null });
    const reset = await requestPasswordReset("student@example.com");
    expect(reset.ok).toBe(true);
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      "student@example.com",
      {
        redirectTo: expect.stringContaining(
          "/auth/callback?next=%2Faccount%3Fmode%3Dnew-password",
        ),
      },
    );

    client.auth.updateUser.mockResolvedValueOnce({ data: {}, error: null });
    const updated = await updatePassword("newpassword1");
    expect(updated).toEqual({ ok: true, message: "Your password has been updated." });
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password: "newpassword1" });

    client.auth.updateUser.mockResolvedValueOnce({
      data: {},
      error: { name: "AuthSessionMissingError", message: "Auth session missing!" },
    });
    const expired = await updatePassword("newpassword1");
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.error).toContain("reset link has expired");
  });

  it("signs out and clears the local session when the account service is unreachable", async () => {
    const client = fakeAuthClient();
    browserMock.getSupabaseBrowserClient.mockReturnValue(client);
    client.auth.signOut.mockResolvedValueOnce({ error: null });
    expect(await signOut()).toEqual({ ok: true });
    expect(client.auth.signOut).toHaveBeenCalledTimes(1);

    client.auth.signOut.mockReset();
    client.auth.signOut
      .mockResolvedValueOnce({ error: { message: "fetch failed" } })
      .mockResolvedValueOnce({ error: null });
    expect(await signOut()).toEqual({ ok: true });
    expect(client.auth.signOut).toHaveBeenLastCalledWith({ scope: "local" });
  });
});
