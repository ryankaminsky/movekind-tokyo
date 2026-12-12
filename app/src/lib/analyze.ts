import { detectedInventorySchema, type DetectedInventory } from "@/lib/contracts";
import { demoInventory } from "@/fixtures/demo";

/**
 * Photo analysis entry point for the UI.
 * M1 returns the shared demo fixture; the Nebius vision call replaces the body later.
 */
export async function analyzePhoto(photo: File | null): Promise<DetectedInventory> {
  void photo;
  await new Promise((resolve) => setTimeout(resolve, 1200));
  return detectedInventorySchema.parse(structuredClone(demoInventory));
}
