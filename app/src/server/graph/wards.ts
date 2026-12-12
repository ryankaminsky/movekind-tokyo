import { readFileSync } from "node:fs";
import path from "node:path";

import type { DisposalRuleDef, SizeBand, WardPackage, WardSlug } from "./types.ts";

export type ItemListRow = { category: string; item: string; feeJpy: number; ticketA: number; ticketB: number };
export type ItemListSnapshot = { url: string; retrievedAt: string; counts: Record<string, number>; items: ItemListRow[] };

export const DATA_DIR = path.join(process.cwd(), "data", "neo4j");

/** The ward's own online item list (all 368 items), saved verbatim. Fees are only ever read from here. */
export const MEGURO_ITEM_LIST: ItemListSnapshot = JSON.parse(
  readFileSync(path.join(DATA_DIR, "meguro-online-item-list.json"), "utf8"),
);

const PROCEDURE = "meguro-bulky-waste-procedure";
const FEES = "meguro-bulky-waste-fees";
const NOT_ACCEPTED = "meguro-items-not-accepted";
const ITEM_LIST = "meguro-online-item-list";

const ANY: SizeBand = { id: "any", label: "Any size", measure: "any", minCm: 0, maxCm: 1_000_000 };
const BULKY_STEPS =
  "Reserve with the Meguro Bulky Waste Reception Center (online or 03-5715-0053), buy Meguro bulky-waste stickers for the confirmed fee, write the collection date and your name or application number on them, and put the item out by 8:00 on collection day.";

function row(officialName: string): ItemListRow {
  const found = MEGURO_ITEM_LIST.items.find((r) => r.item === officialName);
  if (!found) throw new Error(`Meguro item list has no row named "${officialName}"`);
  return found;
}

function stickers(r: ItemListRow): string {
  return [r.ticketA ? `${r.ticketA} × A (¥200)` : "", r.ticketB ? `${r.ticketB} × B (¥300)` : ""]
    .filter(Boolean)
    .join(" + ");
}

/** A rule whose fee and sticker split come straight from one listed row. */
function listed(
  id: string,
  category: string,
  label: string,
  officialName: string,
  band: SizeBand = ANY,
  extraInstructions = "",
): DisposalRuleDef {
  const r = row(officialName);
  return {
    id,
    category,
    kind: "bulky_fee",
    sizeBand: band,
    feeJpy: r.feeJpy,
    stickers: stickers(r),
    feeLabel: `${label} — 「${r.item}」`,
    bookingChannelId: "meguro-sodai-reception",
    instructions: extraInstructions ? `${extraInstructions} ${BULKY_STEPS}` : BULKY_STEPS,
    documentId: ITEM_LIST,
    section: r.item,
  };
}

/** The ward's five storage-furniture bands, defined on the sum of the two longest sides. */
const TWO_SIDE_BANDS = [
  { mark: "小", label: "two longest sides ≤ 140 cm", minCm: 0, maxCm: 140 },
  { mark: "中", label: "two longest sides 140–200 cm", minCm: 140, maxCm: 200 },
  { mark: "大", label: "two longest sides 200–270 cm", minCm: 200, maxCm: 270 },
  { mark: "特大", label: "two longest sides 270–360 cm", minCm: 270, maxCm: 360 },
  { mark: "極大", label: "two longest sides over 360 cm", minCm: 360, maxCm: 1_000_000 },
];

function twoSideFamily(category: string, label: string, prefix: string): DisposalRuleDef[] {
  return TWO_SIDE_BANDS.map((b) => {
    const r = MEGURO_ITEM_LIST.items.find((x) => x.item.startsWith(prefix) && x.item.includes(`【${b.mark}】`));
    if (!r) throw new Error(`Meguro item list has no ${prefix}【${b.mark}】 row`);
    return listed(
      `meguro-${category}-${b.minCm}-${b.maxCm}`,
      category,
      label,
      r.item,
      { id: `two-sides-${b.mark}`, label: b.label, measure: "twoLongestSum", minCm: b.minCm, maxCm: b.maxCm },
      b.minCm >= 200 ? "Any piece with a side of 200 cm or more must be disassembled first." : "",
    );
  });
}

function longestSideBand(id: string, label: string, minCm: number, maxCm: number): SizeBand {
  return { id, label, measure: "longestSide", minCm, maxCm };
}

/**
 * Meguro data package. Every fee and sticker split is read from the saved official item list;
 * category → row mappings and the size thresholds below are the only hand-written parts.
 */
export const MEGURO: WardPackage = {
  ward: { slug: "meguro", name: "Meguro", nameJa: "目黒区" },
  version: "2026-12-12.2",
  status: "loaded",
  collectionLeadDays: 14,
  documents: [
    {
      id: PROCEDURE,
      file: "meguro-bulky-waste-procedure.md",
      format: "markdown",
      title: "Meguro bulky-waste procedure",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tetuzuki.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: FEES,
      file: "meguro-bulky-waste-fees.md",
      format: "markdown",
      title: "Meguro bulky-waste fees for common furniture",
      sourceType: "official_municipal_fee_notice",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tesuryokaitei.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: NOT_ACCEPTED,
      file: "meguro-items-not-accepted.md",
      format: "markdown",
      title: "Meguro items not accepted as bulky waste",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/konnanbutu.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: ITEM_LIST,
      file: "meguro-online-item-list.json",
      format: "item-list-json",
      title: "Meguro Bulky Waste Reception Center online item list (368 items)",
      sourceType: "official_reception_item_list",
      url: MEGURO_ITEM_LIST.url,
      verifiedAt: MEGURO_ITEM_LIST.retrievedAt,
    },
  ],
  bookingChannels: [
    {
      id: "meguro-sodai-reception",
      label: "Meguro Bulky Waste Reception Center",
      url: "https://www2.sodai-web.jp/meguro/index.html",
      phone: "03-5715-0053",
    },
    {
      id: "home-appliance-recycling",
      label: "Home appliance recycling (retailer or manufacturer)",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/kaden4.html",
    },
    {
      id: "pc-recycling",
      label: "PC recycling (manufacturer or courier)",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/pc.html",
    },
  ],
  rules: [
    // Seating
    listed("meguro-sofa-one-seat", "sofa", "One-seat sofa", "椅子 （ソファー。応接用一人掛け）", {
      id: "sofa-one-seat",
      label: "width ≤ 100 cm treated as one-seat (assumption)",
      measure: "width",
      minCm: 0,
      maxCm: 100,
    }),
    listed("meguro-sofa-two-plus", "sofa", "Sofa for two or more", "椅子 （ソファー。応接用二人以上掛け ２００ｃｍ以下）", {
      id: "sofa-two-plus",
      label: "width 100–200 cm (two or more seats)",
      measure: "width",
      minCm: 100,
      maxCm: 200,
    }),
    listed("meguro-chair", "chair", "Dining chair", "椅子 （テーブル用椅子）"),
    // Tables (non-glass), by longest side
    listed("meguro-table-s", "table", "Table", "テーブル（最大辺１００ｃｍ以下）", longestSideBand("table-s", "longest side ≤ 100 cm", 0, 100)),
    listed(
      "meguro-table-m",
      "table",
      "Table",
      "テーブル （ガラス製天板を除く） 最大辺又は直径が １００ｃｍ超１５０ｃｍ以下",
      longestSideBand("table-m", "longest side 100–150 cm", 100, 150),
    ),
    listed(
      "meguro-table-l",
      "table",
      "Table",
      "テーブル （ガラス製天板を除く） 最大辺又は直径が １５０ｃｍ超",
      longestSideBand("table-l", "longest side over 150 cm", 150, 1_000_000),
    ),
    listed("meguro-desk", "desk", "Desk (single pedestal)", "机 （片袖机）"),
    // Beds and bedding
    listed("meguro-bed-single", "bed", "Single bed frame (mattress separate)", "ベッド （シングルベッド：ベッドマットを除く）", {
      id: "bed-single",
      label: "width ≤ 120 cm treated as single (assumption)",
      measure: "width",
      minCm: 0,
      maxCm: 120,
    }),
    listed(
      "meguro-bed-double",
      "bed",
      "Semi-double or larger bed frame (mattress separate)",
      "ベッド （ダブル・キング・クイーンベッド：ベッドマットを除く）",
      { id: "bed-double", label: "width over 120 cm (semi-double or larger)", measure: "width", minCm: 120, maxCm: 1_000_000 },
    ),
    listed(
      "meguro-mattress-thin",
      "mattress",
      "Thin mattress",
      "マットレス（スプリング（無）厚さ１０ｃｍ未満のもの。厚さ１０ｃｍ以上の場合は「ベッドマット」）",
      { id: "mattress-thin", label: "thickness under 10 cm", measure: "height", minCm: 0, maxCm: 9.99 },
    ),
    listed("meguro-mattress-thick", "mattress", "Bed mattress", "ベッドマット（厚さ１０ｃｍ以上のもの。分割式の厚マットレスを含む）", {
      id: "mattress-thick",
      label: "thickness 10 cm or more",
      measure: "height",
      minCm: 9.99,
      maxCm: 1_000_000,
    }),
    listed("meguro-futon", "futon", "Futon (up to two pieces)", "布団【敷き・掛け問わず２枚まで】"),
    listed("meguro-clothes-rack", "clothes-rack", "Clothes rack", "パイプハンガー、ハンガーラック、ポールハンガー"),
    // Storage furniture, by the sum of the two longest sides
    ...twoSideFamily("storage", "Shelf / cupboard / cabinet", "棚・食器棚"),
    ...twoSideFamily("bookshelf", "Bookshelf", "書棚・本棚"),
    ...twoSideFamily("tv-stand", "TV stand", "テレビ台・コーナーボード"),
    ...twoSideFamily("chest", "Chest of drawers", "たんす・チェスト"),
    ...twoSideFamily("rack", "Rack", "ラック・ランドリーラック"),
    // Appliances that are bulky waste
    listed("meguro-fan-heater", "heater", "Fan heater", "暖房器具 【ファンヒーター】", ANY, "Empty all kerosene first — the ward does not handle petroleum products."),
    listed(
      "meguro-stove",
      "stove",
      "Stove / electric heater",
      "暖房器具 【ストーブ・電気ストーブ・ハロゲンヒーター】",
      ANY,
      "Empty all kerosene first — the ward does not handle petroleum products.",
    ),
    listed("meguro-microwave", "microwave", "Microwave", "電子レンジ"),
    listed("meguro-kotatsu", "kotatsu", "Kotatsu (furniture style)", "こたつ （家具調）"),
    listed("meguro-vacuum", "vacuum", "Vacuum cleaner", "掃除機"),
    listed("meguro-fan", "fan", "Electric fan", "扇風機"),
    listed("meguro-lamp", "lamp", "Lighting fixture", "照明器具"),
    listed("meguro-bicycle", "bicycle", "Bicycle (over 16 inch, non-electric)", "自転車（１６インチ超：大人用三輪車を含む：電動付を除く）"),
    // Not collected by the ward
    ...(["tv", "refrigerator", "washing-machine", "air-conditioner"] as const).map(
      (category): DisposalRuleDef => ({
        id: `meguro-${category}-recycling-law`,
        category,
        kind: "not_accepted",
        sizeBand: ANY,
        feeJpy: null,
        stickers: null,
        feeLabel: "Home Appliance Recycling Law item — recycling fee set by the manufacturer",
        bookingChannelId: "home-appliance-recycling",
        instructions:
          "Not collected as bulky waste. Ask the shop you buy a replacement from, or the shop you bought it from, to take it back, or use the manufacturer's collection route and pay its recycling fee.",
        documentId: NOT_ACCEPTED,
        section: "Home appliance recycling law items",
      }),
    ),
    {
      id: "meguro-computer-pc-recycling",
      category: "computer",
      kind: "not_accepted",
      sizeBand: ANY,
      feeJpy: null,
      stickers: null,
      feeLabel: "PC recycling route",
      bookingChannelId: "pc-recycling",
      instructions: "Not collected as bulky waste. Use the manufacturer's PC collection or a courier collection service.",
      documentId: NOT_ACCEPTED,
      section: "Personal computers",
    },
  ],
};

function notLoaded(slug: WardSlug, name: string, nameJa: string): WardPackage {
  return {
    ward: { slug, name, nameJa },
    version: "0",
    status: "not_loaded",
    collectionLeadDays: 14,
    documents: [],
    bookingChannels: [],
    rules: [],
  };
}

/** Shibuya and Minato share the schema but are not populated until the Meguro flow is stable. */
export const WARD_PACKAGES: Record<WardSlug, WardPackage> = {
  meguro: MEGURO,
  shibuya: notLoaded("shibuya", "Shibuya", "渋谷区"),
  minato: notLoaded("minato", "Minato", "港区"),
};
