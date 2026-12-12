import { beforeAll, describe, expect, it } from "vitest";

import { resolveCategory } from "./categories.ts";
import { loadDocuments, splitMarkdown, validatePackage } from "./documents.ts";
import { neo4jEvidenceProvider, packageEvidenceProvider, RULE_LOOKUP_QUERY } from "./evidence.ts";
import { measurements } from "./measures.ts";
import { formatSummary, seedWard } from "./seed.ts";
import type { CypherRunner, Dimensions, LoadedDocument } from "./types.ts";
import { itemListAnomalies, MEGURO, MEGURO_ITEM_LIST, SHIBUYA, SHIBUYA_ITEM_LIST, WARD_PACKAGES } from "./wards.ts";

let docs: LoadedDocument[];
beforeAll(async () => {
  docs = await loadDocuments(MEGURO);
});

const dims = (widthCm: number, depthCm: number, heightCm: number): Dimensions => ({ widthCm, depthCm, heightCm });

describe("ward package", () => {
  it("keeps the full official item list (368 items in 5 categories)", () => {
    expect(MEGURO_ITEM_LIST.items).toHaveLength(368);
    expect(MEGURO_ITEM_LIST.counts.total).toBe(368);
    const list = docs.find((d) => d.id === "meguro-online-item-list");
    expect(list?.chunks).toHaveLength(368);
    expect(list?.chunks[0].text).toMatch(/¥[\d,]+ per item/);
  });

  it("splits markdown documents into stable section chunks", () => {
    const chunks = splitMarkdown("doc", "# T\n\nintro\n\n## A\none\n\n## B\ntwo");
    expect(chunks.map((c) => [c.id, c.section, c.text])).toEqual([
      ["doc:1", "A", "one"],
      ["doc:2", "B", "two"],
    ]);
  });

  it("every Meguro rule cites a real chunk and booking channel", () => {
    expect(validatePackage(MEGURO, docs)).toEqual([]);
  });

  it("derives measurements the way the ward words its bands", () => {
    expect(measurements(dims(120, 40, 45))).toMatchObject({ longestSide: 120, twoLongestSum: 165, width: 120 });
  });

  it("maps free-text categories onto graph categories", () => {
    expect(resolveCategory("tv stand")).toBe("tv-stand");
    expect(resolveCategory("tv")).toBe("tv");
    expect(resolveCategory("table", "Low wooden coffee table")).toBe("table");
    expect(resolveCategory("other", "White folding chair")).toBe("chair");
    expect(resolveCategory("cabinet", "Bedside low cabinet")).toBe("storage");
    expect(resolveCategory("heater", "White kerosene fan heater")).toBe("heater");
    expect(resolveCategory("shelf", "Low open bookshelf under window")).toBe("storage");
    expect(resolveCategory("other", "Low open bookshelf under window")).toBe("bookshelf");
    expect(resolveCategory("plant")).toBeNull();
  });
});

describe("local-package evidence (labelled fallback)", () => {
  const provider = () => packageEvidenceProvider(WARD_PACKAGES, { meguro: docs });
  const look = (category: string, d: Dimensions) => provider().lookup({ ward: "meguro", category, dimensions: d });

  it("returns the listed fee, official sticker split, instructions and the exact source row", async () => {
    const sofa = await look("sofa", dims(160, 85, 80));
    expect(provider().source).toBe("local-package");
    expect(sofa).toMatchObject({
      feeJpy: 2100,
      stickerCombination: "7 × B (¥300)",
      booking: { phone: "03-5715-0053" },
      evidence: {
        documentId: "meguro-online-item-list",
        section: "椅子 （ソファー。応接用二人以上掛け ２００ｃｍ以下）",
        sourceUrl: "https://www2.sodai-web.jp/sodai/itemSelect.na?id=10&ptype=4",
        verifiedAt: "2026-12-12",
      },
    });
    expect(sofa?.evidence.excerpt).toContain("¥2,100");
    expect(sofa?.instructions).toContain("8:00");
  });

  it("bands tables by longest side", async () => {
    expect((await look("table", dims(90, 50, 40)))?.feeJpy).toBe(400);
    expect((await look("table", dims(120, 75, 72)))?.feeJpy).toBe(800);
    expect((await look("table", dims(180, 90, 72)))?.feeJpy).toBe(1300);
  });

  it("bands storage furniture by the sum of the two longest sides", async () => {
    const tvStand = await look("tv-stand", dims(120, 40, 45));
    expect(tvStand).toMatchObject({ feeJpy: 800, measure: "twoLongestSum", measuredCm: 165 });
    expect((await look("bookshelf", dims(80, 30, 180)))?.feeJpy).toBe(1300);
    expect((await look("storage", dims(40, 30, 50)))?.feeJpy).toBe(400);
  });

  it("bands beds by width and mattresses by thickness", async () => {
    expect((await look("bed", dims(100, 200, 45)))?.feeJpy).toBe(1300);
    expect((await look("bed", dims(140, 200, 45)))?.feeJpy).toBe(2100);
    expect((await look("mattress", dims(97, 195, 20)))?.feeJpy).toBe(1300);
    expect((await look("mattress", dims(97, 195, 8)))?.feeJpy).toBe(400);
  });

  it("uses the width band for one-seat vs two-plus sofas", async () => {
    expect((await look("sofa", dims(85, 80, 80)))?.feeJpy).toBe(800);
  });

  it("routes TVs to home appliance recycling, not bulky waste", async () => {
    const tv = await look("tv", dims(110, 10, 65));
    expect(tv).toMatchObject({ kind: "not_accepted", feeJpy: null });
    expect(tv?.booking?.url).toContain("kaden4");
  });

  it("returns nothing for wards that are not loaded, unknown categories or off-list sizes", async () => {
    expect(await provider().lookup({ ward: "minato", category: "sofa", dimensions: dims(160, 80, 80) })).toBeNull();
    expect(await look("piano", dims(150, 60, 120))).toBeNull();
    expect(await look("sofa", dims(240, 90, 80))).toBeNull();
  });
});

describe("neo4j evidence provider (mocked driver boundary)", () => {
  it("runs the traversal query with every measurement and maps the row", async () => {
    const calls: Array<[string, Record<string, unknown> | undefined]> = [];
    const run: CypherRunner = async (query, params) => {
      calls.push([query, params]);
      return [
        {
          ruleId: "meguro-table-m",
          kind: "bulky_fee",
          instructions: "Reserve…",
          feeLabel: "Table",
          sizeBandLabel: "longest side 100–150 cm",
          measure: "longestSide",
          measured: 120,
          feeJpy: 800,
          stickers: "1 × A (¥200) + 2 × B (¥300)",
          bookingId: "meguro-sodai-reception",
          bookingLabel: "Reception",
          bookingUrl: "https://example.com",
          bookingPhone: "03-5715-0053",
          documentId: "meguro-online-item-list",
          documentTitle: "Item list",
          sourceUrl: "https://www2.sodai-web.jp/x",
          verifiedAt: "2026-12-12",
          chunkId: "meguro-online-item-list:300",
          section: "テーブル …",
          excerpt: "… ¥800 per item",
        },
      ];
    };
    const provider = neo4jEvidenceProvider(run);
    const result = await provider.lookup({ ward: "meguro", category: "table", dimensions: dims(120, 75, 72) });
    expect(provider.source).toBe("neo4j");
    expect(calls[0][0]).toBe(RULE_LOOKUP_QUERY);
    expect(calls[0][1]).toMatchObject({ ward: "meguro", category: "table", m: { longestSide: 120, twoLongestSum: 195 } });
    expect(result).toMatchObject({ feeJpy: 800, measuredCm: 120, evidence: { chunkId: "meguro-online-item-list:300" } });
  });

  it("returns null when the graph has no matching rule", async () => {
    const provider = neo4jEvidenceProvider(async () => []);
    expect(await provider.lookup({ ward: "meguro", category: "x", dimensions: dims(1, 1, 1) })).toBeNull();
  });
});

describe("seedWard (mocked driver boundary)", () => {
  function recorder(existingHashes: Record<string, string> = {}) {
    const queries: string[] = [];
    const run: CypherRunner = async (query, params) => {
      queries.push(query);
      if (query.includes("RETURN d.contentHash")) return [{ hash: existingHashes[String(params?.id)] ?? null }];
      if (query.includes("supportLinks")) return [{ chunks: 381, rules: 50, supportLinks: 50 }];
      return [];
    };
    return { run, queries };
  }

  it("reports compact counts and only MERGEs data (idempotent)", async () => {
    const { run, queries } = recorder();
    const summary = await seedWard(run, MEGURO, docs);
    expect(summary.documents).toEqual({ added: 4, updated: 0, unchanged: 0 });
    expect(formatSummary(summary)).toContain("4 added");
    const dataWrites = queries.filter((q) => !q.startsWith("CREATE CONSTRAINT"));
    expect(dataWrites.some((q) => /\bCREATE\s*\(/.test(q))).toBe(false);
    expect(queries.some((q) => q.includes("SUPPORTS"))).toBe(true);
    expect(queries.some((q) => q.includes("NEXT_CHUNK"))).toBe(true);
  });

  it("detects unchanged and updated documents on re-run", async () => {
    const hashes = Object.fromEntries(docs.map((d) => [d.id, d.contentHash]));
    hashes["meguro-online-item-list"] = "old";
    const summary = await seedWard(recorder(hashes).run, MEGURO, docs);
    expect(summary.documents).toEqual({ added: 0, updated: 1, unchanged: 3 });
  });
});

describe("Shibuya package", () => {
  let shibuyaDocs: LoadedDocument[];
  beforeAll(async () => {
    shibuyaDocs = await loadDocuments(SHIBUYA);
  });
  const look = (ward: "meguro" | "shibuya", category: string, d: Dimensions) =>
    packageEvidenceProvider(WARD_PACKAGES, { meguro: docs, shibuya: shibuyaDocs }).lookup({ ward, category, dimensions: d });

  it("keeps all 433 official rows and every rule cites a real chunk", () => {
    expect(SHIBUYA_ITEM_LIST.items).toHaveLength(433);
    expect(validatePackage(SHIBUYA, shibuyaDocs)).toEqual([]);
  });

  it("flags rows whose own numbers don't add up, and never uses them", () => {
    const flagged = itemListAnomalies(SHIBUYA_ITEM_LIST);
    expect(flagged).toHaveLength(2);
    expect(flagged.join("\n")).toMatch(/鏡台/);
    expect(flagged.join("\n")).toMatch(/タンス」: サイズE ¥400/);
    expect(SHIBUYA.rules.some((r) => r.section.startsWith("鏡台") || r.section.startsWith("タンス "))).toBe(false);
    expect(itemListAnomalies(MEGURO_ITEM_LIST)).toEqual([]);
  });

  it("uses Shibuya's own fees and bands for the same furniture", async () => {
    expect((await look("shibuya", "sofa", dims(160, 85, 80)))?.feeJpy).toBe(2300);
    expect((await look("meguro", "sofa", dims(160, 85, 80)))?.feeJpy).toBe(2100);
    // Storage: Meguro measures the two longest sides, Shibuya width + height.
    const shelf = dims(60, 30, 90);
    expect(await look("meguro", "storage", shelf)).toMatchObject({ feeJpy: 800, measure: "twoLongestSum", measuredCm: 150 });
    expect(await look("shibuya", "storage", shelf)).toMatchObject({ feeJpy: 900, measure: "widthPlusHeight", measuredCm: 150 });
    // A 100 cm table: "100 cm or less" in Meguro, "100 cm or more" band in Shibuya.
    expect((await look("meguro", "table", dims(100, 50, 40)))?.feeJpy).toBe(400);
    expect((await look("shibuya", "table", dims(100, 50, 40)))?.feeJpy).toBe(900);
    expect((await look("shibuya", "tv-stand", dims(120, 40, 45)))?.feeJpy).toBe(900);
    expect((await look("shibuya", "stove", dims(45, 45, 60)))?.feeJpy).toBe(400);
  });

  it("routes TVs to the 23-ward appliance recycling center", async () => {
    const tv = await look("shibuya", "tv", dims(110, 10, 65));
    expect(tv).toMatchObject({ kind: "not_accepted", booking: { url: "https://kaden23rc.jp/kaden23rc/" } });
  });
});
