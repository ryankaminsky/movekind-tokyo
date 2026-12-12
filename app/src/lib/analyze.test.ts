import { afterEach, describe, expect, it, vi } from "vitest";

import { demoInventory } from "@/fixtures/demo";
import { demoPhotoInventory } from "@/fixtures/demo-photo";
import { detectedInventorySchema } from "@/lib/contracts";
import { analyzeDemoPhoto } from "@/lib/analyze";

const photo = new File([new Uint8Array([1, 2, 3])], "apt1.jpeg", { type: "image/jpeg" });

function serverReplies(body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
}

afterEach(() => vi.unstubAllGlobals());

describe("demo photo analysis", () => {
  it("the recorded demo-photo inventory satisfies the contract", () => {
    expect(detectedInventorySchema.safeParse(demoPhotoInventory).success).toBe(true);
    expect(demoPhotoInventory.items.length).toBeGreaterThanOrEqual(4);
  });

  it("uses the live Nebius result when available", async () => {
    const live = { ...demoPhotoInventory, imageId: "live-1" };
    serverReplies({ ok: true, source: "nebius", inventory: live });
    const result = await analyzeDemoPhoto(photo);
    expect(result).toMatchObject({ source: "nebius", inventory: { imageId: "live-1" } });
  });

  it("falls back to the labelled recording, not the unrelated fixture, when Nebius is unavailable", async () => {
    serverReplies({ ok: true, source: "demo", inventory: demoInventory, notice: "not configured" });
    const result = await analyzeDemoPhoto(photo);
    expect(result.source).toBe("recorded");
    expect(result.inventory.imageId).toBe("demo-apt1");
    expect(result.notice).toMatch(/recorded Nebius analysis/);
    expect(Object.keys(result.boxes ?? {})).toEqual(result.inventory.items.map((i) => i.id));
  });

  it("falls back to the recording when the request fails outright", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect((await analyzeDemoPhoto(photo)).source).toBe("recorded");
  });
});
