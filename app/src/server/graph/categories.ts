/**
 * Shared item categories (graph ItemCategory nodes). Vision output and user edits are free text,
 * so they are mapped onto these slugs deterministically before any rule lookup.
 */
export type CategoryDef = { slug: string; name: string; aliases: string[] };

export const CATEGORIES: CategoryDef[] = [
  { slug: "sofa", name: "Sofa", aliases: ["sofa", "couch", "loveseat", "settee", "ソファ", "ソファー"] },
  { slug: "chair", name: "Chair", aliases: ["chair", "stool", "armchair", "dining chair", "office chair", "いす", "椅子"] },
  {
    slug: "table",
    name: "Table",
    aliases: ["table", "dining table", "coffee table", "low table", "side table", "chabudai", "テーブル", "座卓"],
  },
  { slug: "desk", name: "Desk", aliases: ["desk", "writing desk", "机"] },
  { slug: "bed", name: "Bed frame", aliases: ["bed", "bed frame", "ベッド"] },
  { slug: "mattress", name: "Mattress", aliases: ["mattress", "bed mattress", "ベッドマット", "マットレス"] },
  { slug: "futon", name: "Futon", aliases: ["futon", "布団"] },
  { slug: "clothes-rack", name: "Clothes rack", aliases: ["clothes rack", "hanger rack", "pipe hanger", "garment rack", "coat rack"] },
  { slug: "bookshelf", name: "Bookshelf", aliases: ["bookshelf", "bookcase", "book shelf", "本棚"] },
  { slug: "tv-stand", name: "TV stand", aliases: ["tv stand", "tv board", "tv cabinet", "media console", "media cabinet", "テレビ台"] },
  { slug: "chest", name: "Chest of drawers", aliases: ["chest", "drawers", "chest of drawers", "dresser", "wardrobe", "たんす", "チェスト"] },
  { slug: "rack", name: "Rack", aliases: ["rack", "laundry rack", "shoe rack", "ラック"] },
  {
    slug: "storage",
    name: "Shelf / cupboard / cabinet",
    aliases: ["shelf", "shelves", "cabinet", "cupboard", "sideboard", "nightstand", "closet", "storage", "食器棚", "棚"],
  },
  { slug: "heater", name: "Heater", aliases: ["heater", "fan heater", "kerosene heater", "oil heater", "ファンヒーター"] },
  { slug: "stove", name: "Stove", aliases: ["stove", "kerosene stove", "electric stove", "ストーブ"] },
  { slug: "microwave", name: "Microwave", aliases: ["microwave", "電子レンジ"] },
  { slug: "kotatsu", name: "Kotatsu", aliases: ["kotatsu", "こたつ"] },
  { slug: "vacuum", name: "Vacuum cleaner", aliases: ["vacuum", "vacuum cleaner", "掃除機"] },
  { slug: "fan", name: "Electric fan", aliases: ["fan", "electric fan", "扇風機"] },
  { slug: "lamp", name: "Lighting", aliases: ["lamp", "floor lamp", "light", "照明"] },
  { slug: "bicycle", name: "Bicycle", aliases: ["bicycle", "bike", "自転車"] },
  { slug: "tv", name: "Television", aliases: ["tv", "television", "flat screen", "テレビ"] },
  { slug: "refrigerator", name: "Refrigerator", aliases: ["refrigerator", "fridge", "freezer", "冷蔵庫"] },
  { slug: "washing-machine", name: "Washing machine", aliases: ["washing machine", "washer", "dryer", "洗濯機"] },
  { slug: "air-conditioner", name: "Air conditioner", aliases: ["air conditioner", "aircon", "エアコン"] },
  { slug: "computer", name: "Computer", aliases: ["computer", "pc", "laptop", "monitor", "display", "パソコン"] },
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function matches(text: string, alias: string): boolean {
  if (/^[\x00-\x7f]+$/.test(alias)) {
    return new RegExp(`(^|[^a-z])${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?($|[^a-z])`).test(text);
  }
  return text.includes(alias);
}

/**
 * Resolve a free-text category (and, failing that, the item name) to a canonical slug.
 * Longer aliases win so "tv stand" maps to the TV stand rules rather than the TV rule.
 */
export function resolveCategory(category: string, name = ""): string | null {
  const aliases = CATEGORIES.flatMap((c) => c.aliases.map((alias) => ({ slug: c.slug, alias })));
  aliases.sort((a, b) => b.alias.length - a.alias.length);
  for (const text of [normalize(category), normalize(name)]) {
    if (!text) continue;
    const hit = aliases.find(({ alias }) => matches(text, alias));
    if (hit) return hit.slug;
  }
  return null;
}
