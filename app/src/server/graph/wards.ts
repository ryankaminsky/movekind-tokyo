import type { DisposalRuleDef, SizeBand, WardPackage, WardSlug } from "./types.ts";

const ANY_SIZE: SizeBand = { id: "any", label: "Any size", minWidthCm: 0, maxWidthCm: 100_000 };

const PROCEDURE = "meguro-bulky-waste-procedure";
const FEES = "meguro-bulky-waste-fees";
const NOT_ACCEPTED = "meguro-items-not-accepted";

const BULKY_STEPS =
  "Reserve with the Meguro Bulky Waste Reception Center (online or 03-5715-0053), buy Meguro bulky-waste stickers for the confirmed fee, write the collection date and your name or application number on them, and put the item out by 8:00 on collection day.";

function bulky(
  id: string,
  category: string,
  feeJpy: number,
  feeLabel: string,
  section: string,
  sizeBand: SizeBand = ANY_SIZE,
): DisposalRuleDef {
  return {
    id,
    category,
    kind: "bulky_fee",
    sizeBand,
    feeJpy,
    feeLabel,
    bookingChannelId: "meguro-sodai-reception",
    instructions: BULKY_STEPS,
    documentId: FEES,
    section,
  };
}

/**
 * Meguro data package. Fees are only those printed on the ward's official fee notice
 * (see data/neo4j/meguro-bulky-waste-fees.md); anything not listed is "confirm fee", never guessed.
 */
export const MEGURO: WardPackage = {
  ward: { slug: "meguro", name: "Meguro", nameJa: "目黒区" },
  version: "2026-12-12.1",
  status: "loaded",
  collectionLeadDays: 14,
  stickerDenominationsJpy: [300, 200],
  documents: [
    {
      id: PROCEDURE,
      file: "meguro-bulky-waste-procedure.md",
      title: "Meguro bulky-waste procedure",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tetuzuki.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: FEES,
      file: "meguro-bulky-waste-fees.md",
      title: "Meguro bulky-waste fees for common furniture",
      sourceType: "official_municipal_fee_notice",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tesuryokaitei.html",
      verifiedAt: "2026-12-12",
    },
    {
      id: NOT_ACCEPTED,
      file: "meguro-items-not-accepted.md",
      title: "Meguro items not accepted as bulky waste",
      sourceType: "official_municipal_guidance",
      url: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/konnanbutu.html",
      verifiedAt: "2026-12-12",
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
    bulky("meguro-table-400", "table", 400, "Table", "400 yen items"),
    bulky("meguro-chair-400", "chair", 400, "Chair", "400 yen items"),
    bulky("meguro-futon-400", "futon", 400, "Futon (up to two pieces)", "400 yen items"),
    bulky("meguro-clothes-rack-400", "clothes-rack", 400, "Pipe clothes hanger", "400 yen items"),
    bulky("meguro-sofa-one-800", "sofa", 800, "One-person sofa", "Sofa fees", {
      id: "sofa-one-person",
      label: "One-person (under 100 cm wide)",
      minWidthCm: 0,
      maxWidthCm: 100,
    }),
    bulky("meguro-sofa-two-plus-2100", "sofa", 2100, "Sofa for two or more people", "Sofa fees", {
      id: "sofa-two-plus",
      label: "Two or more people (100 cm wide or more)",
      minWidthCm: 100,
      maxWidthCm: 100_000,
    }),
    bulky("meguro-microwave-800", "microwave", 800, "Microwave oven", "800 yen items"),
    bulky("meguro-bed-mattress-1300", "bed", 1300, "Bed mattress (frame fee not on the list — confirm)", "1,300 yen items"),
    bulky("meguro-desk-1300", "desk", 1300, "Desk (not double-pedestal)", "1,300 yen items"),
    {
      id: "meguro-storage-confirm",
      category: "storage",
      kind: "bulky_confirm_fee",
      sizeBand: ANY_SIZE,
      feeJpy: null,
      feeLabel: "Storage furniture — fee set by the sum of the two longest sides",
      bookingChannelId: "meguro-sodai-reception",
      instructions: `The fee is confirmed at booking from the sum of the item's two longest sides. ${BULKY_STEPS}`,
      documentId: PROCEDURE,
      section: "Storage furniture sizing",
    },
    {
      id: "meguro-heater-confirm",
      category: "heater",
      kind: "bulky_confirm_fee",
      sizeBand: ANY_SIZE,
      feeJpy: null,
      feeLabel: "Heater — not on the published fee list",
      bookingChannelId: "meguro-sodai-reception",
      instructions: `Empty all kerosene first — the ward does not handle petroleum products. Confirm the fee when booking. ${BULKY_STEPS}`,
      documentId: NOT_ACCEPTED,
      section: "Hazardous and difficult items",
    },
    ...(["tv", "refrigerator", "washing-machine", "air-conditioner"] as const).map(
      (category): DisposalRuleDef => ({
        id: `meguro-${category}-recycling-law`,
        category,
        kind: "not_accepted",
        sizeBand: ANY_SIZE,
        feeJpy: null,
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
      sizeBand: ANY_SIZE,
      feeJpy: null,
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
    stickerDenominationsJpy: [],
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
