import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

import { GET } from "@/app/api/ai/health/route";
import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/model-config";

const originalKey = process.env.GEMINI_API_KEY;
const originalModel = process.env.GEMINI_MODEL;

beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = originalModel;
});

describe("GET /api/ai/health", () => {
  it("reports configured=true with the default model when only the key is set", async () => {
    process.env.GEMINI_API_KEY = "super-secret-test-key";
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body).toEqual({
      status: "ok",
      provider: "google-gemini",
      configured: true,
      model: DEFAULT_GEMINI_MODEL,
    });
    const text = JSON.stringify(body);
    expect(text).not.toContain("super-secret-test-key");
    expect(text).not.toContain("apiKey");
  });

  it("reports the configured GEMINI_MODEL", async () => {
    process.env.GEMINI_API_KEY = "super-secret-test-key";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.configured).toBe(true);
    expect(body.model).toBe("gemini-3.8-flash");
  });

  it("reports configured=false with 503 when the key is missing", async () => {
    const response = await GET();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.configured).toBe(false);
    expect(body.model).toBeNull();
    expect(body.status).toBe("not-configured");
    expect(JSON.stringify(body)).toContain("GEMINI_API_KEY");
  });

  it("reports configured=false when GEMINI_MODEL is not a valid model ID", async () => {
    process.env.GEMINI_API_KEY = "super-secret-test-key";
    process.env.GEMINI_MODEL = "not a valid model!";
    const response = await GET();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.configured).toBe(false);
    expect(body.model).toBeNull();
    expect(JSON.stringify(body)).not.toContain("super-secret-test-key");
  });
});
