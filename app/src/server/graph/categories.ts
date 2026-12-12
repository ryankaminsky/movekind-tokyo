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
    aliases: ["table", "dining table", "coffee table", "low table", "side table", "kotatsu", "テーブル"],
  },
  { slug: "desk", name: "Desk", aliases: ["desk", "writing desk", "机"] },
  { slug: "bed", name: "Bed / mattress", aliases: ["bed", "mattress", "bed frame", "ベッド", "ベッドマット"] },
  { slug: "futon", name: "Futon", aliases: ["futon", "布団"] },
  { slug: "clothes-rack", name: "Clothes rack", aliases: ["clothes rack", "hanger rack", "pipe hanger", "garment rack", "coat rack"] },
  {
    slug: "storage",
    name: "Storage furniture",
    aliases: [
      "shelf",
      "shelves",
      "bookshelf",
      "bookcase",
      "rack",
      "cabinet",
      "wardrobe",
      "closet",
      "chest",
      "drawers",
      "dresser",
      "cupboard",
      "tv stand",
      "tv board",
      "media console",
      "sideboard",
      "nightstand",
      "storage",
      "本棚",
      "棚",
    ],
  },
  { slug: "heater", name: "Heater", aliases: ["heater", "kerosene heater", "fan heater", "stove", "ストーブ"] },
  { slug: "microwave", name: "Microwave", aliases: ["microwave", "電子レンジ"] },
  { slug: "tv", name: "Television", aliases: ["tv", "television", "flat-screen", "テレビ"] },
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
 * Longer aliases win so "tv stand" maps to storage rather than tv.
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
