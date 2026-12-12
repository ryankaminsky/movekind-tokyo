import type { DetectedInventory } from "@/lib/contracts";

/**
 * Recorded Nebius analysis of public/demo/apt/apt1.jpeg (the demo photo), captured on 2026-12-12 via
 * POST /api/analyze with deepseek-ai/DeepSeek-V4.1-Flash-1017-fast. Used only when live analysis is unavailable during the demo,
 * and always labelled as a recording in the UI — never presented as a live Nebius call.
 */
export const DEMO_PHOTO_URL = "/demo/apt/apt1.jpeg";
export const DEMO_PHOTO_RECORDED_AT = "2026-12-12";

export const demoPhotoInventory = {
  "schemaVersion": "1.0",
  "imageId": "demo-apt1",
  "items": [
    {
      "id": "item-1",
      "name": "Open wooden wardrobe with hanging rail",
      "category": "wardrobe",
      "confidence": 0.9,
      "dimensions": {
        "widthCm": 90,
        "depthCm": 45,
        "heightCm": 180,
        "assumed": true
      },
      "condition": "good",
      "notes": "Freestanding open frame with hanging rail and lower shelf; clothes not included."
    },
    {
      "id": "item-2",
      "name": "Round kerosene heater",
      "category": "heater",
      "confidence": 0.85,
      "dimensions": {
        "widthCm": 45,
        "depthCm": 45,
        "heightCm": 60,
        "assumed": true
      },
      "condition": "good",
      "notes": "Portable cylindrical heater; check for remaining fuel before moving."
    },
    {
      "id": "item-3",
      "name": "Low open bookshelf under window",
      "category": "shelf",
      "confidence": 0.9,
      "dimensions": {
        "widthCm": 80,
        "depthCm": 30,
        "heightCm": 55,
        "assumed": true
      },
      "condition": "good",
      "notes": "Low wooden shelf; books and plant not included."
    },
    {
      "id": "item-4",
      "name": "Tall narrow wooden bookshelf",
      "category": "shelf",
      "confidence": 0.9,
      "dimensions": {
        "widthCm": 45,
        "depthCm": 30,
        "heightCm": 180,
        "assumed": true
      },
      "condition": "good",
      "notes": "Tall bookcase near the bed; check whether it is anchored to the wall."
    },
    {
      "id": "item-5",
      "name": "Single bed with dark duvet",
      "category": "bed",
      "confidence": 0.9,
      "dimensions": {
        "widthCm": 100,
        "depthCm": 200,
        "heightCm": 45,
        "assumed": true
      },
      "condition": "good",
      "notes": "Low single bed; bedding is not counted as a separate item."
    }
  ],
  "model": "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast",
  "warnings": [
    "Dimensions are estimated from the photo — please measure before booking.",
    "Bed is partly out of frame at the right/bottom; dimensions are estimated.",
    "Open wardrobe is cropped at the left edge; confirm its full depth and height.",
    "Kerosene heater may still contain fuel; check before transport."
  ]
} satisfies DetectedInventory;

/** Bounding boxes Nebius returned for the same photo (same item order), recorded for the offline fallback. */
export const demoPhotoBoxes: Record<string, [number, number, number, number]> = {
  "item-1": [0.01, 0.14, 0.34, 0.66],
  "item-2": [0.19, 0.48, 0.3, 0.66],
  "item-3": [0.47, 0.45, 0.66, 0.64],
  "item-4": [0.67, 0.15, 0.77, 0.55],
  "item-5": [0.57, 0.55, 1, 0.99],
};
