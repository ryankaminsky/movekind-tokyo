import { z } from "zod";

import { detectedInventorySchema, type DetectedInventory } from "@/lib/contracts";

/**
 * Pure helpers for turning a vision model's JSON reply into the shared contract.
 * No network or secrets here, so this file is safe to unit test and import anywhere.
 */

export const VISION_SYSTEM_PROMPT = `You catalogue furniture and large household items for someone moving out of an apartment in Tokyo.
Look at the photo and list every distinct piece of furniture or large appliance that would need to be moved, sold, given away or disposed of.
Include items visible through doorways or partly out of frame. List identical items (e.g. two matching chairs) as separate entries.
Skip small loose objects (books, cups, clothes, decor, remotes) and fixed fittings (built-in closets, sinks, air conditioners, lights, curtains).
Estimate real-world size in centimetres from visual cues; use typical sizes for the item type when unsure.

Reply with JSON only, no prose, in exactly this shape:
{
  "items": [
    {
      "name": "short descriptive name, e.g. Two-seat fabric sofa",
      "category": "one lowercase word or short phrase, e.g. sofa, table, chair, bed, desk, wardrobe, shelf, refrigerator, washing machine, microwave, tv, other",
      "confidence": 0.0-1.0,
      "widthCm": number,
      "depthCm": number,
      "heightCm": number,
      "condition": "excellent" | "good" | "fair" | "poor" | "unknown",
      "notes": "one short sentence on material or anything that affects moving, e.g. legs look removable",
      "box": [x0, y0, x1, y1] — the item's bounding box as fractions of the image width and height (0 to 1), origin top-left, tight around the item
    }
  ],
  "warnings": ["anything the user should double-check, e.g. item partly out of frame"]
}
If there is no furniture, return {"items": [], "warnings": ["No furniture found in this photo."]}.`;

export const VISION_USER_PROMPT = "List the furniture in this photo as JSON.";

const CONDITIONS = ["excellent", "good", "fair", "poor", "unknown"] as const;

/**
 * Strict output schema for providers that support guided JSON. The length caps matter:
 * without them the model can loop inside a string until it hits max_tokens.
 */
export const VISION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items", "warnings"],
  properties: {
    items: {
      type: "array",
      maxItems: 15,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "category", "confidence", "widthCm", "depthCm", "heightCm", "condition", "notes", "box"],
        properties: {
          name: { type: "string", maxLength: 60 },
          category: { type: "string", maxLength: 30 },
          confidence: { type: "number" },
          widthCm: { type: "number" },
          depthCm: { type: "number" },
          heightCm: { type: "number" },
          condition: { type: "string", enum: [...CONDITIONS] },
          notes: { type: "string", maxLength: 140 },
          box: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 },
        },
      },
    },
    warnings: { type: "array", maxItems: 5, items: { type: "string", maxLength: 140 } },
  },
} as const;

const looseNumber = z.preprocess((v) => (typeof v === "string" ? Number.parseFloat(v) : v), z.number());

const rawItemSchema = z.object({
  name: z.string().optional(),
  category: z.string().optional(),
  confidence: looseNumber.optional().catch(undefined),
  widthCm: looseNumber.optional().catch(undefined),
  depthCm: looseNumber.optional().catch(undefined),
  heightCm: looseNumber.optional().catch(undefined),
  condition: z.string().optional(),
  brand: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  box: z.array(looseNumber).optional().catch(undefined),
});

const rawReplySchema = z.object({
  items: z.array(z.unknown()).default([]),
  warnings: z.array(z.string()).default([]),
});

/** Models sometimes wrap JSON in prose or code fences; pull out the outermost object. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Vision model did not return JSON.");
  return JSON.parse(candidate.slice(start, end + 1));
}

function positiveCm(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

export class NoFurnitureError extends Error {
  constructor(public readonly warnings: string[]) {
    super("No furniture found in this photo.");
  }
}

/** The usable items in a reply, in order; their index decides the item id (item-1, item-2, …). */
function usableItems(reply: unknown) {
  const parsed = rawReplySchema.parse(reply);
  const items = parsed.items
    .map((entry) => rawItemSchema.safeParse(entry))
    .filter((r) => r.success)
    .map((r) => r.data)
    .filter((item) => item.name?.trim());
  return { parsed, items };
}

/** [x0, y0, x1, y1] as fractions of the image, top-left origin. */
export type ItemBox = [number, number, number, number];

/**
 * Bounding boxes keyed by item id, for thumbnails only. Boxes outside 0–1 or too small are dropped;
 * the shared contract has no box field, so these travel alongside the inventory.
 */
export function visionBoxes(reply: unknown): Record<string, ItemBox> {
  const boxes: Record<string, ItemBox> = {};
  usableItems(reply).items.forEach((item, index) => {
    const b = item.box;
    if (!b || b.length !== 4 || b.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) return;
    const [x0, y0, x1, y1] = b;
    if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return;
    boxes[`item-${index + 1}`] = [x0, y0, x1, y1];
  });
  return boxes;
}

export function normalizeVisionReply(
  reply: unknown,
  meta: { imageId: string; model: string },
): DetectedInventory {
  const { parsed, items: usable } = usableItems(reply);
  const items = usable
    .map((item, index) => {
      const condition = CONDITIONS.find((c) => c === item.condition?.toLowerCase()) ?? "unknown";
      const confidence = Math.min(1, Math.max(0, item.confidence ?? 0.5));
      return {
        id: `item-${index + 1}`,
        name: item.name!.trim(),
        category: item.category?.trim().toLowerCase() || "other",
        confidence,
        dimensions: {
          widthCm: positiveCm(item.widthCm, 60),
          depthCm: positiveCm(item.depthCm, 60),
          heightCm: positiveCm(item.heightCm, 60),
          // Anything measured from a photo is an estimate until the user edits it.
          assumed: true,
        },
        condition,
        ...(item.brand?.trim() ? { brand: item.brand.trim() } : {}),
        ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
      };
    });

  if (items.length === 0) throw new NoFurnitureError(parsed.warnings);

  return detectedInventorySchema.parse({
    schemaVersion: "1.0",
    imageId: meta.imageId,
    model: meta.model,
    items,
    warnings: ["Dimensions are estimated from the photo — please measure before booking.", ...parsed.warnings],
  });
}
