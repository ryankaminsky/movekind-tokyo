import {
  detectedInventorySchema,
  inventoryItemSchema,
  type DetectedInventory,
} from "@/lib/contracts";

export type InventoryItem = DetectedInventory["items"][number];
export type Condition = InventoryItem["condition"];
export type DimensionKey = "widthCm" | "depthCm" | "heightCm";
export type EditableField = "name" | "category" | "condition";

export const CONDITIONS: readonly Condition[] = [
  "excellent",
  "good",
  "fair",
  "poor",
  "unknown",
];

export const CATEGORY_SUGGESTIONS = [
  "sofa",
  "table",
  "chair",
  "bed",
  "desk",
  "wardrobe",
  "shelf",
  "refrigerator",
  "washing machine",
  "microwave",
  "tv",
  "other",
] as const;

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  widthCm: "Width",
  depthCm: "Depth",
  heightCm: "Height",
};

export function updateItemField(
  items: InventoryItem[],
  id: string,
  field: EditableField,
  value: string,
): InventoryItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (field === "condition") {
      return { ...item, condition: value as Condition };
    }
    return { ...item, [field]: value };
  });
}

/** Editing any dimension means a person has measured it, so it is no longer assumed. */
export function updateDimension(
  items: InventoryItem[],
  id: string,
  key: DimensionKey,
  value: number,
): InventoryItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, dimensions: { ...item.dimensions, [key]: value, assumed: false } }
      : item,
  );
}

export function createBlankItem(id: string): InventoryItem {
  return {
    id,
    name: "",
    category: "other",
    confidence: 1,
    dimensions: { widthCm: 60, depthCm: 60, heightCm: 60, assumed: true },
    condition: "unknown",
  };
}

export function addItem(items: InventoryItem[], id: string): InventoryItem[] {
  return [...items, createBlankItem(id)];
}

/** The contract requires at least one item, so the last item cannot be removed. */
export function removeItem(items: InventoryItem[], id: string): InventoryItem[] {
  if (items.length <= 1) return items;
  return items.filter((item) => item.id !== id);
}

export function countAssumed(items: InventoryItem[]): number {
  return items.filter((item) => item.dimensions.assumed).length;
}

/** Field-level problems for one item, keyed by the field name. */
export function itemErrors(item: InventoryItem): Partial<Record<string, string>> {
  const result = inventoryItemSchema.safeParse(item);
  if (result.success) return {};
  const errors: Partial<Record<string, string>> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path.at(-1) ?? "item");
    if (errors[key]) continue;
    if (key === "name") errors[key] = "Give this item a name.";
    else if (key === "category") errors[key] = "Choose a category.";
    else if (key in DIMENSION_LABELS) errors[key] = "Enter a size above 0 cm.";
    else errors[key] = issue.message;
  }
  return errors;
}

export function buildInventory(
  base: DetectedInventory,
  items: InventoryItem[],
): ReturnType<typeof detectedInventorySchema.safeParse> {
  return detectedInventorySchema.safeParse({ ...base, items });
}
