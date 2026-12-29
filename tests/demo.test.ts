import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "./fixtures";
import {
  DEMO_PASSWORD,
  DEMO_PROJECT_ID,
  DEMO_PROJECTS_STORAGE_KEY,
  DEMO_SESSION_STORAGE_KEY,
  DEMO_USERNAME,
  endDemoSession,
  getDemoSessionActive,
  startDemoSession,
  validateDemoCredentials,
} from "@/lib/demo/config";
import { createDemoProject } from "@/lib/demo/seed";
import { resetDemoData } from "@/lib/demo/storage";
import {
  DemoProjectRepository,
  LocalStorageProjectRepository,
  getProjectRepository,
} from "@/lib/storage/project-repository";
import { getProjectStorageScope, hasActiveAccountSession } from "@/lib/auth/session-scope";
import { getBlueprintProgress } from "@/lib/blueprint/progress";
import { buildProjectRoadmap } from "@/lib/workflow/roadmap";
import { buildProjectReport } from "@/lib/build/report";

const SUPABASE_URL = "https://testproject.supabase.co";
const SUPABASE_KEY = "sb_publishable_test_key";
const AUTH_COOKIE = "sb-testproject-auth-token";

function stubSupabaseEnv() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);
}

function clearCookies() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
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

describe("demo credentials and session", () => {
  it("accepts only the public DEMO / DEMO credentials", () => {
    expect(validateDemoCredentials(DEMO_USERNAME, DEMO_PASSWORD)).toEqual({ ok: true });
    expect(validateDemoCredentials(" demo ", "DEMO")).toEqual({ ok: true });
    expect(validateDemoCredentials("", "")).toEqual({
      ok: false,
      error: "Enter the demo username.",
    });
    expect(validateDemoCredentials("DEMO", "")).toEqual({
      ok: false,
      error: "Enter the demo password.",
    });
    const wrong = validateDemoCredentials("DEMO", "wrong");
    expect(wrong.ok).toBe(false);
    expect(!wrong.ok && wrong.error).toContain("DEMO / DEMO");
    expect(validateDemoCredentials("admin", "DEMO").ok).toBe(false);
  });

  it("stores only a public browser demo marker and clears it on exit", () => {
    expect(getDemoSessionActive()).toBe(false);
    startDemoSession();
    expect(getDemoSessionActive()).toBe(true);
    expect(window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY)).toBe("active");
    endDemoSession();
    expect(getDemoSessionActive()).toBe(false);
    expect(window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY)).toBeNull();
  });
});

describe("prepared demo project", () => {
  it("contains a complete example with constraints, components, budget, roadmap, and progress", () => {
    const project = createDemoProject();
    expect(project.id).toBe(DEMO_PROJECT_ID);
    expect(project.title).toContain("Rover");
    expect(project.budget).toBeGreaterThan(0);
    expect(project.availableTools.length).toBeGreaterThan(0);
    expect(project.blueprint?.components.length).toBeGreaterThanOrEqual(3);
    expect(project.blueprint?.stages.length).toBeGreaterThanOrEqual(2);

    const progress = getBlueprintProgress(
      project.buildBlueprint?.tasks ?? [],
      project.buildBlueprint?.stages ?? [],
    );
    expect(progress.completedTasks).toBeGreaterThanOrEqual(4);
    expect(progress.inProgressTasks).toBe(1);
    expect(progress.percent).toBeGreaterThan(0);
    expect(progress.percent).toBeLessThan(100);

    const workspace = project.buildWorkspace;
    expect(workspace?.measurements.length).toBeGreaterThanOrEqual(3);
    expect(workspace?.tests.some((test) => test.result?.status === "passed")).toBe(true);
    expect(workspace?.buildLog.length).toBeGreaterThanOrEqual(2);
    expect(workspace?.inventory.components.length).toBeGreaterThanOrEqual(3);

    const roadmap = buildProjectRoadmap(project);
    expect(roadmap.overallProgressPercent).toBeGreaterThan(0);
    expect(roadmap.overallProgressPercent).toBeLessThan(100);
    expect(roadmap.stages.length).toBe(7);

    const report = buildProjectReport(project);
    expect(report.project.title).toBe(project.title);
    expect(report.measurements.length).toBeGreaterThanOrEqual(3);
    expect(report.physicalTests.length).toBeGreaterThanOrEqual(1);
  });

  it("returns a fresh copy so reset and edit operations do not mutate the seed", () => {
    const first = createDemoProject();
    first.title = "Edited demo title";
    first.buildBlueprint!.tasks[0].status = "blocked";
    const second = createDemoProject();
    expect(second.title).not.toBe("Edited demo title");
    expect(second.buildBlueprint?.tasks[0].status).toBe("completed");
  });
});

describe("demo data isolation", () => {
  it("selects demo scope ahead of cloud and guest, and never marks a registered session active", () => {
    stubSupabaseEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    expect(getProjectStorageScope()).toBe("cloud");
    expect(hasActiveAccountSession()).toBe(true);

    startDemoSession();
    expect(getProjectStorageScope()).toBe("demo");
    expect(hasActiveAccountSession()).toBe(false);

    endDemoSession();
    expect(getProjectStorageScope()).toBe("cloud");
  });

  it("keeps demo projects separate from guest projects and never calls cloud routes", async () => {
    const guestRepo = new LocalStorageProjectRepository();
    const guestProject = makeProject({ id: "guest-private-1", title: "Guest private project" });
    await guestRepo.save(guestProject);
    const guestSnapshot = window.localStorage.getItem("forge.projects.v1");

    stubSupabaseEnv();
    document.cookie = `${AUTH_COOKIE}=value; path=/`;
    startDemoSession();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const repo = getProjectRepository();
    const listed = await repo.list();
    expect(listed.map((project) => project.id)).toEqual([DEMO_PROJECT_ID]);
    expect(listed.some((project) => project.id === guestProject.id)).toBe(false);

    const demoEdit = {
      ...listed[0],
      title: "Judge edited demo project",
      updatedAt: "2026-12-29T16:00:00.000Z",
    };
    await repo.save(demoEdit);
    const extra = makeProject({ id: "demo-created-1", title: "Judge created demo project" });
    await repo.save(extra);

    // Guest storage and registered cloud routes are untouched.
    expect(window.localStorage.getItem("forge.projects.v1")).toBe(guestSnapshot);
    expect(await guestRepo.get(guestProject.id)).toEqual(guestProject);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await new DemoProjectRepository().list()).map((project) => project.id)).toEqual([
      DEMO_PROJECT_ID,
      "demo-created-1",
    ]);
    expect(window.localStorage.getItem(DEMO_PROJECTS_STORAGE_KEY)).toContain(extra.id);
  });

  it("restores the prepared demo project on reset without changing guest data", async () => {
    const guestRepo = new LocalStorageProjectRepository();
    const guestProject = makeProject({ id: "guest-keep-1", title: "Keep my guest project" });
    await guestRepo.save(guestProject);

    startDemoSession();
    const repo = new DemoProjectRepository();
    const seed = await repo.get(DEMO_PROJECT_ID);
    expect(seed?.title).toBe("Obstacle-Aware Delivery Rover");
    await repo.save({ ...seed!, title: "Changed during demo" });
    await repo.save(makeProject({ id: "demo-temp-1", title: "Temporary demo project" }));
    await repo.delete(DEMO_PROJECT_ID);
    expect((await repo.list()).map((project) => project.id)).toEqual(["demo-temp-1"]);

    await resetDemoData();
    const restored = await repo.list();
    expect(restored).toHaveLength(1);
    expect(restored[0].id).toBe(DEMO_PROJECT_ID);
    expect(restored[0].title).toBe("Obstacle-Aware Delivery Rover");
    expect(restored[0].status).toBe("in-progress");

    expect(await guestRepo.get(guestProject.id)).toEqual(guestProject);
  });

  it("can delete all demo projects and stays empty until an explicit reset", async () => {
    startDemoSession();
    const repo = new DemoProjectRepository();
    expect(await repo.list()).toHaveLength(1);
    await repo.delete(DEMO_PROJECT_ID);
    expect(await repo.list()).toEqual([]);
    expect(await new DemoProjectRepository().list()).toEqual([]);
    await resetDemoData();
    expect((await repo.list()).map((project) => project.id)).toEqual([DEMO_PROJECT_ID]);
  });
});
