import { demoInventory } from "@/fixtures/demo";
import { MAX_PHOTO_BYTES, type AnalyzeResponse } from "@/lib/analyze-response";
import { analyzeWithNebius, nebiusConfig } from "@/lib/nebius";
import { NoFurnitureError } from "@/lib/vision";

function reply(body: AnalyzeResponse, status = 200) {
  return Response.json(body, { status });
}

function demo(notice: string) {
  return reply({ ok: true, source: "demo", inventory: structuredClone(demoInventory), notice });
}

export async function POST(request: Request) {
  let photo: FormDataEntryValue | null;
  try {
    photo = (await request.formData()).get("photo");
  } catch {
    return reply({ ok: false, error: "Send the photo as multipart form data." }, 400);
  }

  if (!(photo instanceof File) || photo.size === 0) {
    return reply({ ok: false, error: "Choose a photo to analyze." }, 400);
  }
  if (!photo.type.startsWith("image/")) {
    return reply({ ok: false, error: "That file isn't an image." }, 415);
  }
  if (photo.size > MAX_PHOTO_BYTES) {
    return reply({ ok: false, error: "That photo is over 8 MB. Try a smaller one." }, 413);
  }

  const config = nebiusConfig();
  if (!config) {
    return demo("Live photo analysis isn't configured yet, so this is the demo room.");
  }

  const bytes = Buffer.from(await photo.arrayBuffer());
  const dataUrl = `data:${photo.type};base64,${bytes.toString("base64")}`;

  try {
    const { inventory, boxes } = await analyzeWithNebius({ dataUrl, imageId: crypto.randomUUID() }, config);
    return reply({ ok: true, source: "nebius", inventory, boxes });
  } catch (error) {
    if (error instanceof NoFurnitureError) {
      return reply(
        { ok: false, error: "We couldn't spot any furniture in that photo. Try a wider shot of the room." },
        422,
      );
    }
    console.error("[analyze] Nebius vision call failed:", error);
    return demo("Live analysis hit a problem, so this is the demo room. Try again in a moment.");
  }
}
