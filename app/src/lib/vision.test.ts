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

describe("vision boxes", () => {
  it("keeps valid fractional boxes, keyed by the same ids as the inventory", async () => {
    const { visionBoxes } = await import("@/lib/vision");
    const reply = {
      items: [
        { name: "Sofa", box: [0.1, 0.4, 0.6, 0.9] },
        { name: "", box: [0, 0, 1, 1] }, // dropped item: no name
        { name: "Lamp", box: [0.7, 0.1, 0.71, 0.5] }, // too thin
        { name: "Table", box: [120, 40, 300, 200] }, // pixels, not fractions
        { name: "Chair", box: ["0.2", "0.5", "0.3", "0.8"] },
        { name: "Shelf" }, // no box
      ],
    };
    expect(visionBoxes(reply)).toEqual({ "item-1": [0.1, 0.4, 0.6, 0.9], "item-4": [0.2, 0.5, 0.3, 0.8] });
    const inventory = normalizeVisionReply(reply, meta);
    expect(inventory.items.map((i) => [i.id, i.name])).toContainEqual(["item-4", "Chair"]);
  });
});
