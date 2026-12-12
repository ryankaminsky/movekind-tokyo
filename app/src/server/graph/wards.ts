import { readFileSync } from "node:fs";
import path from "node:path";

import type { DisposalRuleDef, Measure, SizeBand, WardPackage, WardSlug } from "./types.ts";

export type ItemListRow = {
  category: string;
  item: string;
  feeJpy: number;
  ticketA: number;
  ticketB: number;
  synonyms?: string;
};
export type ItemListSnapshot = { url: string; retrievedAt: string; counts: Record<string, number>; items: ItemListRow[] };

export const DATA_DIR = path.join(process.cwd(), "data", "neo4j");

function loadSnapshot(file: string): ItemListSnapshot {
  return JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));
}

/** Each ward's own item list, saved verbatim. Fees are only ever read from these. */
export const MEGURO_ITEM_LIST = loadSnapshot("meguro-online-item-list.json");
export const SHIBUYA_ITEM_LIST = loadSnapshot("shibuya-online-item-list.json");

const ANY: SizeBand = { id: "any", label: "Any size", measure: "any", minCm: 0, maxCm: 1_000_000 };
const OPEN = 1_000_000;
/** "under X cm" is stored as an inclusive bound just below X. */
const UNDER = (cm: number) => cm - 0.01;

function band(id: string, label: string, measure: Measure, minCm: number, maxCm: number): SizeBand {
  return { id, label, measure, minCm, maxCm };
}

function stickers(r: ItemListRow): string {
  return [r.ticketA ? `${r.ticketA} × A (¥200)` : "", r.ticketB ? `${r.ticketB} × B (¥300)` : ""].filter(Boolean).join(" + ");
}

/**
 * Rule builders for one ward. Every fee and sticker split is read from that ward's listed row;
 * the category → row mapping and the band thresholds are the only hand-written parts.
 */
function ruleKit(opts: { ward: WardSlug; list: ItemListSnapshot; listDocId: string; bookingId: string; steps: string }) {
  const find = (match: (item: string) => boolean, what: string): ItemListRow => {
    const hits = opts.list.items.filter((r) => match(r.item));
    if (hits.length !== 1) throw new Error(`${opts.ward} item list: expected one row for ${what}, found ${hits.length}`);
    return hits[0];
  };
  const exact = (name: string) => find((item) => item === name, `"${name}"`);
  const starting = (prefix: string) => find((item) => item.startsWith(prefix), `prefix "${prefix}"`);

  const listed = (
    id: string,
    category: string,
    label: string,
    row: ItemListRow,
    sizeBand: SizeBand = ANY,
    extraInstructions = "",
  ): DisposalRuleDef => {
    if (row.ticketA * 200 + row.ticketB * 300 !== row.feeJpy) {
      throw new Error(`${opts.ward}: rule ${id} uses 「${row.item}」, whose tickets don't add up to its fee`);
    }
    return {
    id: `${opts.ward}-${id}`,
    category,
    kind: "bulky_fee",
    sizeBand,
    feeJpy: row.feeJpy,
    stickers: stickers(row),
    feeLabel: `${label} — 「${row.item}」`,
    bookingChannelId: opts.bookingId,
    instructions: extraInstructions ? `${extraInstructions} ${opts.steps}` : opts.steps,
    documentId: opts.listDocId,
    section: row.item,
    };
  };

  /** A five-step size family, e.g. 本棚【小】…【極大】 or 本棚 サイズA…E. */
  const family = (
    category: string,
    label: string,
    rowFor: (mark: string) => ItemListRow,
    bands: { mark: string; label: string; measure: Measure; minCm: number; maxCm: number }[],
    dismantleNote: string,
  ) =>
    bands.map((b, i) =>
      listed(
        // Stable ids like "chest-200-270" so re-seeding updates rules in place.
        `${category}-${Math.round(b.minCm)}-${Math.round(b.maxCm)}`,
        category,
        label,
        rowFor(b.mark),
        band(`${b.measure}-${i + 1}`, b.label, b.measure, b.minCm, b.maxCm),
        i >= 2 ? dismantleNote : "",
      ),
    );

  return { exact, starting, listed, family };
}

function notAccepted(
  ward: WardSlug,
  documentId: string,
  recyclingChannel: string,
  pcChannel: string,
  recyclingInstructions: string,
): DisposalRuleDef[] {
  return [
    ...(["tv", "refrigerator", "washing-machine", "air-conditioner"] as const).map(
      (category): DisposalRuleDef => ({
        id: `${ward}-${category}-recycling-law`,
        category,
        kind: "not_accepted",
        sizeBand: ANY,
        feeJpy: null,
        stickers: null,
        feeLabel: "Home Appliance Recycling Law item — recycling fee set by the manufacturer",
        bookingChannelId: recyclingChannel,
        instructions: recyclingInstructions,
        documentId,
        section: "Home appliance recycling law items",
      }),
    ),
    {
      id: `${ward}-computer-pc-recycling`,
      category: "computer",
      kind: "not_accepted",
      sizeBand: ANY,
      feeJpy: null,
      stickers: null,
      feeLabel: "PC recycling route",
      bookingChannelId: pcChannel,
      instructions: "Not collected as bulky waste. Use the maker's PC collection or a courier collection service.",
      documentId,
      section: "Personal computers",
    },
  ];
}

const RECYCLING_STEPS =
  "Not collected as bulky waste. Ask the shop you buy a replacement from, or the shop you bought it from, to take it back, or use the manufacturer's collection route and pay its recycling fee.";
const KEROSENE = "Empty all kerosene first — the ward does not handle petroleum products.";

/* ----------------------------------------------------------------------------------------------
 * Meguro
 * -------------------------------------------------------------------------------------------- */

const MEGURO_STEPS =
  "Reserve with the Meguro Bulky Waste Reception Center (online or 03-5715-0053), buy Meguro bulky-waste stickers for the confirmed fee, write the collection date and your name or application number on them, and put the item out by 8:00 on collection day.";

const meguro = ruleKit({
  ward: "meguro",
  list: MEGURO_ITEM_LIST,
  listDocId: "meguro-online-item-list",
  bookingId: "meguro-sodai-reception",
  steps: MEGURO_STEPS,
});

/** Meguro's storage bands: the sum of the two longest sides. */
const MEGURO_TWO_SIDE = [
  { mark: "小", label: "two longest sides ≤ 140 cm", measure: "twoLongestSum" as const, minCm: 0, maxCm: 140 },
  { mark: "中", label: "two longest sides 140–200 cm", measure: "twoLongestSum" as const, minCm: 140, maxCm: 200 },
  { mark: "大", label: "two longest sides 200–270 cm", measure: "twoLongestSum" as const, minCm: 200, maxCm: 270 },
  { mark: "特大", label: "two longest sides 270–360 cm", measure: "twoLongestSum" as const, minCm: 270, maxCm: 360 },
  { mark: "極大", label: "two longest sides over 360 cm", measure: "twoLongestSum" as const, minCm: 360, maxCm: OPEN },
];
const MEGURO_DISMANTLE = "Any piece with a side of 200 cm or more must be disassembled first.";
const meguroFamily = (category: string, label: string, prefix: string) =>
  meguro.family(
    category,
    label,
    (mark) => findMark(MEGURO_ITEM_LIST, prefix, `【${mark}】`),
    MEGURO_TWO_SIDE,
    MEGURO_DISMANTLE,
  );

function findMark(list: ItemListSnapshot, prefix: string, mark: string): ItemListRow {
  const hits = list.items.filter((r) => r.item.startsWith(prefix) && r.item.includes(mark));
  if (hits.length !== 1) throw new Error(`item list: expected one ${prefix}${mark} row, found ${hits.length}`);
  return hits[0];
}

export const MEGURO: WardPackage = {
  ward: { slug: "meguro", name: "Meguro", nameJa: "目黒区" },
  version: "2026-12-12.2",
  status: "loaded",
  collectionLeadDays: 14,
  leadDaysStated: true,
  reception: {
    label: "Meguro Bulky Waste Reception Center",
    phone: "03-5715-0053",
    hours: "Mon–Sat 8:00–19:00",
    url: "https://www2.sodai-web.jp/meguro/index.html",
  },
  documents: [
    {
      id: "meguro-bulky-waste-procedure",
      file: "meguro-bulky-waste-procedure.md",
      format: "markdown",
      title: "Meguro bulky-waste procedure",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tetuzuki.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: "meguro-bulky-waste-fees",
      file: "meguro-bulky-waste-fees.md",
      format: "markdown",
      title: "Meguro bulky-waste fees for common furniture",
      sourceType: "official_municipal_fee_notice",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tesuryokaitei.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: "meguro-items-not-accepted",
      file: "meguro-items-not-accepted.md",
      format: "markdown",
      title: "Meguro items not accepted as bulky waste",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/konnanbutu.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: "meguro-online-item-list",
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
    meguro.listed("sofa-one-seat", "sofa", "One-seat sofa", meguro.exact("椅子 （ソファー。応接用一人掛け）"),
      band("sofa-one-seat", "width ≤ 100 cm treated as one-seat (assumption)", "width", 0, 100)),
    meguro.listed("sofa-two-plus", "sofa", "Sofa for two or more", meguro.exact("椅子 （ソファー。応接用二人以上掛け ２００ｃｍ以下）"),
      band("sofa-two-plus", "width 100–200 cm (two or more seats)", "width", 100, 200)),
    meguro.listed("chair", "chair", "Dining chair", meguro.exact("椅子 （テーブル用椅子）")),
    meguro.listed("table-s", "table", "Table", meguro.exact("テーブル（最大辺１００ｃｍ以下）"),
      band("table-s", "longest side ≤ 100 cm", "longestSide", 0, 100)),
    meguro.listed("table-m", "table", "Table", meguro.exact("テーブル （ガラス製天板を除く） 最大辺又は直径が １００ｃｍ超１５０ｃｍ以下"),
      band("table-m", "longest side 100–150 cm", "longestSide", 100, 150)),
    meguro.listed("table-l", "table", "Table", meguro.exact("テーブル （ガラス製天板を除く） 最大辺又は直径が １５０ｃｍ超"),
      band("table-l", "longest side over 150 cm", "longestSide", 150, OPEN)),
    meguro.listed("desk", "desk", "Desk (single pedestal)", meguro.exact("机 （片袖机）")),
    meguro.listed("bed-single", "bed", "Single bed frame (mattress separate)", meguro.exact("ベッド （シングルベッド：ベッドマットを除く）"),
      band("bed-single", "width ≤ 120 cm treated as single (assumption)", "width", 0, 120)),
    meguro.listed("bed-double", "bed", "Semi-double or larger bed frame (mattress separate)",
      meguro.exact("ベッド （ダブル・キング・クイーンベッド：ベッドマットを除く）"),
      band("bed-double", "width over 120 cm (semi-double or larger)", "width", 120, OPEN)),
    meguro.listed("mattress-thin", "mattress", "Thin mattress",
      meguro.exact("マットレス（スプリング（無）厚さ１０ｃｍ未満のもの。厚さ１０ｃｍ以上の場合は「ベッドマット」）"),
      band("mattress-thin", "thickness under 10 cm", "height", 0, UNDER(10))),
    meguro.listed("mattress-thick", "mattress", "Bed mattress", meguro.exact("ベッドマット（厚さ１０ｃｍ以上のもの。分割式の厚マットレスを含む）"),
      band("mattress-thick", "thickness 10 cm or more", "height", UNDER(10), OPEN)),
    meguro.listed("futon", "futon", "Futon (up to two pieces)", meguro.exact("布団【敷き・掛け問わず２枚まで】")),
    meguro.listed("clothes-rack", "clothes-rack", "Clothes rack", meguro.exact("パイプハンガー、ハンガーラック、ポールハンガー")),
    ...meguroFamily("storage", "Shelf / cupboard / cabinet", "棚・食器棚"),
    ...meguroFamily("bookshelf", "Bookshelf", "書棚・本棚"),
    ...meguroFamily("tv-stand", "TV stand", "テレビ台・コーナーボード"),
    ...meguroFamily("chest", "Chest of drawers", "たんす・チェスト"),
    ...meguroFamily("rack", "Rack", "ラック・ランドリーラック"),
    meguro.listed("fan-heater", "heater", "Fan heater", meguro.exact("暖房器具 【ファンヒーター】"), ANY, KEROSENE),
    meguro.listed("stove", "stove", "Stove / electric heater", meguro.exact("暖房器具 【ストーブ・電気ストーブ・ハロゲンヒーター】"), ANY, KEROSENE),
    meguro.listed("microwave", "microwave", "Microwave", meguro.exact("電子レンジ")),
    meguro.listed("kotatsu", "kotatsu", "Kotatsu (furniture style)", meguro.exact("こたつ （家具調）")),
    meguro.listed("vacuum", "vacuum", "Vacuum cleaner", meguro.exact("掃除機")),
    meguro.listed("fan", "fan", "Electric fan", meguro.exact("扇風機")),
    meguro.listed("lamp", "lamp", "Lighting fixture", meguro.exact("照明器具")),
    meguro.listed("bicycle", "bicycle", "Bicycle (over 16 inch, non-electric)", meguro.exact("自転車（１６インチ超：大人用三輪車を含む：電動付を除く）")),
    ...notAccepted("meguro", "meguro-items-not-accepted", "home-appliance-recycling", "pc-recycling", RECYCLING_STEPS),
  ],
};

/* ----------------------------------------------------------------------------------------------
 * Shibuya
 * -------------------------------------------------------------------------------------------- */

const SHIBUYA_STEPS =
  "Book with the Shibuya Bulky Waste Reception Center (web, LINE or 03-6834-4777, Mon–Sat 9:00–17:00), buy Shibuya bulky-waste tickets for the confirmed fee at a convenience store, attach them where they can be seen, and put the item at your front door (ground floor for apartments) by 8:00 on collection day.";

const shibuya = ruleKit({
  ward: "shibuya",
  list: SHIBUYA_ITEM_LIST,
  listDocId: "shibuya-online-item-list",
  bookingId: "shibuya-sodai-reception",
  steps: SHIBUYA_STEPS,
});

/** Shibuya's box-furniture bands: the total of width and height. */
const SHIBUYA_WIDTH_HEIGHT = [
  { mark: "サイズA", label: "width + height ≤ 135 cm", measure: "widthPlusHeight" as const, minCm: 0, maxCm: 135 },
  { mark: "サイズB", label: "width + height 135–180 cm", measure: "widthPlusHeight" as const, minCm: 135, maxCm: 180 },
  { mark: "サイズC", label: "width + height 180–270 cm", measure: "widthPlusHeight" as const, minCm: 180, maxCm: 270 },
  { mark: "サイズD", label: "width + height 270–360 cm", measure: "widthPlusHeight" as const, minCm: 270, maxCm: UNDER(360) },
  { mark: "サイズE", label: "width + height 360 cm or more", measure: "widthPlusHeight" as const, minCm: UNDER(360), maxCm: OPEN },
];
const SHIBUYA_DISMANTLE = "Anything with a side over 180 cm must be cut or dismantled to 180 cm or less.";
const shibuyaFamily = (category: string, label: string, prefix: string) =>
  shibuya.family(category, label, (mark) => findMark(SHIBUYA_ITEM_LIST, prefix, mark), SHIBUYA_WIDTH_HEIGHT, SHIBUYA_DISMANTLE);

export const SHIBUYA: WardPackage = {
  ward: { slug: "shibuya", name: "Shibuya", nameJa: "渋谷区" },
  version: "2026-12-12.1",
  status: "loaded",
  // Shibuya's page does not state a waiting time; assume the same two weeks as Meguro and say so.
  collectionLeadDays: 14,
  leadDaysStated: false,
  reception: {
    label: "Shibuya Bulky Waste Reception Center",
    phone: "03-6834-4777",
    hours: "Mon–Sat 9:00–17:00",
    url: "https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/gomi_sodai.html",
  },
  documents: [
    {
      id: "shibuya-bulky-waste-procedure",
      file: "shibuya-bulky-waste-procedure.md",
      format: "markdown",
      title: "Shibuya bulky-waste procedure",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/gomi_sodai.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: "shibuya-items-not-accepted",
      file: "shibuya-items-not-accepted.md",
      format: "markdown",
      title: "Shibuya items not accepted as bulky waste",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/gomi_sodai.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: "shibuya-online-item-list",
      file: "shibuya-online-item-list.json",
      format: "item-list-json",
      title: "Shibuya bulky-waste item fee list (433 items)",
      sourceType: "official_reception_item_list",
      url: SHIBUYA_ITEM_LIST.url,
      verifiedAt: SHIBUYA_ITEM_LIST.retrievedAt,
    },
  ],
  bookingChannels: [
    {
      id: "shibuya-sodai-reception",
      label: "Shibuya Bulky Waste Reception Center",
      url: "https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/gomi_sodai.html",
      phone: "03-6834-4777",
    },
    {
      id: "kaden23-recycling-center",
      label: "23-ward Home Appliance Recycling Reception Center",
      url: "https://kaden23rc.jp/kaden23rc/",
    },
    {
      id: "shibuya-pc-recycling",
      label: "PC recycling (maker or courier)",
      url: "https://www.city.shibuya.tokyo.jp/kurashi/gomi/recycle/pc.html",
    },
  ],
  rules: [
    shibuya.listed("sofa-one-seat", "sofa", "One-seat sofa", shibuya.exact("ソファー（1人掛け）"),
      band("sofa-one-seat", "width ≤ 100 cm treated as one-seat (assumption)", "width", 0, 100)),
    shibuya.listed("sofa-two-seat", "sofa", "Two-seat sofa", shibuya.exact("ソファー（2人掛け）"),
      band("sofa-two-seat", "width 100–180 cm treated as two-seat (assumption)", "width", 100, 180)),
    shibuya.listed("sofa-three-plus", "sofa", "Three-seat or L-shaped sofa", shibuya.exact("ソファー（3人掛け以上のもの・L型）"),
      band("sofa-three-plus", "width over 180 cm (three or more seats)", "width", 180, OPEN)),
    shibuya.listed("chair", "chair", "Chair", shibuya.exact("いす（ソファーを除く）")),
    shibuya.listed("table-s", "table", "Table / low table", shibuya.starting("テーブル・座卓（最大辺が100cm未満"),
      band("table-s", "longest side under 100 cm", "longestSide", 0, UNDER(100))),
    shibuya.listed("table-m", "table", "Table / low table", shibuya.starting("テーブル・座卓（最大辺が100cm以上150cm未満"),
      band("table-m", "longest side 100–150 cm", "longestSide", UNDER(100), UNDER(150))),
    shibuya.listed("table-l", "table", "Table / low table", shibuya.starting("テーブル・座卓（最大辺が150cm以上"),
      band("table-l", "longest side 150 cm or more", "longestSide", UNDER(150), OPEN)),
    shibuya.listed("desk", "desk", "Desk", shibuya.exact("机")),
    shibuya.listed("bed-single", "bed", "Single bed frame (mattress separate)", shibuya.exact("シングルベッド（ベッドマットを除く）"),
      band("bed-single", "width ≤ 120 cm treated as single (assumption)", "width", 0, 120)),
    shibuya.listed("bed-semi-double", "bed", "Semi-double bed frame (mattress separate)", shibuya.exact("セミダブルベッド（ベッドマットを除く）"),
      band("bed-semi-double", "width 120–140 cm treated as semi-double (assumption)", "width", 120, 140)),
    shibuya.listed("bed-double", "bed", "Double or larger bed frame (mattress separate)", shibuya.exact("ダブルベッド（ベッドマットを除く）"),
      band("bed-double", "width over 140 cm (double or larger)", "width", 140, OPEN)),
    shibuya.listed("mattress-thin", "mattress", "Thin, foldable mattress", shibuya.starting("マットレス(軽量"),
      band("mattress-thin", "thickness under 10 cm (assumption for 'thin')", "height", 0, UNDER(10))),
    shibuya.listed("mattress-thick", "mattress", "Bed mattress", shibuya.exact("ベッドマット"),
      band("mattress-thick", "thickness 10 cm or more", "height", UNDER(10), OPEN)),
    shibuya.listed("futon", "futon", "Futon", shibuya.exact("布団")),
    shibuya.listed("clothes-rack-low", "clothes-rack", "Clothes rack", shibuya.starting("アルミパイプ洋服かけ・ハンガーラック（高さ1m未満"),
      band("clothes-rack-low", "height under 1 m", "height", 0, UNDER(100))),
    shibuya.listed("clothes-rack-tall", "clothes-rack", "Clothes rack", shibuya.starting("アルミパイプ洋服かけ・ハンガーラック（回転式または高さ1m以上"),
      band("clothes-rack-tall", "height 1 m or more", "height", UNDER(100), OPEN)),
    ...shibuyaFamily("storage", "Shelf / cupboard", "棚 サイズ"),
    ...shibuyaFamily("bookshelf", "Bookshelf", "本棚 サイズ"),
    ...shibuyaFamily("chest", "Chest of drawers", "整理ダンス サイズ"),
    shibuya.listed("tv-stand-narrow", "tv-stand", "TV stand", shibuya.exact("テレビ台（幅1m未満）"),
      band("tv-stand-narrow", "width under 1 m", "width", 0, UNDER(100))),
    shibuya.listed("tv-stand-wide", "tv-stand", "TV stand (non-glass top)", shibuya.exact("テレビ台（幅1m以上で天板がガラス製以外のもの）"),
      band("tv-stand-wide", "width 1 m or more", "width", UNDER(100), OPEN)),
    shibuya.listed("rack", "rack", "Rack", shibuya.exact("ラック")),
    shibuya.listed("fan-heater", "heater", "Fan heater", shibuya.exact("ファンヒーター・温風ヒーター"), ANY, KEROSENE),
    shibuya.listed("stove", "stove", "Stove (not fan heater)", shibuya.exact("ストーブ（ファンヒーターを除く）"), ANY, KEROSENE),
    shibuya.listed("microwave", "microwave", "Microwave", shibuya.exact("電子レンジ")),
    shibuya.listed("kotatsu-s", "kotatsu", "Kotatsu", shibuya.starting("こたつ・家具調こたつ（天板は含まず。最大辺100cm未満"),
      band("kotatsu-s", "longest side under 100 cm", "longestSide", 0, UNDER(100))),
    shibuya.listed("kotatsu-l", "kotatsu", "Kotatsu", shibuya.starting("こたつ・家具調こたつ（天板は含まず。最大辺100cm以上"),
      band("kotatsu-l", "longest side 100 cm or more", "longestSide", UNDER(100), OPEN)),
    shibuya.listed("vacuum", "vacuum", "Vacuum cleaner", shibuya.exact("掃除機")),
    shibuya.listed("fan", "fan", "Electric fan", shibuya.exact("扇風機")),
    shibuya.listed("lamp", "lamp", "Lighting fixture", shibuya.starting("照明器具"), ANY, "Take out fluorescent tubes first."),
    shibuya.listed("bicycle", "bicycle", "Bicycle (16 inch or more)", shibuya.exact("自転車（16インチ以上のもの）")),
    ...notAccepted("shibuya", "shibuya-items-not-accepted", "kaden23-recycling-center", "shibuya-pc-recycling", RECYCLING_STEPS),
  ],
};

function notLoaded(slug: WardSlug, name: string, nameJa: string): WardPackage {
  return {
    ward: { slug, name, nameJa },
    version: "0",
    status: "not_loaded",
    collectionLeadDays: 14,
    leadDaysStated: false,
    reception: { label: `${name} bulky-waste reception`, phone: "", hours: "", url: "" },
    documents: [],
    bookingChannels: [],
    rules: [],
  };
}

/** Minato shares the schema but is not populated yet. */
export const WARD_PACKAGES: Record<WardSlug, WardPackage> = {
  meguro: MEGURO,
  shibuya: SHIBUYA,
  minato: notLoaded("minato", "Minato", "港区"),
};

/** Rows whose own numbers don't add up, so they are never used for a rule. */
export function itemListAnomalies(list: ItemListSnapshot): string[] {
  const problems: string[] = [];
  for (const r of list.items) {
    if (r.ticketA * 200 + r.ticketB * 300 !== r.feeJpy) {
      problems.push(`「${r.item}」: ¥${r.feeJpy} but tickets A×${r.ticketA} + B×${r.ticketB} = ¥${r.ticketA * 200 + r.ticketB * 300}`);
    }
  }
  // Size families must not get cheaper as they get bigger.
  const ORDERS = [
    ["小", "中", "大", "特大", "極大"],
    ["サイズA", "サイズB", "サイズC", "サイズD", "サイズE"],
  ];
  for (const order of ORDERS) {
    const families = new Map<string, { rank: number; row: ItemListRow }[]>();
    for (const r of list.items) {
      const rank = order.findIndex((m) => r.item.includes(order === ORDERS[0] ? `【${m}】` : m));
      if (rank < 0) continue;
      const key = r.item.slice(0, r.item.indexOf(order === ORDERS[0] ? `【${order[rank]}】` : order[rank])).trim();
      families.set(key, [...(families.get(key) ?? []), { rank, row: r }]);
    }
    for (const [key, rows] of families) {
      rows.sort((a, b) => a.rank - b.rank);
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].row.feeJpy < rows[i - 1].row.feeJpy) {
          problems.push(
            `「${key}」: ${order[rows[i].rank]} ¥${rows[i].row.feeJpy} is cheaper than ${order[rows[i - 1].rank]} ¥${rows[i - 1].row.feeJpy}`,
          );
        }
      }
    }
  }
  return problems;
}
