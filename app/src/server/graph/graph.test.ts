import { beforeAll, describe, expect, it } from "vitest";

import { resolveCategory } from "./categories.ts";
import { loadDocuments, splitMarkdown, validatePackage } from "./documents.ts";
import { neo4jEvidenceProvider, packageEvidenceProvider, RULE_LOOKUP_QUERY } from "./evidence.ts";
import { formatSummary, seedWard } from "./seed.ts";
import { stickerCombination } from "./stickers.ts";
import type { CypherRunner, LoadedDocument } from "./types.ts";
import { MEGURO, WARD_PACKAGES } from "./wards.ts";

let docs: LoadedDocument[];
beforeAll(async () => {
  docs = await loadDocuments(MEGURO);
});

describe("ward package", () => {
  it("splits documents into stable section chunks", () => {
    const chunks = splitMarkdown("doc", "# T\n\nintro\n\n## A\none\n\n## B\ntwo");
    expect(chunks.map((c) => [c.id, c.section, c.text])).toEqual([
      ["doc:1", "A", "one"],
      ["doc:2", "B", "two"],
    ]);
  });

  it("every Meguro rule points at a real document section and booking channel", () => {
    expect(validatePackage(MEGURO, docs)).toEqual([]);
  });

  it("makes sticker combinations from the ward's denominations", () => {
    expect(stickerCombination(400, [300, 200])).toBe("2 × ¥200");
    expect(stickerCombination(2100, [300, 200])).toBe("7 × ¥300");
    expect(stickerCombination(1300, [300, 200])).toBe("3 × ¥300 + 2 × ¥200");
    expect(stickerCombination(100, [300, 200])).toBeNull();
  });

  it("maps free-text categories onto graph categories", () => {
    expect(resolveCategory("tv stand")).toBe("storage");
    expect(resolveCategory("tv")).toBe("tv");
    expect(resolveCategory("table", "Low wooden coffee table")).toBe("table");
    expect(resolveCategory("other", "White folding chair")).toBe("chair");
    expect(resolveCategory("cabinet", "Bedside low cabinet")).toBe("storage");
    expect(resolveCategory("plant")).toBeNull();
  });
});

describe("local-package evidence (labelled fallback)", () => {
  const provider = () => packageEvidenceProvider(WARD_PACKAGES, { meguro: docs });

  it("returns fee, stickers, instructions and provenance for a two-seat sofa", async () => {
    const result = await provider().lookup({ ward: "meguro", category: "sofa", widthCm: 160 });
    expect(provider().source).toBe("local-package");
    expect(result).toMatchObject({
      ruleId: "meguro-sofa-two-plus-2100",
      feeJpy: 2100,
      stickerCombination: "7 × ¥300",
      booking: { phone: "03-5715-0053" },
      evidence: {
        documentId: "meguro-bulky-waste-fees",
        section: "Sofa fees",
        sourceUrl: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tesuryokaitei.html",
        verifiedAt: "2026-12-12",
      },
    });
    expect(result?.evidence.excerpt).toContain("2,100 yen");
    expect(result?.instructions).toContain("8:00");
  });

  it("uses the size band to pick the one-person sofa fee", async () => {
    expect((await provider().lookup({ ward: "meguro", category: "sofa", widthCm: 85 }))?.feeJpy).toBe(800);
  });

  it("routes TVs to home appliance recycling, not bulky waste", async () => {
    const tv = await provider().lookup({ ward: "meguro", category: "tv", widthCm: 110 });
    expect(tv).toMatchObject({ kind: "not_accepted", feeJpy: null });
    expect(tv?.booking?.url).toContain("kaden4");
  });

  it("never invents a fee for unlisted storage furniture", async () => {
    const shelf = await provider().lookup({ ward: "meguro", category: "storage", widthCm: 120 });
    expect(shelf).toMatchObject({ kind: "bulky_confirm_fee", feeJpy: null });
  });

  it("returns nothing for wards that are not loaded or unknown categories", async () => {
    expect(await provider().lookup({ ward: "shibuya", category: "sofa", widthCm: 160 })).toBeNull();
    expect(await provider().lookup({ ward: "meguro", category: "piano", widthCm: 150 })).toBeNull();
  });
});

describe("neo4j evidence provider (mocked driver boundary)", () => {
  it("runs the traversal query and maps the row", async () => {
    const calls: Array<[string, Record<string, unknown> | undefined]> = [];
    const run: CypherRunner = async (query, params) => {
      calls.push([query, params]);
      return [
        {
          ruleId: "meguro-table-400",
          kind: "bulky_fee",
          instructions: "Reserve…",
          feeLabel: "Table",
          sizeBandLabel: "Any size",
          feeJpy: 400,
          stickers: "2 × ¥200",
          bookingId: "meguro-sodai-reception",
          bookingLabel: "Reception",
          bookingUrl: "https://example.com",
          bookingPhone: "03-5715-0053",
          documentId: "meguro-bulky-waste-fees",
          documentTitle: "Fees",
          sourceUrl: "https://www.city.meguro.tokyo.jp/x",
          verifiedAt: "2026-12-12",
          chunkId: "meguro-bulky-waste-fees:2",
          section: "400 yen items",
          excerpt: "Tables … 400 yen.",
        },
      ];
    };
    const provider = neo4jEvidenceProvider(run);
    const result = await provider.lookup({ ward: "meguro", category: "table", widthCm: 120 });
    expect(provider.source).toBe("neo4j");
    expect(calls[0]).toEqual([RULE_LOOKUP_QUERY, { ward: "meguro", category: "table", widthCm: 120 }]);
    expect(result).toMatchObject({ feeJpy: 400, evidence: { chunkId: "meguro-bulky-waste-fees:2" } });
  });

  it("returns null when the graph has no matching rule", async () => {
    expect(await neo4jEvidenceProvider(async () => []).lookup({ ward: "meguro", category: "x", widthCm: 1 })).toBeNull();
  });
});

describe("seedWard (mocked driver boundary)", () => {
  function recorder(existingHashes: Record<string, string> = {}) {
    const queries: string[] = [];
    const run: CypherRunner = async (query, params) => {
      queries.push(query);
      if (query.includes("RETURN d.contentHash")) return [{ hash: existingHashes[String(params?.id)] ?? null }];
      if (query.includes("supportLinks")) return [{ chunks: 15, rules: 15, supportLinks: 15 }];
      return [];
    };
    return { run, queries };
  }

  it("reports compact counts and only MERGEs data (idempotent)", async () => {
    const { run, queries } = recorder();
    const summary = await seedWard(run, MEGURO, docs);
    expect(summary.documents).toEqual({ added: 3, updated: 0, unchanged: 0 });
    expect(formatSummary(summary)).toContain("3 added");
    const dataWrites = queries.filter((q) => !q.startsWith("CREATE CONSTRAINT"));
    expect(dataWrites.some((q) => /\bCREATE\s*\(/.test(q))).toBe(false);
    expect(queries.some((q) => q.includes("SUPPORTS"))).toBe(true);
    expect(queries.some((q) => q.includes("NEXT_CHUNK"))).toBe(true);
  });

  it("detects unchanged and updated documents on re-run", async () => {
    const hashes = Object.fromEntries(docs.map((d) => [d.id, d.contentHash]));
    hashes["meguro-bulky-waste-fees"] = "old";
    const summary = await seedWard(recorder(hashes).run, MEGURO, docs);
    expect(summary.documents).toEqual({ added: 0, updated: 1, unchanged: 2 });
  });
});
