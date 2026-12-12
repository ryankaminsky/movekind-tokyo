import {
  recommendationResultSchema,
  type DecisionRequest,
  type RecommendationResult,
} from "@/lib/contracts";
import { addDays, daysUntil, isoDate } from "@/lib/decision-request";
import type { ActionOption, DisposalInfo, ItemAction, ItemMeta, RecommendMeta } from "@/lib/recommend-response";
import { resolveCategory } from "@/server/graph/categories";
import { MEASURE_LABELS } from "@/server/graph/measures";
import type { EvidenceProvider, RuleEvidence } from "@/server/graph/types";
import { WARD_PACKAGES } from "@/server/graph/wards";

import { estimateResale, LIKELIHOOD_PROBABILITY, marketplaceSearchUrls, type ResaleEstimate } from "./heuristics";
import { estimateMove, type MoveEstimate } from "./moving";

type Item = DecisionRequest["inventory"]["items"][number];
type Priority = DecisionRequest["priority"];
type ItemRecommendation = RecommendationResult["itemRecommendations"][number];

/** How much each priority weighs cost vs effort when picking an item's action. */
export const PRIORITY_WEIGHTS: Record<Priority, { cost: number; effort: number }> = {
  save_money: { cost: 0.85, effort: 0.15 },
  balanced: { cost: 0.5, effort: 0.5 },
  minimize_effort: { cost: 0.15, effort: 0.85 },
};
/** ¥10,000 of cost counts the same as one full point of effort (on a 0–1 scale). */
const COST_SCALE_JPY = 10_000;
/** Allowance when the ward list has no fee for the item (labelled as an assumption). */
export const UNLISTED_FEE_ALLOWANCE_JPY = 2_000;
/** Allowance for Home Appliance Recycling Law fees + collection, which vary by manufacturer. */
export const RECYCLING_ALLOWANCE_JPY = 4_000;
/** Minimum days before the deadline for each route to be realistic. */
export const MIN_DAYS: Record<ItemAction, number> = { dispose: 7, sell: 3, give_away: 2, recycle: 3, move: 0 };
/** Effort on a 1–5 scale (movers carry everything = 1; listing, messaging and handing over = 4). */
const EFFORT: Record<ItemAction, number> = { move: 1, dispose: 2, give_away: 3, recycle: 3, sell: 4 };

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;

export type ItemAnalysis = {
  item: Item;
  category: string | null;
  rule: RuleEvidence | null;
  resale: ResaleEstimate;
  options: ActionOption[];
  chosen: ActionOption;
  runnerUp: ActionOption | null;
};

function disposalInfo(rule: RuleEvidence | null): DisposalInfo {
  if (!rule) {
    return {
      kind: "no_rule",
      feeLabel: "Not on the ward's online item list",
      sizeBandLabel: "",
      measuredCm: null,
      measureLabel: "",
      stickers: null,
      instructions: "Call the Meguro Bulky Waste Reception Center (03-5715-0053) to confirm whether and how it can be collected.",
      booking: null,
      ruleId: null,
    };
  }
  return {
    kind: rule.kind,
    feeLabel: rule.feeLabel,
    sizeBandLabel: rule.sizeBandLabel,
    measuredCm: rule.measuredCm,
    measureLabel: MEASURE_LABELS[rule.measure],
    stickers: rule.stickerCombination,
    instructions: rule.instructions,
    booking: rule.booking ? { label: rule.booking.label, url: rule.booking.url, phone: rule.booking.phone } : null,
    ruleId: rule.ruleId,
  };
}

function buildOptions(
  item: Item,
  rule: RuleEvidence | null,
  resale: ResaleEstimate,
  moveShareJpy: number,
  daysLeft: number,
): ActionOption[] {
  const feasible = (action: ItemAction) => daysLeft >= MIN_DAYS[action];

  const wardRoute: ActionOption =
    rule?.kind === "not_accepted"
      ? {
          action: "recycle",
          expectedCostJpy: RECYCLING_ALLOWANCE_JPY,
          effort: EFFORT.recycle,
          feasible: feasible("recycle"),
          note: `Not bulky waste — Home Appliance Recycling route (fee varies; ${yen(RECYCLING_ALLOWANCE_JPY)} allowed).`,
        }
      : rule?.feeJpy != null
        ? {
            action: "dispose",
            expectedCostJpy: rule.feeJpy,
            effort: EFFORT.dispose,
            feasible: feasible("dispose"),
            note: `Meguro bulky-waste pickup ${yen(rule.feeJpy)}${rule.stickerCombination ? ` (${rule.stickerCombination})` : ""}${
              daysLeft < 14 && feasible("dispose") ? " — book today, collection can take ~2 weeks" : ""
            }.`,
          }
        : {
            action: "dispose",
            expectedCostJpy: UNLISTED_FEE_ALLOWANCE_JPY,
            effort: EFFORT.dispose + 1,
            feasible: feasible("dispose"),
            note: `Not on the online list — phone booking, fee unknown (${yen(UNLISTED_FEE_ALLOWANCE_JPY)} allowed).`,
          };
  if (!wardRoute.feasible) wardRoute.note += ` Needs at least ${MIN_DAYS[wardRoute.action]} days; only ${daysLeft} left.`;
  const fallbackCost = wardRoute.expectedCostJpy;

  const pSell = LIKELIHOOD_PROBABILITY[resale.sellLikelihood];
  const pGive = LIKELIHOOD_PROBABILITY[resale.giveawayLikelihood];
  const options: ActionOption[] = [
    wardRoute,
    {
      action: "sell",
      expectedCostJpy: Math.round(-resale.expected * pSell + (1 - pSell) * fallbackCost),
      effort: EFFORT.sell,
      feasible: feasible("sell") && resale.expected > 0,
      note:
        resale.expected > 0
          ? `Resale ≈ ${yen(resale.low)}–${yen(resale.high)}, ${resale.sellLikelihood} chance of selling in time.`
          : "Little or no resale value.",
    },
    {
      action: "give_away",
      expectedCostJpy: Math.round((1 - pGive) * fallbackCost),
      effort: EFFORT.give_away,
      feasible: feasible("give_away"),
      note: `${resale.giveawayLikelihood[0].toUpperCase()}${resale.giveawayLikelihood.slice(1)} chance someone collects it for free.`,
    },
    {
      action: "move",
      expectedCostJpy: moveShareJpy,
      effort: EFFORT.move,
      feasible: true,
      note: `Adds about ${yen(moveShareJpy)} to the moving cost (its share of truck space and carrying).`,
    },
  ];
  return options;
}

export function score(option: ActionOption, priority: Priority): number {
  const w = PRIORITY_WEIGHTS[priority];
  return w.cost * (option.expectedCostJpy / COST_SCALE_JPY) + w.effort * (option.effort / 5);
}

function rank(options: ActionOption[], priority: Priority): ActionOption[] {
  return options.filter((o) => o.feasible).sort((a, b) => score(a, priority) - score(b, priority));
}

const ACTION_LABEL: Record<ItemAction, string> = {
  move: "move it",
  dispose: "use Meguro bulky-waste pickup",
  sell: "sell it",
  give_away: "give it away",
  recycle: "use the appliance recycling route",
};

function itemReasons(a: ItemAnalysis, priority: Priority): string[] {
  const reasons = [
    `${a.chosen.note}`,
    a.runnerUp
      ? `With a ${priority.replace("_", " ")} priority this beats the next option (${ACTION_LABEL[a.runnerUp.action]}).`
      : `This is the only option that works before the deadline.`,
  ];
  if (a.rule?.kind === "bulky_fee" && a.chosen.action !== "dispose" && a.rule.feeJpy != null) {
    reasons.push(`Fallback: Meguro bulky-waste pickup costs ${yen(a.rule.feeJpy)} (${a.rule.feeLabel}).`);
  }
  if (a.rule?.sizeBandLabel && a.rule.measuredCm != null) {
    reasons.push(`Size band: ${a.rule.sizeBandLabel} (${MEASURE_LABELS[a.rule.measure]} = ${a.rule.measuredCm} cm).`);
  }
  for (const o of a.options) if (!o.feasible && o.action !== "sell") reasons.push(`Ruled out: ${ACTION_LABEL[o.action]} — ${o.note}`);
  return reasons;
}

function toItemRecommendation(a: ItemAnalysis, priority: Priority): ItemRecommendation {
  return {
    itemId: a.item.id,
    disposalCostJpy: a.rule?.feeJpy ?? null,
    resaleValue: { currency: "JPY", low: a.resale.low, expected: a.resale.expected, high: a.resale.high },
    sellLikelihood: a.resale.sellLikelihood,
    giveawayLikelihood: a.resale.giveawayLikelihood,
    marketplaceSearchUrls: marketplaceSearchUrls(a.item, a.category),
    recommendedAction: a.chosen.action,
    reasons: itemReasons(a, priority),
    evidence: a.rule
      ? [
          {
            documentId: a.rule.evidence.documentId,
            documentTitle: a.rule.evidence.documentTitle,
            chunkId: a.rule.evidence.chunkId,
            excerpt: a.rule.evidence.excerpt,
            sourceUrl: a.rule.evidence.sourceUrl,
            verifiedAt: a.rule.evidence.verifiedAt,
          },
        ]
      : [],
  };
}

function fallbackRoutes(list: ItemAnalysis[]): string {
  const routes = new Set(list.map((a) => (a.options[0].action === "recycle" ? "appliance recycling" : "Meguro bulky-waste pickup")));
  return [...routes].join(" or ");
}

function names(list: ItemAnalysis[]): string {
  return list.map((a) => a.item.name).join(", ");
}

/** The per-item best choices combined into one plan (M5 adds the complete alternatives). */
function mixPlan(request: DecisionRequest, analyses: ItemAnalysis[], today: Date): RecommendationResult["plans"][number] {
  const by = (action: ItemAction) => analyses.filter((a) => a.chosen.action === action);
  const moved = by("move");
  const move: MoveEstimate = estimateMove(request, moved.map((a) => a.item));

  let low = move.low;
  let expected = move.expected;
  let high = move.high;
  let income = 0;
  for (const a of analyses) {
    const fallback = a.options[0].expectedCostJpy;
    switch (a.chosen.action) {
      case "dispose":
      case "recycle":
        low += a.chosen.action === "recycle" ? fallback / 2 : fallback;
        expected += fallback;
        high += a.chosen.action === "recycle" ? fallback * 1.5 : fallback;
        break;
      case "sell":
      case "give_away": {
        const p = LIKELIHOOD_PROBABILITY[a.chosen.action === "sell" ? a.resale.sellLikelihood : a.resale.giveawayLikelihood];
        expected += (1 - p) * fallback;
        high += fallback;
        if (a.chosen.action === "sell") income += p * a.resale.expected;
        break;
      }
    }
  }

  const fallbackDate = isoDate(addDays(new Date(`${request.moveOutDeadline}T00:00:00`), -7));
  const fallbackBy = fallbackDate >= isoDate(today) ? fallbackDate : "today";
  const steps: string[] = [];
  if (by("sell").length) {
    steps.push(`List on Mercari or Jimoty today: ${names(by("sell"))}. If unsold by ${fallbackBy}, switch to each item's disposal route (${fallbackRoutes(by("sell"))}).`);
  }
  if (by("give_away").length) {
    steps.push(`Offer for free on Jimoty: ${names(by("give_away"))}. If nobody collects by ${fallbackBy}, switch to ${fallbackRoutes(by("give_away"))}.`);
  }
  if (by("dispose").length) {
    const fees = by("dispose").reduce((s, a) => s + (a.rule?.feeJpy ?? 0), 0);
    steps.push(
      `Book Meguro bulky-waste pickup (online or 03-5715-0053) for ${names(by("dispose"))}; buy ${yen(fees)} of Meguro stickers and put items out by 8:00 on collection day.`,
    );
  }
  if (by("recycle").length) {
    steps.push(`Arrange Home Appliance Recycling through the retailer or manufacturer for ${names(by("recycle"))}.`);
  }
  if (moved.length) {
    steps.push(`Get mover quotes for ${names(moved)} (estimate ${yen(move.low)}–${yen(move.high)}).`);
  }

  const effort = analyses.reduce((s, a) => s + a.chosen.effort, 0) / Math.max(1, analyses.length);
  return {
    id: "recommended-mix",
    title: "Best option for each item",
    totalCost: {
      currency: "JPY",
      low: Math.round(low),
      expected: Math.round(Math.max(low, expected)),
      high: Math.round(Math.max(high, expected)),
    },
    effortScore: Math.min(5, Math.max(1, Math.round(effort))),
    validBeforeDeadline: analyses.every((a) => a.chosen.feasible),
    steps: steps.length ? steps : ["Nothing to do."],
    explanation: `Each item takes the option that scores best for a ${request.priority.replace("_", " ")} priority, weighing expected cost against effort. Expected resale income ≈ ${yen(income)} is not subtracted from the cost range.`,
  };
}

export type RecommendOutput = { result: RecommendationResult; meta: RecommendMeta; analyses: ItemAnalysis[] };

/** DecisionRequest → RecommendationResult, using graph evidence for every disposal fact. */
export async function recommend(
  request: DecisionRequest,
  provider: EvidenceProvider,
  now: Date = new Date(),
  notice?: string,
): Promise<RecommendOutput> {
  const daysLeft = daysUntil(request.moveOutDeadline, now);
  const fullMove = estimateMove(request);
  const warnings: string[] = [...request.inventory.warnings];
  const pkg = WARD_PACKAGES[request.originWard];
  if (pkg.status !== "loaded") {
    warnings.push(`${pkg.ward.name} disposal rules are not loaded yet, so ward pickup fees are unknown.`);
  }
  if (daysLeft < 14) {
    warnings.push(
      `Only ${daysLeft} day${daysLeft === 1 ? "" : "s"} until the deadline: Meguro says bulky-waste collection can take about two weeks after booking.`,
    );
  }

  const analyses: ItemAnalysis[] = [];
  for (const item of request.inventory.items) {
    const category = resolveCategory(item.category, item.name);
    const rule = category
      ? await provider.lookup({ ward: request.originWard, category, dimensions: item.dimensions })
      : null;
    const resale = estimateResale(item, category, daysLeft);
    const options = buildOptions(item, rule, resale, fullMove.perItemJpy[item.id] ?? 0, daysLeft);
    const ranked = rank(options, request.priority);
    const chosen = ranked[0] ?? options.find((o) => o.action === "move")!;
    analyses.push({ item, category, rule, resale, options, chosen, runnerUp: ranked[1] ?? null });
  }

  const plan = mixPlan(request, analyses, now);
  const result = recommendationResultSchema.parse({
    schemaVersion: "1.0",
    itemRecommendations: analyses.map((a) => toItemRecommendation(a, request.priority)),
    moveEstimate: { currency: "JPY", low: fullMove.low, expected: fullMove.expected, high: fullMove.high },
    plans: [plan],
    recommendedPlanId: plan.id,
    generatedAt: now.toISOString(),
  });

  const items: ItemMeta[] = analyses.map((a) => ({
    itemId: a.item.id,
    name: a.item.name,
    category: a.category,
    disposal: disposalInfo(a.rule),
    resaleFactors: a.resale.factors,
    options: a.options,
  }));

  return {
    result,
    analyses,
    meta: {
      evidenceSource: provider.source,
      ...(notice ? { notice } : {}),
      daysUntilDeadline: daysLeft,
      moveAssumptions: fullMove.assumptions,
      items,
      warnings,
    },
  };
}
