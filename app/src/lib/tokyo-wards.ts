/** Tokyo's 23 special wards with approximate ward-office coordinates, used for move-distance estimates. */
export type TokyoWard = { slug: string; name: string; nameJa: string; lat: number; lng: number };

export const TOKYO_WARDS: TokyoWard[] = [
  { slug: "adachi", name: "Adachi", nameJa: "足立区", lat: 35.775, lng: 139.805 },
  { slug: "arakawa", name: "Arakawa", nameJa: "荒川区", lat: 35.736, lng: 139.783 },
  { slug: "bunkyo", name: "Bunkyo", nameJa: "文京区", lat: 35.708, lng: 139.752 },
  { slug: "chiyoda", name: "Chiyoda", nameJa: "千代田区", lat: 35.694, lng: 139.754 },
  { slug: "chuo", name: "Chuo", nameJa: "中央区", lat: 35.671, lng: 139.772 },
  { slug: "edogawa", name: "Edogawa", nameJa: "江戸川区", lat: 35.707, lng: 139.868 },
  { slug: "itabashi", name: "Itabashi", nameJa: "板橋区", lat: 35.751, lng: 139.709 },
  { slug: "katsushika", name: "Katsushika", nameJa: "葛飾区", lat: 35.743, lng: 139.847 },
  { slug: "kita", name: "Kita", nameJa: "北区", lat: 35.753, lng: 139.734 },
  { slug: "koto", name: "Koto", nameJa: "江東区", lat: 35.673, lng: 139.817 },
  { slug: "meguro", name: "Meguro", nameJa: "目黒区", lat: 35.641, lng: 139.698 },
  { slug: "minato", name: "Minato", nameJa: "港区", lat: 35.658, lng: 139.752 },
  { slug: "nakano", name: "Nakano", nameJa: "中野区", lat: 35.708, lng: 139.664 },
  { slug: "nerima", name: "Nerima", nameJa: "練馬区", lat: 35.736, lng: 139.652 },
  { slug: "ota", name: "Ota", nameJa: "大田区", lat: 35.561, lng: 139.716 },
  { slug: "setagaya", name: "Setagaya", nameJa: "世田谷区", lat: 35.646, lng: 139.653 },
  { slug: "shibuya", name: "Shibuya", nameJa: "渋谷区", lat: 35.664, lng: 139.698 },
  { slug: "shinagawa", name: "Shinagawa", nameJa: "品川区", lat: 35.609, lng: 139.73 },
  { slug: "shinjuku", name: "Shinjuku", nameJa: "新宿区", lat: 35.694, lng: 139.704 },
  { slug: "suginami", name: "Suginami", nameJa: "杉並区", lat: 35.7, lng: 139.637 },
  { slug: "sumida", name: "Sumida", nameJa: "墨田区", lat: 35.711, lng: 139.801 },
  { slug: "taito", name: "Taito", nameJa: "台東区", lat: 35.713, lng: 139.78 },
  { slug: "toshima", name: "Toshima", nameJa: "豊島区", lat: 35.732, lng: 139.712 },
];

/** Destination strings look like "Setagaya, Tokyo" (as in the shared fixture). */
export function destinationLabel(slug: string): string {
  const ward = TOKYO_WARDS.find((w) => w.slug === slug);
  return ward ? `${ward.name}, Tokyo` : slug;
}

export function findWard(text: string): TokyoWard | null {
  const lower = text.toLowerCase();
  return TOKYO_WARDS.find((w) => lower.includes(w.slug) || text.includes(w.nameJa)) ?? null;
}

/** Straight-line km between two wards (haversine). */
export function wardDistanceKm(a: TokyoWard, b: TokyoWard): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
