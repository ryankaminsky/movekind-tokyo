import { describe, expect, it } from "vitest";

import { detectedInventorySchema } from "@/lib/contracts";
import { extractJson, NoFurnitureError, normalizeVisionReply } from "@/lib/vision";

const meta = { imageId: "img-1", model: "test-model" };

describe("vision reply parsing", () => {
  it("extracts JSON from code fences and surrounding prose", () => {
    expect(extractJson('Sure!\n```json\n{"items": []}\n```')).toEqual({ items: [] });
    expect(extractJson('Here you go: {"a": {"b": 1}} thanks')).toEqual({ a: { b: 1 } });
    expect(() => extractJson("no json here")).toThrow();
  });

  it("normalizes a messy reply into the shared contract", () => {
    const inventory = normalizeVisionReply(
      {
        items: [
          {
            name: " Bookshelf ",
            category: "Shelf",
            confidence: 1.4,
            widthCm: "80.4",
            depthCm: 30,
            heightCm: -5,
            condition: "Good",
            brand: "",
            notes: "Particle board",
          },
          { name: "", category: "chair" },
          { name: "Desk chair", condition: "like new" },
          "garbage",
        ],
        warnings: ["Bed partly out of frame"],
      },
      meta,
    );

    expect(detectedInventorySchema.safeParse(inventory).success).toBe(true);
    expect(inventory.items).toHaveLength(2);
    expect(inventory.items[0]).toMatchObject({
      id: "item-1",
      name: "Bookshelf",
      category: "shelf",
      confidence: 1,
      condition: "good",
      notes: "Particle board",
      dimensions: { widthCm: 80, depthCm: 30, heightCm: 60, assumed: true },
    });
    expect(inventory.items[0].brand).toBeUndefined();
    expect(inventory.items[1]).toMatchObject({ category: "other", condition: "unknown", confidence: 0.5 });
    expect(inventory.warnings).toContain("Bed partly out of frame");
    expect(inventory.model).toBe("test-model");
  });

  it("throws NoFurnitureError when nothing usable is detected", () => {
    expect(() => normalizeVisionReply({ items: [] }, meta)).toThrow(NoFurnitureError);
  });
});
