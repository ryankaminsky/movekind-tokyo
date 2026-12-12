import type { DetectedInventory } from "@/lib/contracts";

/**
 * Transparent resale / giveaway heuristic. These are estimates, not market data:
 * the marketplace search links let the user check live prices.
 */
type Item = DetectedInventory["items"][number];
export type Likelihood = "low" | "medium" | "high";

/** Typical new price in yen by graph category (rough Tokyo retail midpoints; an assumption, shown to users). */
export const TYPICAL_NEW_PRICE_JPY: Record<string, number> = {
  sofa: 60_000,
  chair: 8_000,
  table: 25_000,
  desk: 20_000,
  bed: 30_000,
  mattress: 25_000,
  futon: 10_000,
  "clothes-rack": 4_000,
  bookshelf: 10_000,
  "tv-stand": 15_000,
  chest: 25_000,
  rack: 6_000,
  storage: 12_000,
  heater: 12_000,
  stove: 8_000,
  microwave: 12_000,
  kotatsu: 15_000,
  vacuum: 15_000,
  fan: 5_000,
  lamp: 5_000,
  bicycle: 25_000,
  tv: 40_000,
  refrigerator: 50_000,
  "washing-machine": 50_000,
  "air-conditioner": 60_000,
  computer: 60_000,
};
const DEFAULT_NEW_PRICE = 10_000;

/** Share of the new price a used item typically fetches, by condition. */
export const CONDITION_RESALE_SHARE: Record<Item["condition"], number> = {
  excellent: 0.35,
  good: 0.25,
  fair: 0.12,
  poor: 0.03,
  unknown: 0.15,
};

/** Japanese search terms give far better marketplace results than English item names. */
const SEARCH_TERMS_JA: Record<string, string> = {
  sofa: "ソファ",
  chair: "椅子",
  table: "テーブル",
  desk: "デスク",
  bed: "ベッド フレーム",
  mattress: "マットレス",
  futon: "布団",
  "clothes-rack": "ハンガーラック",
  bookshelf: "本棚",
  "tv-stand": "テレビ台",
  chest: "チェスト",
  rack: "ラック",
  storage: "収納棚",
  heater: "ファンヒーター",
  stove: "ストーブ",
  microwave: "電子レンジ",
  kotatsu: "こたつ",
  vacuum: "掃除機",
  fan: "扇風機",
  lamp: "照明",
  bicycle: "自転車",
  tv: "テレビ",
  refrigerator: "冷蔵庫",
  "washing-machine": "洗濯機",
  "air-conditioner": "エアコン",
  computer: "パソコン",
};

/** Hygiene items rarely sell or get taken second-hand in Japan. */
const HYGIENE = new Set(["mattress", "futon"]);
/** Small, popular items that people readily pick up for free. */
const EASY_GIVEAWAY = new Set([
  "chair",
  "table",
  "desk",
  "bookshelf",
  "tv-stand",
  "rack",
  "storage",
  "clothes-rack",
  "heater",
  "stove",
  "microwave",
  "kotatsu",
  "fan",
  "lamp",
  "vacuum",
]);

export function volumeM3(item: Item): number {
  const { widthCm, depthCm, heightCm } = item.dimensions;
  return (widthCm * depthCm * heightCm) / 1_000_000;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function lower(level: Likelihood): Likelihood {
  return level === "high" ? "medium" : "low";
}

export type ResaleEstimate = {
  low: number;
  expected: number;
  high: number;
  sellLikelihood: Likelihood;
  giveawayLikelihood: Likelihood;
  factors: string[];
};

export function estimateResale(item: Item, category: string | null, daysLeft: number): ResaleEstimate {
  const newPrice = (category && TYPICAL_NEW_PRICE_JPY[category]) || DEFAULT_NEW_PRICE;
  const share = CONDITION_RESALE_SHARE[item.condition];
  const volume = volumeM3(item);
  const brandBoost = item.brand ? 1.3 : 1;
  const sizePenalty = volume > 1 ? 0.65 : volume > 0.5 ? 0.8 : 1;
  const hygiene = category !== null && HYGIENE.has(category);

  const expected = hygiene ? 0 : roundTo(newPrice * share * brandBoost * sizePenalty, 100);
  const factors = [
    `typical new price ≈ ¥${newPrice.toLocaleString("en-US")}`,
    `${item.condition} condition → ${Math.round(share * 100)}% of new`,
    ...(item.brand ? [`brand "${item.brand}" +30%`] : []),
    ...(sizePenalty < 1 ? [`bulky (${volume.toFixed(2)} m³) — buyers must collect, ${Math.round((1 - sizePenalty) * 100)}% off`] : []),
    ...(hygiene ? ["bedding rarely resells second-hand in Japan"] : []),
  ];

  let sell: Likelihood = expected >= 5_000 ? "high" : expected >= 2_000 ? "medium" : "low";
  if (item.condition === "poor" || hygiene) sell = "low";
  if (daysLeft < 7) {
    sell = lower(sell);
    factors.push(`only ${daysLeft} days to find a buyer`);
  }

  let give: Likelihood;
  if (hygiene || item.condition === "poor") give = "low";
  else if (item.condition === "fair") give = "medium";
  else give = category !== null && EASY_GIVEAWAY.has(category) ? "high" : "medium";
  if (daysLeft < 3) give = lower(give);

  return {
    low: roundTo(expected * 0.5, 100),
    expected,
    high: roundTo(expected * 1.6, 100),
    sellLikelihood: sell,
    giveawayLikelihood: give,
    factors,
  };
}

/** Item-specific searches for live validation (Mercari for selling, Jimoty for local sale/giveaway). */
export function marketplaceSearchUrls(item: Item, category: string | null): string[] {
  const keyword = (category && SEARCH_TERMS_JA[category]) || item.name;
  const q = encodeURIComponent(keyword);
  return [`https://jp.mercari.com/search?keyword=${q}&status=on_sale`, `https://jmty.jp/tokyo/sale?keyword=${q}`];
}

export const LIKELIHOOD_PROBABILITY: Record<Likelihood, number> = { high: 0.8, medium: 0.5, low: 0.2 };
