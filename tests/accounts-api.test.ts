import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { EngineeringProject } from "@/types/project";
import { makeProject } from "./fixtures";
import { FakeSupabase } from "./fake-supabase";

const authMock = vi.hoisted(() => ({
  getServerAuth: vi.fn(),
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getServerAuth: authMock.getServerAuth,
  createSupabaseServerClient: authMock.createSupabaseServerClient,
}));

import { GET as listGET } from "@/app/api/projects/route";
import {
  GET as projectGET,
  PUT as projectPUT,
  DELETE as projectDELETE,
} from "@/app/api/projects/[projectId]/route";
import { POST as importPOST } from "@/app/api/projects/import/route";
import { GET as callbackGET } from "@/app/auth/callback/route";

const USER_A = { id: "11111111-1111-4111-8111-111111111111", email: "alice@example.com" };
const USER_B = { id: "22222222-2222-4222-8222-222222222222", email: "bob@example.com" };
const TIME_A = "2026-12-29T10:00:00.000Z";
const TIME_B = "2026-12-29T11:00:00.000Z";

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function params(projectId: string) {
  return { params: Promise.resolve({ projectId }) };
}

function authenticate(fake: FakeSupabase, user: { id: string; email: string } = USER_A) {
  fake.currentUserId = user.id;
  authMock.getServerAuth.mockResolvedValue({
    status: "authenticated",
    supabase: fake.asClient(),
    user,
  });
}

function makeRichProject(id: string, overrides: Partial<EngineeringProject> = {}): EngineeringProject {
  return {
    ...makeProject({ id, ...overrides }),
    buildBlueprint: {
      revision: 4,
      tasks: [{ id: "task-1", title: "Wire the sensor", status: "completed" }],
    } as unknown as EngineeringProject["buildBlueprint"],
    experiments: [
      { id: "exp-1", name: "Baseline run", simulationId: "dc-motor" },
    ] as unknown as EngineeringProject["experiments"],
    buildWorkspace: {
      measurements: [{ id: "m-1", name: "Supply voltage", value: 5, unit: "V" }],
      issues: [],
      tests: [],
    } as unknown as EngineeringProject["buildWorkspace"],
    taskHistory: [{ taskId: "task-1", action: "completed" }] as unknown as EngineeringProject["taskHistory"],
  };
}

beforeEach(() => {
  authMock.getServerAuth.mockReset();
  authMock.createSupabaseServerClient.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.unstubAllEnvs();
});

describe("project API authentication", () => {
  it("rejects anonymous, unavailable, and unconfigured servers without touching data", async () => {
    const fake = new FakeSupabase();
    const project = makeProject({ id: "proj-auth" });

    authMock.getServerAuth.mockResolvedValue({
      status: "anonymous",
      supabase: fake.asClient(),
      user: null,
    });
    expect((await listGET()).status).toBe(401);
    expect((await projectGET(jsonRequest("/api/projects/proj-auth", "GET"), params("proj-auth"))).status).toBe(401);
    expect(
      (await projectPUT(jsonRequest("/api/projects/proj-auth", "PUT", { project }), params("proj-auth"))).status,
    ).toBe(401);
    expect(
      (await projectDELETE(jsonRequest("/api/projects/proj-auth", "DELETE"), params("proj-auth"))).status,
    ).toBe(401);
    expect(
      (await importPOST(jsonRequest("/api/projects/import", "POST", { projects: [project] }))).status,
    ).toBe(401);
    expect(fake.rows).toHaveLength(0);

    authMock.getServerAuth.mockResolvedValue({
      status: "unavailable",
      supabase: null,
      user: null,
    });
    const unavailable = await listGET();
    expect(unavailable.status).toBe(503);
    expect((await unavailable.json()).error.code).toBe("AUTH_UNAVAILABLE");

    authMock.getServerAuth.mockResolvedValue({
      status: "not-configured",
      supabase: null,
      user: null,
    });
    const notConfigured = await listGET();
    expect(notConfigured.status).toBe(503);
    expect((await notConfigured.json()).error.code).toBe("AUTH_NOT_CONFIGURED");
  });

  it("handles storage and network failures with a clear 503 error", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    fake.throwOnMode = "select";

    const response = await listGET();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("STORAGE_UNAVAILABLE");
    expect(body.error.message).toContain("Nothing was changed");
  });
});

describe("registered project persistence", () => {
  it("persists every project phase field for the session owner and round-trips it", async () => {
    const fake = new FakeSupabase();
    authenticate(fake, USER_A);
    const rich = makeRichProject("proj-cloud");

    const put = await projectPUT(
      jsonRequest("/api/projects/proj-cloud", "PUT", {
        project: { ...rich, user_id: USER_B.id, owner_id: USER_B.id },
      }),
      params("proj-cloud"),
    );
    expect(put.status).toBe(200);
    const saved = await put.json();
    expect(saved.project).toEqual(rich);

    // Ownership is taken from the validated session, never from the request body.
    expect(fake.rows).toHaveLength(1);
    expect(fake.rows[0].user_id).toBe(USER_A.id);
    expect(fake.rows[0].data).toEqual(rich);
    expect((fake.rows[0].data as EngineeringProject).buildBlueprint).toBeTruthy();
    expect((fake.rows[0].data as EngineeringProject).experiments).toHaveLength(1);
    expect((fake.rows[0].data as EngineeringProject).buildWorkspace?.measurements).toHaveLength(1);

    const list = await listGET();
    expect(list.status).toBe(200);
    expect((await list.json()).projects).toEqual([rich]);

    const get = await projectGET(jsonRequest("/api/projects/proj-cloud", "GET"), params("proj-cloud"));
    expect(get.status).toBe(200);
    expect((await get.json()).project).toEqual(rich);
  });

  it("enforces optimistic concurrency without overwriting newer data", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    const original = makeRichProject("proj-conflict", { updatedAt: TIME_A, title: "Original" });
    await projectPUT(jsonRequest("/api/projects/proj-conflict", "PUT", { project: original }), params("proj-conflict"));

    const stale = await projectPUT(
      jsonRequest("/api/projects/proj-conflict", "PUT", {
        project: { ...original, title: "Stale edit", updatedAt: TIME_B },
        expectedUpdatedAt: "2026-12-28T09:00:00.000Z",
      }),
      params("proj-conflict"),
    );
    expect(stale.status).toBe(409);
    expect((await stale.json()).error.code).toBe("PROJECT_CONFLICT");
    expect((fake.rows[0].data as EngineeringProject).title).toBe("Original");

    const fresh = await projectPUT(
      jsonRequest("/api/projects/proj-conflict", "PUT", {
        project: { ...original, title: "Fresh edit", updatedAt: TIME_B },
        expectedUpdatedAt: TIME_A,
      }),
      params("proj-conflict"),
    );
    expect(fresh.status).toBe(200);
    expect((await fresh.json()).project.title).toBe("Fresh edit");
    expect(fake.rows).toHaveLength(1);
  });

  it("deletes only the signed-in user's project", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    const project = makeProject({ id: "proj-delete" });
    await projectPUT(jsonRequest("/api/projects/proj-delete", "PUT", { project }), params("proj-delete"));
    expect(fake.rows).toHaveLength(1);

    const deleted = await projectDELETE(
      jsonRequest("http://localhost/api/projects/proj-delete", "DELETE"),
      params("proj-delete"),
    );
    expect(deleted.status).toBe(200);
    expect(fake.rows).toHaveLength(0);

    const missing = await projectGET(jsonRequest("/api/projects/proj-delete", "GET"), params("proj-delete"));
    expect((await missing.json()).project).toBeNull();
  });

  it("isolates projects between users", async () => {
    const fake = new FakeSupabase();
    authenticate(fake, USER_A);
    const aliceProject = makeRichProject("proj-shared", { title: "Alice build", updatedAt: TIME_A });
    await projectPUT(
      jsonRequest("/api/projects/proj-shared", "PUT", { project: aliceProject }),
      params("proj-shared"),
    );

    authenticate(fake, USER_B);
    const bobList = await listGET();
    expect((await bobList.json()).projects).toEqual([]);

    const bobGet = await projectGET(
      jsonRequest("/api/projects/proj-shared", "GET"),
      params("proj-shared"),
    );
    expect((await bobGet.json()).project).toBeNull();

    // Bob can delete the same id only in his own namespace; Alice's row stays.
    await projectDELETE(jsonRequest("/api/projects/proj-shared", "DELETE"), params("proj-shared"));
    expect(fake.rows.filter((row) => row.user_id === USER_A.id)).toHaveLength(1);

    // Bob can also save his own project with the same id.
    const bobProject = makeRichProject("proj-shared", { title: "Bob build", updatedAt: TIME_B });
    const bobSave = await projectPUT(
      jsonRequest("/api/projects/proj-shared", "PUT", { project: bobProject }),
      params("proj-shared"),
    );
    expect(bobSave.status).toBe(200);
    expect(fake.rows).toHaveLength(2);

    authenticate(fake, USER_A);
    const aliceAfter = await projectGET(
      jsonRequest("/api/projects/proj-shared", "GET"),
      params("proj-shared"),
    );
    expect((await aliceAfter.json()).project.title).toBe("Alice build");
  });

  it("validates project payloads and ids", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);

    const badId = await projectGET(
      jsonRequest("/api/projects/bad%20id", "GET"),
      params("bad id"),
    );
    expect(badId.status).toBe(400);

    const badBody = await projectPUT(
      jsonRequest("/api/projects/proj-1", "PUT", {
        project: { ...makeProject({ id: "proj-1" }), title: "", discipline: "not-a-discipline" },
      }),
      params("proj-1"),
    );
    expect(badBody.status).toBe(400);
    const body = await badBody.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toBeDefined();

    const mismatch = await projectPUT(
      jsonRequest("/api/projects/proj-1", "PUT", { project: makeProject({ id: "different-id" }) }),
      params("proj-1"),
    );
    expect(mismatch.status).toBe(400);

    expect(fake.rows).toHaveLength(0);
  });
});

describe("guest project import API", () => {
  it("imports verified projects, prevents duplicates, and never overwrites conflicts", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    const first = makeRichProject("guest-1", { title: "Guest one" });
    const second = makeRichProject("guest-2", { title: "Guest two" });

    const firstImport = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [first, second] }),
    );
    expect(firstImport.status).toBe(200);
    const firstBody = await firstImport.json();
    expect(firstBody.summary).toEqual({ imported: 2, duplicates: 0, conflicts: 0, failed: 0 });
    expect(firstBody.results.every((result: { verified: boolean }) => result.verified)).toBe(true);
    expect(fake.rows).toHaveLength(2);
    expect(fake.rows.every((row) => row.user_id === USER_A.id)).toBe(true);

    // Repeating the same import creates no duplicates and reports verified duplicates.
    const repeatImport = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [first, second] }),
    );
    const repeatBody = await repeatImport.json();
    expect(repeatBody.summary).toEqual({ imported: 0, duplicates: 2, conflicts: 0, failed: 0 });
    expect(repeatBody.results.every((result: { verified: boolean }) => result.verified)).toBe(true);
    expect(fake.rows).toHaveLength(2);

    // A different project with an existing id is kept local (conflict) and not overwritten.
    const changedFirst = { ...first, title: "Different guest data" };
    const conflictImport = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [changedFirst, second] }),
    );
    const conflictBody = await conflictImport.json();
    expect(conflictBody.summary).toEqual({ imported: 0, duplicates: 1, conflicts: 1, failed: 0 });
    const conflictResult = conflictBody.results.find(
      (result: { id: string }) => result.id === "guest-1",
    );
    expect(conflictResult).toMatchObject({ status: "conflict", verified: false });
    expect(fake.rows).toHaveLength(2);
    expect(
      (fake.rows.find((row) => row.id === "guest-1")?.data as EngineeringProject).title,
    ).toBe("Guest one");

    // Another user can import the same guest ids into their own account.
    authenticate(fake, USER_B);
    const bobImport = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [first] }),
    );
    const bobBody = await bobImport.json();
    expect(bobBody.summary.imported).toBe(1);
    expect(fake.rows.filter((row) => row.user_id === USER_B.id)).toHaveLength(1);
    expect(fake.rows.filter((row) => row.user_id === USER_A.id)).toHaveLength(2);
  });

  it("rejects duplicate ids in one import request and invalid payloads", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    const project = makeProject({ id: "guest-dup" });
    const duplicate = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [project, project] }),
    );
    expect(duplicate.status).toBe(400);
    expect((await duplicate.json()).error.message).toContain("duplicate project ids");

    const empty = await importPOST(jsonRequest("/api/projects/import", "POST", { projects: [] }));
    expect(empty.status).toBe(400);

    expect(fake.rows).toHaveLength(0);
  });

  it("reports failed verification and preserves data when an insert fails", async () => {
    const fake = new FakeSupabase();
    authenticate(fake);
    const project = makeProject({ id: "guest-verify" });

    fake.failOnMode = { mode: "insert", error: { code: "08000", message: "connection lost" } };
    const failedInsert = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [project] }),
    );
    expect(failedInsert.status).toBe(503);
    expect(fake.rows).toHaveLength(0);

    fake.tamperInserts = true;
    const unverified = await importPOST(
      jsonRequest("/api/projects/import", "POST", { projects: [project] }),
    );
    expect(unverified.status).toBe(200);
    const body = await unverified.json();
    expect(body.summary).toEqual({ imported: 0, duplicates: 0, conflicts: 0, failed: 1 });
    expect(body.results[0]).toMatchObject({ id: "guest-verify", status: "failed", verified: false });
  });
});

describe("auth callback route", () => {
  function callbackRequest(query: string, path = "/auth/callback"): NextRequest {
    return new NextRequest(`http://localhost${path}?${query}`);
  }

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testproject.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test_key");
  });

  it("exchanges a PKCE code, verifies links, and redirects safely", async () => {
    const exchange = vi.fn().mockResolvedValue({ data: {}, error: null });
    const verifyOtp = vi.fn().mockResolvedValue({ data: {}, error: null });
    authMock.createSupabaseServerClient.mockResolvedValue({
      auth: { exchangeCodeForSession: exchange, verifyOtp },
    });

    const ok = await callbackGET(callbackRequest("code=abc123&next=%2Fprojects"));
    expect(ok.status).toBe(307);
    expect(ok.headers.get("location")).toBe("http://localhost/projects");
    expect(exchange).toHaveBeenCalledWith("abc123");

    const recovery = await callbackGET(
      callbackRequest("code=recover&next=%2Faccount%3Fmode%3Dnew-password"),
    );
    expect(recovery.headers.get("location")).toBe("http://localhost/account?mode=new-password");

    const otp = await callbackGET(
      callbackRequest("token_hash=hash123&type=signup&next=%2Fprojects", "/auth/confirm"),
    );
    expect(otp.headers.get("location")).toBe("http://localhost/projects");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash123", type: "signup" });

    const unsafe = await callbackGET(
      callbackRequest("code=abc123&next=%2F%2Fevil.example%2Fsteal"),
    );
    expect(unsafe.headers.get("location")).toBe("http://localhost/projects");

    const errorParam = await callbackGET(
      callbackRequest("error_description=expired&type=recovery"),
    );
    expect(errorParam.headers.get("location")).toBe(
      "http://localhost/account?mode=reset&linkError=1",
    );
  });

  it("redirects to a clear error when the code is invalid or accounts are missing", async () => {
    const exchange = vi.fn().mockResolvedValue({ data: null, error: { message: "expired" } });
    authMock.createSupabaseServerClient.mockResolvedValue({
      auth: { exchangeCodeForSession: exchange, verifyOtp: vi.fn() },
    });

    const invalid = await callbackGET(callbackRequest("code=bad&next=%2Fprojects"));
    expect(invalid.status).toBe(307);
    expect(invalid.headers.get("location")).toBe(
      "http://localhost/account?mode=signin&linkError=1",
    );

    authMock.createSupabaseServerClient.mockResolvedValue(null);
    const noConfig = await callbackGET(callbackRequest("code=bad&next=%2Fprojects"));
    expect(noConfig.headers.get("location")).toBe(
      "http://localhost/account?mode=signin&linkError=1",
    );

    const missing = await callbackGET(callbackRequest("next=%2Fprojects"));
    expect(missing.headers.get("location")).toBe(
      "http://localhost/account?mode=signin&linkError=1",
    );
  });
});
