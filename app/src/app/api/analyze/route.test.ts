import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/analyze/route";
import type { AnalyzeResponse } from "@/lib/analyze-response";

function post(file?: File) {
  const body = new FormData();
  if (file) body.append("photo", file);
  return POST(new Request("http://localhost/api/analyze", { method: "POST", body }));
}

describe("POST /api/analyze", () => {
  beforeEach(() => {
    vi.stubEnv("NEBIUS_API_KEY", "");
    vi.stubEnv("NEBIUS_VISION_MODEL", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("rejects a missing photo", async () => {
    const res = await post();
    expect(res.status).toBe(400);
  });

  it("rejects non-image files", async () => {
    const res = await post(new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect(res.status).toBe(415);
  });

  it("falls back to the demo room with a notice when Nebius isn't configured", async () => {
    const res = await post(new File([new Uint8Array([1, 2, 3])], "room.jpg", { type: "image/jpeg" }));
    const data = (await res.json()) as AnalyzeResponse;
    expect(res.status).toBe(200);
    expect(data.ok && data.source).toBe("demo");
    expect(data.ok && data.notice).toMatch(/isn't configured/);
  });
});
