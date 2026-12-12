import { describe, expect, it } from "vitest";

import { demoInventory } from "@/fixtures/demo";
import {
  addItem,
  buildInventory,
  countAssumed,
  itemErrors,
  removeItem,
  updateDimension,
  updateItemField,
} from "@/lib/inventory";

const items = structuredClone(demoInventory.items);

describe("inventory editing", () => {
  it("edits name, category and condition without touching other items", () => {
    let next = updateItemField(items, "item-sofa", "name", "Grey sofa");
    next = updateItemField(next, "item-sofa", "category", "couch");
    next = updateItemField(next, "item-sofa", "condition", "excellent");
    expect(next[0]).toMatchObject({ name: "Grey sofa", category: "couch", condition: "excellent" });
    expect(next[1]).toBe(items[1]);
  });

  it("marks dimensions as measured once edited", () => {
    const next = updateDimension(items, "item-table", "widthCm", 140);
    expect(next[1].dimensions).toMatchObject({ widthCm: 140, assumed: false });
    expect(countAssumed(next)).toBe(1);
  });

  it("adds a blank item with assumed dimensions", () => {
    const next = addItem(items, "item-new");
    expect(next).toHaveLength(3);
    expect(next[2].dimensions.assumed).toBe(true);
    expect(itemErrors(next[2]).name).toBeDefined();
  });

  it("removes items but never the last one", () => {
    const one = removeItem(items, "item-sofa");
    expect(one.map((item) => item.id)).toEqual(["item-table"]);
    expect(removeItem(one, "item-table")).toBe(one);
  });

  it("reports invalid dimensions", () => {
    const next = updateDimension(items, "item-sofa", "heightCm", 0);
    expect(itemErrors(next[0]).heightCm).toBe("Enter a size above 0 cm.");
  });

  it("produces an inventory that still matches the shared contract", () => {
    const edited = updateDimension(
      updateItemField(addItem(items, "item-chair"), "item-chair", "name", "Chair"),
      "item-chair",
      "heightCm",
      90,
    );
    const result = buildInventory(demoInventory, edited);
    expect(result.success).toBe(true);
    expect(result.data?.items).toHaveLength(3);
  });
});
