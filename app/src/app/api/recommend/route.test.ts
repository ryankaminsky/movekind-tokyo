import { describe, expect, it, vi } from "vitest";

import { demoDecisionRequest } from "@/fixtures/demo";
import { recommendationResultSchema } from "@/lib/contracts";
import type { RecommendResponse } from "@/lib/recommend-response";
import type { EvidenceProvider } from "@/server/graph/types";

const lookups: unknown[] = [];
const fakeGraph: EvidenceProvider = {
  source: "neo4j",
  async lookup(input) {
    lookups.push(input);
    if (input.category !== "table") return null;
    return {
      ruleId: "meguro-table-m",
      kind: "bulky_fee",
      category: "table",
      sizeBandLabel: "longest side 100–150 cm",
      measure: "longestSide",
      measuredCm: 120,
      feeJpy: 800,
      feeLabel: "Table",
      stickerCombination: "1 × A (¥200) + 2 × B (¥300)",
      instructions: "Reserve…",
      booking: null,
      evidence: {
        documentId: "meguro-online-item-list",
        documentTitle: "Meguro online item list",
        chunkId: "meguro-online-item-list:174",
        section: "テーブル",
        excerpt: "¥800 per item",
        sourceUrl: "https://www2.sodai-web.jp/sodai/itemSelect.na?id=10&ptype=4",
        verifiedAt: "2026-12-12",
      },
    };
  },
  close: vi.fn(async () => {}),
};

vi.mock("@/server/graph/provider", () => ({
  getEvidenceProvider: async () => ({ provider: fakeGraph }),
}));

const { POST } = await import("@/app/api/recommend/route");

function post(body: unknown) {
  return POST(new Request("http://localhost/api/recommend", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/recommend", () => {
  it("rejects requests that don't match the contract", async () => {
    const res = await post({ schemaVersion: "1.0" });
    expect(res.status).toBe(422);
  });

  it("returns a contract-valid result built from the graph provider", async () => {
    const res = await post({ ...demoDecisionRequest, moveOutDeadline: "2099-12-31", moveDate: "2099-12-30" });
    const data = (await res.json()) as RecommendResponse;
    expect(res.status).toBe(200);
    if (!data.ok) throw new Error(data.error);
    expect(recommendationResultSchema.safeParse(data.result).success).toBe(true);
    expect(data.meta.evidenceSource).toBe("neo4j");
    const table = data.result.itemRecommendations.find((r) => r.itemId === "item-table")!;
    expect(table.evidence[0].chunkId).toBe("meguro-online-item-list:174");
    expect(lookups).toContainEqual(expect.objectContaining({ ward: "meguro", category: "table" }));
    expect(fakeGraph.close).toHaveBeenCalled();
  });
});
