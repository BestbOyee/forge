import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "./fixtures";
import {
  LocalStorageProjectRepository,
  ProjectConflictError,
  ProjectSessionExpiredError,
  ProjectStorageError,
  getProjectRepository,
} from "@/lib/storage/project-repository";
import { getProjectStorageScope, hasActiveAccountSession } from "@/lib/auth/session-scope";
import {
  hasAuthCookie,
  getSupabaseAuthStorageKey,
  getSupabaseConfig,
  isAuthCookieName,
} from "@/lib/supabase/config";
import {
  GuestImportError,
  getMigrationDecision,
  importGuestProjects,
  readGuestProjects,
  setMigrationDecision,
} from "@/lib/migration/guest-import";
import {
  mapAuthError,
  validateEmail,
  validateNewPassword,
  validatePassword,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth/validation";

const SUPABASE_URL = "https://testproject.supabase.co";
const SUPABASE_KEY = "sb_publishable_test_key";
const AUTH_COOKIE = "sb-testproject-auth-token";

function stubSupabaseEnv() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);
}

function clearAuthEnv() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
}

function clearCookies() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  window.localStorage.clear();
  clearCookies();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearCookies();
});

describe("auth input validation", () => {
  it("validates email and password inputs with clear messages", () => {
    expect(validateEmail("")).toBe("Enter your email address.");
    expect(validateEmail("not-an-email")).toContain("valid email");
    expect(validateEmail("student@example.com")).toBeNull();
    expect(validatePassword("")).toBe("Enter your password.");
    expect(validatePassword("short")).toContain("at least 8");
    expect(validatePassword("longenough1")).toBeNull();

    expect(validateSignInInput("bad", "")).toEqual({
      email: expect.stringContaining("valid email"),
      password: "Enter your password.",
    });
    expect(validateSignInInput("student@example.com", "secret")).toEqual({});

    const signUpErrors = validateSignUpInput("student@example.com", "longenough1", "different1");
    expect(signUpErrors.confirmPassword).toBe("The two passwords do not match.");
    expect(validateSignUpInput("student@example.com", "short", "short").password).toContain(
      "at least 8",
    );
    expect(validateNewPassword("longenough1", "longenough1")).toEqual({});
    expect(validateNewPassword("longenough1", "otherpass1").confirmPassword).toContain("do not match");
  });

  it("maps Supabase auth errors to concise, safe messages", () => {
    expect(mapAuthError({ code: "invalid_credentials", message: "Invalid login credentials" }, "signIn")).toBe(
      "Email or password is incorrect.",
    );
    expect(mapAuthError({ code: "email_not_confirmed", message: "Email not confirmed" }, "signIn")).toContain(
      "Verify your email",
    );
    expect(
      mapAuthError({ code: "user_already_exists", message: "User already registered" }, "signUp"),
    ).toContain("already exists");
    expect(mapAuthError({ code: "weak_password", message: "Password is too weak" }, "signUp")).toContain(
      "too weak",
    );
    expect(
      mapAuthError({ code: "over_email_send_rate_limit", message: "Email rate limit exceeded" }, "reset"),
    ).toContain("Too many attempts");
    expect(mapAuthError({ code: "otp_expired", message: "Email link is invalid or has expired" }, "reset")).toContain(
      "invalid or has expired",
    );
    expect(
      mapAuthError({ name: "AuthRetryableFetchError", message: "fetch failed" }, "signIn"),
    ).toContain("Guest mode still works");
    expect(
      mapAuthError(
        { name: "AuthSessionMissingError", code: "session_not_found", message: "Auth session missing!" },
        "updatePassword",
      ),
    ).toContain("reset link has expired");
    const unknown = mapAuthError(new Error("internal secret details"), "signIn");
    expect(unknown).toBe("The account request failed. Please try again.");
    expect(unknown).not.toContain("secret");
  });
});

describe("supabase config and auth cookie detection", () => {
  it("treats missing or malformed configuration as unavailable", () => {
    clearAuthEnv();
    expect(getSupabaseConfig()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not a url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);
    expect(getSupabaseConfig()).toBeNull();
    stubSupabaseEnv();
    expect(getSupabaseConfig()).toEqual({ url: SUPABASE_URL, anonKey: SUPABASE_KEY });
    expect(getSupabaseAuthStorageKey()).toBe(AUTH_COOKIE);
  });

  it("detects the session cookie and chunks but not PKCE verifier cookies", () => {
    const key = AUTH_COOKIE;
    expect(hasAuthCookie([key], key)).toBe(true);
    expect(hasAuthCookie([`${key}.0`, `${key}.1`], key)).toBe(true);
    expect(hasAuthCookie([`${key}-code-verifier`], key)).toBe(false);
    expect(hasAuthCookie([`${key}-flows-code-verifier`], key)).toBe(false);
    expect(isAuthCookieName(`${key}.01`, key)).toBe(false);
    expect(getSupabaseAuthStorageKey(null)).toBeNull();
  });

  it("selects guest scope when no session cookie or no configuration exists", () => {
    clearAuthEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    expect(getProjectStorageScope()).toBe("guest");
    expect(hasActiveAccountSession()).toBe(false);

    stubSupabaseEnv();
    clearCookies();
    expect(getProjectStorageScope()).toBe("guest");
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    expect(getProjectStorageScope()).toBe("cloud");
    expect(hasActiveAccountSession()).toBe(true);
  });
});

describe("scoped project repository", () => {
  it("keeps guest projects in localStorage and preserves them across instances", async () => {
    clearAuthEnv();
    clearCookies();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const project = makeProject({ id: "guest-local-1" });

    await getProjectRepository().save(project);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await new LocalStorageProjectRepository().list()).toEqual([project]);
    expect(await getProjectRepository().list()).toEqual([project]);

    // Simulate a later browser session with fresh repository instances.
    expect(await new LocalStorageProjectRepository().get("guest-local-1")).toEqual(project);
  });

  it("routes signed-in operations through authenticated API routes", async () => {
    stubSupabaseEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    const project = makeProject({ id: "cloud-1" });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url === "/api/projects" && method === "GET") {
        return jsonResponse({ projects: [project] });
      }
      if (url === "/api/projects/cloud-1" && method === "GET") {
        return jsonResponse({ project });
      }
      if (url === "/api/projects/cloud-1" && method === "PUT") {
        const body = JSON.parse(String(init?.body));
        return jsonResponse({ project: body.project });
      }
      if (url === "/api/projects/cloud-1" && method === "DELETE") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: { code: "NOT_FOUND", message: "missing" } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    const repo = getProjectRepository();

    expect(await repo.list()).toEqual([project]);
    expect(await repo.get("cloud-1")).toEqual(project);
    expect(await repo.save(project, { expectedUpdatedAt: project.updatedAt })).toEqual(project);
    await repo.delete("cloud-1");

    const saveCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(saveCall).toBeTruthy();
    expect(JSON.parse(String(saveCall?.[1]?.body))).toEqual({
      project,
      expectedUpdatedAt: project.updatedAt,
    });
    expect(saveCall?.[1]?.credentials).toBe("same-origin");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );

    const deleteCall = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(deleteCall?.[0]).toBe("/api/projects/cloud-1");
  });

  it("maps conflict, expired session, network failure, and bad responses clearly", async () => {
    stubSupabaseEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    const repo = getProjectRepository();
    const project = makeProject({ id: "cloud-errors" });

    const expiredListener = vi.fn();
    window.addEventListener("forge:session-expired", expiredListener);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { code: "PROJECT_CONFLICT", message: "conflict" } }, 409)),
    );
    await expect(repo.save(project)).rejects.toBeInstanceOf(ProjectConflictError);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { code: "UNAUTHENTICATED", message: "session" } }, 401),
      ),
    );
    await expect(repo.list()).rejects.toBeInstanceOf(ProjectSessionExpiredError);
    expect(expiredListener).toHaveBeenCalledTimes(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(repo.list()).rejects.toThrow(/could not reach cloud storage/i);

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ projects: "wrong" })));
    await expect(repo.list()).rejects.toBeInstanceOf(ProjectStorageError);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { code: "STORAGE_UNAVAILABLE", message: "Try later." } }, 503)),
    );
    await expect(repo.list()).rejects.toThrow("Try later.");
    window.removeEventListener("forge:session-expired", expiredListener);
  });

  it("switches back to guest data immediately after the session cookie is cleared", async () => {
    stubSupabaseEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    const cloudProject = makeProject({ id: "cloud-vs-guest", title: "Cloud copy" });
    const guestProject = makeProject({ id: "cloud-vs-guest", title: "Guest copy" });
    await new LocalStorageProjectRepository().save(guestProject);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ projects: [cloudProject] })),
    );
    expect(await getProjectRepository().list()).toEqual([cloudProject]);

    clearCookies();
    expect(await getProjectRepository().list()).toEqual([guestProject]);
  });
});

describe("guest-to-account import helper", () => {
  async function seedTwoGuestProjects() {
    const local = new LocalStorageProjectRepository();
    const first = makeProject({ id: "guest-1", title: "Guest one" });
    const second = makeProject({ id: "guest-2", title: "Guest two" });
    await local.save(first);
    await local.save(second);
    return { first, second, local };
  }

  it("clears local copies only after verified import and keeps conflicts", async () => {
    const { first, second, local } = await seedTwoGuestProjects();
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        results: [
          { id: first.id, status: "imported", verified: true },
          { id: second.id, status: "conflict", verified: false, message: "kept" },
        ],
        summary: { imported: 1, duplicates: 0, conflicts: 1, failed: 0 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await importGuestProjects("user-a", [first, second]);
    expect(outcome.imported).toBe(1);
    expect(outcome.conflicts).toBe(1);
    expect(outcome.clearedIds).toEqual([first.id]);
    expect(outcome.remainingLocal).toBe(1);
    expect(getMigrationDecision("user-a")).toBeNull();
    expect(await local.get(first.id)).toBeNull();
    expect(await local.get(second.id)).toEqual(second);
    expect(await readGuestProjects()).toEqual([second]);
  });

  it("marks completed after verified imports and identical duplicates", async () => {
    const { first, second, local } = await seedTwoGuestProjects();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          results: [
            { id: first.id, status: "imported", verified: true },
            { id: second.id, status: "duplicate", verified: true },
          ],
          summary: { imported: 1, duplicates: 1, conflicts: 0, failed: 0 },
        }),
      ),
    );

    const outcome = await importGuestProjects("user-b", [first, second]);
    expect(outcome.failed).toBe(0);
    expect(outcome.clearedIds.sort()).toEqual([first.id, second.id].sort());
    expect(outcome.remainingLocal).toBe(0);
    expect(getMigrationDecision("user-b")).toBe("completed");
    expect(await local.list()).toEqual([]);

    setMigrationDecision("user-b", "declined");
    expect(getMigrationDecision("user-b")).toBe("declined");
  });

  it("preserves local guest data when the import request fails", async () => {
    const { first, second, local } = await seedTwoGuestProjects();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(importGuestProjects("user-c", [first, second])).rejects.toBeInstanceOf(
      GuestImportError,
    );
    expect((await local.list()).map((project) => project.id).sort()).toEqual([
      first.id,
      second.id,
    ]);
    expect(getMigrationDecision("user-c")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { code: "STORAGE_UNAVAILABLE", message: "Cloud storage is down." } }, 503),
      ),
    );
    await expect(importGuestProjects("user-c", [first, second])).rejects.toThrow(
      /still in this browser/i,
    );
    expect(await local.list()).toHaveLength(2);
    expect(getMigrationDecision("user-c")).toBeNull();
  });

  it("keeps failed or unverified copies and reports session expiry", async () => {
    const { first, second, local } = await seedTwoGuestProjects();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          results: [
            { id: first.id, status: "imported", verified: true },
            { id: second.id, status: "failed", verified: false },
            { id: "unknown-id", status: "imported", verified: true },
          ],
          summary: { imported: 1, duplicates: 0, conflicts: 0, failed: 1 },
        }),
      ),
    );
    const partial = await importGuestProjects("user-d", [first, second]);
    expect(partial.failed).toBe(1);
    expect(partial.clearedIds).toEqual([first.id]);
    expect(await local.get(second.id)).toEqual(second);
    expect(await local.list()).toHaveLength(1);
    expect(getMigrationDecision("user-d")).toBeNull();

    const expiredListener = vi.fn();
    window.addEventListener("forge:session-expired", expiredListener);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { code: "UNAUTHENTICATED", message: "expired" } }, 401),
      ),
    );
    await expect(importGuestProjects("user-d", [second])).rejects.toThrow(/session has expired/i);
    expect(expiredListener).toHaveBeenCalled();
    expect(await local.get(second.id)).toEqual(second);
    window.removeEventListener("forge:session-expired", expiredListener);
  });

  it("does not call the server when there are no guest projects", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const outcome = await importGuestProjects("user-empty");
    expect(outcome.results).toEqual([]);
    expect(outcome.message).toContain("No guest projects");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
