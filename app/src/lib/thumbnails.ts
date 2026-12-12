export type Box = [number, number, number, number];

const MAX_EDGE_PX = 192;
const PAD = 0.03;

/**
 * Crop one thumbnail per item from the uploaded photo, in the browser.
 * Boxes are fractions of the image ([x0, y0, x1, y1]); a small margin keeps edges visible.
 * Returns data URLs keyed by item id; items whose crop fails are simply left out.
 */
export async function cropThumbnails(photo: Blob, boxes: Record<string, Box>): Promise<Record<string, string>> {
  const entries = Object.entries(boxes);
  if (entries.length === 0) return {};
  const bitmap = await createImageBitmap(photo);
  const out: Record<string, string> = {};
  try {
    for (const [id, [x0, y0, x1, y1]] of entries) {
      const sx = Math.max(0, x0 - PAD) * bitmap.width;
      const sy = Math.max(0, y0 - PAD) * bitmap.height;
      const sw = (Math.min(1, x1 + PAD) - Math.max(0, x0 - PAD)) * bitmap.width;
      const sh = (Math.min(1, y1 + PAD) - Math.max(0, y0 - PAD)) * bitmap.height;
      if (sw < 4 || sh < 4) continue;
      const scale = Math.min(1, MAX_EDGE_PX / Math.max(sw, sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      out[id] = canvas.toDataURL("image/jpeg", 0.85);
    }
  } finally {
    bitmap.close();
  }
  return out;
}
