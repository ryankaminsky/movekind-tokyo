import { beforeAll, describe, expect, it } from "vitest";

import { recommendationResultSchema, type DecisionRequest } from "@/lib/contracts";
import { demoDecisionRequest } from "@/fixtures/demo";
import { loadDocuments } from "@/server/graph/documents";
import { packageEvidenceProvider } from "@/server/graph/evidence";
import type { EvidenceProvider } from "@/server/graph/types";
import { MEGURO, WARD_PACKAGES } from "@/server/graph/wards";

import { estimateResale, marketplaceSearchUrls } from "./heuristics";
import { estimateMove } from "./moving";
import { recommend } from "./recommend";

const today = new Date(2026, 11, 12);
let provider: EvidenceProvider;

beforeAll(async () => {
  provider = packageEvidenceProvider(WARD_PACKAGES, { meguro: await loadDocuments(MEGURO) });
});

type Item = DecisionRequest["inventory"]["items"][number];
function item(id: string, name: string, category: string, w: number, d: number, h: number, condition: Item["condition"] = "good"): Item {
  return { id, name, category, confidence: 0.9, condition, dimensions: { widthCm: w, depthCm: d, heightCm: h, assumed: true } };
}

/** The living-room photo, roughly as Nebius returned it. */
const livingRoom: Item[] = [
  item("item-1", "Two-seat brown fabric sofa", "sofa", 160, 85, 80),
  item("item-2", "Low wooden coffee table", "table", 100, 50, 40),
  item("item-3", "TV stand with low shelf", "tv stand", 120, 40, 45),
  item("item-4", "Flat-screen television", "tv", 110, 10, 65),
  item("item-5", "White kerosene fan heater", "heater", 45, 30, 60),
  item("item-6", "Single bed with blue duvet", "bed", 100, 200, 45),
  item("item-7", "Upright piano", "piano", 150, 60, 120),
];

function request(overrides: Partial<DecisionRequest> = {}, items: Item[] = livingRoom): DecisionRequest {
  return {
    ...demoDecisionRequest,
    inventory: { ...demoDecisionRequest.inventory, items },
    moveOutDeadline: "2026-12-30",
    moveDate: "2026-12-28",
    ...overrides,
  };
}

describe("heuristics", () => {
  it("prices resale from category, condition and size, and explains it", () => {
    const sofa = estimateResale(livingRoom[0], "sofa", 18);
    expect(sofa.expected).toBe(9800); // 60,000 × 25% × 0.65 (bulky)
    expect(sofa.low).toBeLessThan(sofa.expected);
    expect(sofa.high).toBeGreaterThan(sofa.expected);
    expect(sofa.factors.join(" ")).toMatch(/bulky/);
  });

  it("treats bedding as unsellable and lowers chances when time is short", () => {
    const mattress = estimateResale(item("m", "Mattress", "mattress", 97, 195, 20), "mattress", 20);
    expect(mattress).toMatchObject({ expected: 0, sellLikelihood: "low", giveawayLikelihood: "low" });
    expect(estimateResale(livingRoom[0], "sofa", 4).sellLikelihood).toBe("medium");
  });

  it("builds Japanese marketplace searches", () => {
    const [mercari, jimoty] = marketplaceSearchUrls(livingRoom[0], "sofa");
    expect(mercari).toContain(encodeURIComponent("ソファ"));
    expect(jimoty).toContain("jmty.jp");
  });
});

describe("moving estimate", () => {
  it("shows assumptions and scales with stairs and season", () => {
    const base = estimateMove(request());
    expect(base.low).toBeLessThan(base.expected);
    expect(base.high).toBeGreaterThan(base.expected);
    expect(base.assumptions.join("\n")).toMatch(/Meguro → Setagaya/);
    const noElevator = estimateMove(
      request({ originAccess: { floor: 5, hasElevator: false, carryDistanceMeters: 10 } }),
    );
    expect(noElevator.expected).toBeGreaterThan(base.expected);
    const march = estimateMove(request({ moveOutDeadline: "2027-03-31", moveDate: "2027-03-28" }));
    expect(march.expected).toBeGreaterThan(base.expected);
  });
});

describe("recommend", () => {
  it("returns a contract-valid result with graph evidence for listed items", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    expect(recommendationResultSchema.safeParse(result).success).toBe(true);
    expect(meta.evidenceSource).toBe("local-package");

    const sofa = result.itemRecommendations.find((r) => r.itemId === "item-1")!;
    expect(sofa.disposalCostJpy).toBe(2100);
    expect(sofa.evidence[0]).toMatchObject({ documentId: "meguro-online-item-list", verifiedAt: "2026-12-12" });

    const tvStand = meta.items.find((i) => i.itemId === "item-3")!;
    expect(tvStand.disposal).toMatchObject({ measuredCm: 165, measureLabel: "sum of the two longest sides" });
  });

  it("routes the TV to appliance recycling or another non-pickup action", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    const tv = result.itemRecommendations.find((r) => r.itemId === "item-4")!;
    expect(tv.disposalCostJpy).toBeNull();
    expect(meta.items.find((i) => i.itemId === "item-4")!.disposal.kind).toBe("not_accepted");
    expect(tv.recommendedAction).not.toBe("dispose");
  });

  it("never invents a fee for items with no rule", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    const piano = result.itemRecommendations.find((r) => r.itemId === "item-7")!;
    expect(piano.disposalCostJpy).toBeNull();
    expect(piano.evidence).toEqual([]);
    expect(meta.items.find((i) => i.itemId === "item-7")!.disposal.kind).toBe("no_rule");
  });

  it("rules out ward pickup when the deadline is too close", async () => {
    const { result, meta } = await recommend(request({ moveOutDeadline: "2026-12-16", moveDate: "2026-12-15" }), provider, today);
    expect(result.itemRecommendations.every((r) => r.recommendedAction !== "dispose")).toBe(true);
    expect(meta.warnings.join(" ")).toMatch(/two weeks/);
  });

  it("lets the priority change the choice", async () => {
    const cheap = await recommend(request({ priority: "save_money" }), provider, today);
    const easy = await recommend(request({ priority: "minimize_effort" }), provider, today);
    const actions = (r: typeof cheap) => r.result.itemRecommendations.map((i) => i.recommendedAction);
    expect(actions(easy).filter((a) => a === "move").length).toBeGreaterThan(actions(cheap).filter((a) => a === "move").length);
  });

  it("reproduces the fixture's sell-the-sofa, dispose-the-table outcome", async () => {
    const { result } = await recommend(demoDecisionRequest, provider, today);
    const action = (id: string) => result.itemRecommendations.find((r) => r.itemId === id)?.recommendedAction;
    expect(action("item-sofa")).toBe("sell");
    expect(action("item-table")).toBe("dispose");
  });
});

describe("plans", () => {
  it("offers complete and hybrid plans and recommends a valid one", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    const ids = result.plans.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["move-everything", "ward-route", "resell-first"]));
    const recommended = result.plans.find((p) => p.id === result.recommendedPlanId)!;
    expect(recommended.validBeforeDeadline).toBe(true);
    expect(meta.plans.filter((p) => p.recommended)).toHaveLength(1);
    // Item actions follow the recommended plan.
    const actions = meta.plans.find((p) => p.recommended)!.actions;
    for (const r of result.itemRecommendations) expect(r.recommendedAction).toBe(actions[r.itemId]);
  });

  it("excludes plans that miss the deadline, with the reason", async () => {
    const { result, meta } = await recommend(request({ moveOutDeadline: "2026-12-16", moveDate: "2026-12-15" }), provider, today);
    const ward = result.plans.find((p) => p.id === "ward-route")!;
    expect(ward.validBeforeDeadline).toBe(false);
    expect(meta.plans.find((p) => p.id === "ward-route")!.excludedReason).toMatch(/only 4 left/);
    expect(result.recommendedPlanId).not.toBe("ward-route");
  });

  it("doesn't send a truck for a handful of small items", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    const mix = meta.plans.find((p) => p.id === "best-mix");
    if (mix) expect(mix.itemsMoved === 0 || mix.itemsMoved >= 3).toBe(true);
    const moved = result.itemRecommendations.filter((r) => r.recommendedAction === "move");
    if (result.recommendedPlanId !== "move-everything") expect(moved.length).toBe(0);
  });

  it("ranks by priority: effort-minded users move everything, money-minded users don't", async () => {
    const easy = await recommend(request({ priority: "minimize_effort" }), provider, today);
    expect(easy.result.recommendedPlanId).toBe("move-everything");
    const cheap = await recommend(request({ priority: "save_money" }), provider, today);
    expect(cheap.result.recommendedPlanId).not.toBe("move-everything");
    const scores = cheap.meta.plans.filter((p) => !p.excludedReason).map((p) => p.score);
    expect(cheap.meta.plans.find((p) => p.recommended)!.score).toBe(Math.min(...scores));
  });
});

describe("per-plan item reasons", () => {
  it("explains every item for every plan, matching that plan's action", async () => {
    const { result, meta } = await recommend(request(), provider, today);
    for (const plan of meta.plans) {
      expect(Object.keys(plan.itemReasons).sort()).toEqual(livingRoom.map((i) => i.id).sort());
      const moveAll = meta.plans.find((p) => p.id === "move-everything")!;
      expect(moveAll.itemReasons["item-1"][0]).toMatch(/moving cost/);
    }
    const recommended = meta.plans.find((p) => p.recommended)!;
    for (const r of result.itemRecommendations) expect(recommended.itemReasons[r.itemId]).toEqual(r.reasons);
  });
});

describe("graph trace", () => {
  it("records one timed lookup per item, labelled with the evidence source", async () => {
    const { meta } = await recommend(request(), provider, today);
    expect(meta.trace.source).toBe("local-package");
    expect(meta.trace.lookups.map((l) => l.itemId)).toEqual(livingRoom.map((i) => i.id));
    const piano = meta.trace.lookups.find((l) => l.itemId === "item-7")!;
    expect(piano).toMatchObject({ category: null, ruleId: null, ms: 0 });
    const sofa = meta.trace.lookups.find((l) => l.itemId === "item-1")!;
    expect(sofa.ruleId).toBe("meguro-sofa-two-plus");
    expect(meta.items.find((i) => i.itemId === "item-1")!.categoryName).toBe("Sofa");
  });
});

describe("Shibuya recommendations", () => {
  it("names the ward, its phone and its fees throughout", async () => {
    const shibuyaProvider = packageEvidenceProvider(WARD_PACKAGES, {
      meguro: await loadDocuments(MEGURO),
      shibuya: await loadDocuments(WARD_PACKAGES.shibuya),
    });
    const { result, meta } = await recommend(request({ originWard: "shibuya" }), shibuyaProvider, today);
    expect(meta.ward).toMatchObject({ name: "Shibuya", phone: "03-6834-4777", leadDaysStated: false });
    expect(result.plans.find((p) => p.id === "ward-route")?.title).toBe("Shibuya pickup / recycling for everything");
    expect(result.itemRecommendations.find((r) => r.itemId === "item-1")?.disposalCostJpy).toBe(2300);
    const text = JSON.stringify({ result, meta });
    expect(text).not.toMatch(/Meguro|5715-0053/);
  });
});
