import type { DetectedInventory } from "@/lib/contracts";

/** UI-facing reply from POST /api/analyze. Not part of the shared contracts. */
export type AnalyzeResponse =
  | { ok: true; source: "nebius" | "demo"; inventory: DetectedInventory; notice?: string }
  | { ok: false; error: string };

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
