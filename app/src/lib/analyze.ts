import { demoInventory } from "@/fixtures/demo";
import { DEMO_PHOTO_RECORDED_AT, DEMO_PHOTO_URL, demoPhotoBoxes, demoPhotoInventory } from "@/fixtures/demo-photo";
import type { AnalyzeResponse } from "@/lib/analyze-response";
import { detectedInventorySchema, type DetectedInventory } from "@/lib/contracts";

export type AnalyzeResult = {
  inventory: DetectedInventory;
  /** nebius = live call; recorded = saved Nebius result for the demo photo; demo = shared fixture. */
  source: "nebius" | "recorded" | "demo";
  notice?: string;
  /** Item bounding boxes for thumbnails, when the analysis provided them. */
  boxes?: Record<string, [number, number, number, number]>;
};

const MAX_EDGE_PX = 1600;

/** Shrink large phone photos before upload; falls back to the original file if the browser can't decode it. */
async function downscale(photo: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && photo.size < 2_000_000) return photo;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? photo;
  } catch {
    return photo;
  }
}

/** Photo → inventory. With no photo, returns the shared demo room without calling the server. */
export async function analyzePhoto(photo: File | null): Promise<AnalyzeResult> {
  if (!photo) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return { inventory: detectedInventorySchema.parse(structuredClone(demoInventory)), source: "demo" };
  }

  const body = new FormData();
  const upload = await downscale(photo);
  body.append("photo", upload, upload === photo ? photo.name : "photo.jpg");

  const res = await fetch("/api/analyze", { method: "POST", body });
  const data = (await res.json().catch(() => null)) as AnalyzeResponse | null;
  if (!data) throw new Error("The server sent an unreadable reply. Please try again.");
  if (!data.ok) throw new Error(data.error);

  return {
    inventory: detectedInventorySchema.parse(data.inventory),
    source: data.source,
    notice: data.notice,
    ...(data.boxes ? { boxes: data.boxes } : {}),
  };
}

/** Fetch the bundled demo photo as a File so it can be previewed and analysed like an upload. */
export async function loadDemoPhoto(): Promise<File> {
  const res = await fetch(DEMO_PHOTO_URL);
  if (!res.ok) throw new Error("The demo photo is missing.");
  const blob = await res.blob();
  return new File([blob], "apt1.jpeg", { type: blob.type || "image/jpeg" });
}

/**
 * Demo path: analyse the demo photo live through Nebius. If live analysis isn't available, use the
 * recorded Nebius result for this same photo (labelled as a recording), so the cards still match the image.
 */
export async function analyzeDemoPhoto(photo: File): Promise<AnalyzeResult> {
  const recorded = (reason: string): AnalyzeResult => ({
    inventory: detectedInventorySchema.parse(structuredClone(demoPhotoInventory)),
    source: "recorded",
    boxes: demoPhotoBoxes,
    notice: `${reason} Showing a recorded Nebius analysis of this demo photo (captured ${DEMO_PHOTO_RECORDED_AT}).`,
  });
  try {
    const live = await analyzePhoto(photo);
    return live.source === "nebius" ? live : recorded("Live photo analysis isn't available right now.");
  } catch {
    return recorded("Live photo analysis failed.");
  }
}
