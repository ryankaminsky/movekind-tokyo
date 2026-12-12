import {
  recommendationResultSchema,
  type DecisionRequest,
  type RecommendationResult,
} from "@/lib/contracts";
import { daysUntil } from "@/lib/decision-request";
import type { ActionOption, DisposalInfo, GraphLookup, ItemAction, ItemMeta, RecommendMeta } from "@/lib/recommend-response";
import { CATEGORIES, resolveCategory } from "@/server/graph/categories";
import { MEASURE_LABELS } from "@/server/graph/measures";
import type { EvidenceProvider, RuleEvidence } from "@/server/graph/types";
import { WARD_PACKAGES } from "@/server/graph/wards";

import { estimateResale, LIKELIHOOD_PROBABILITY, marketplaceSearchUrls, type ResaleEstimate } from "./heuristics";
import { estimateMove } from "./moving";
import { buildPlans, option, optionScore, type AnalysedItem } from "./plans";

export { PRIORITY_WEIGHTS } from "./plans";

type Item = DecisionRequest["inventory"]["items"][number];
type Priority = DecisionRequest["priority"];
type ItemRecommendation = RecommendationResult["itemRecommendations"][number];

/** Allowance when the ward list has no fee for the item (labelled as an assumption). */
export const UNLISTED_FEE_ALLOWANCE_JPY = 2_000;
/** Allowance for Home Appliance Recycling Law fees + collection, which vary by manufacturer. */
export const RECYCLING_ALLOWANCE_JPY = 4_000;
/** Minimum days before the deadline for each route to be realistic. */
export const MIN_DAYS: Record<ItemAction, number> = { dispose: 7, sell: 3, give_away: 2, recycle: 3, move: 0 };
/** Effort on a 1–5 scale (movers carry everything = 1; listing, messaging and handing over = 4). */
const EFFORT: Record<ItemAction, number> = { move: 1, dispose: 2, give_away: 3, recycle: 3, sell: 4 };

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;

export type ItemAnalysis = AnalysedItem & { category: string | null; rule: RuleEvidence | null };

type Ward = (typeof WARD_PACKAGES)[keyof typeof WARD_PACKAGES];

function disposalInfo(rule: RuleEvidence | null, ward: Ward): DisposalInfo {
  if (!rule) {
    return {
      kind: "no_rule",
      feeLabel: "Not on the ward's online item list",
      sizeBandLabel: "",
      measuredCm: null,
      measureLabel: "",
      stickers: null,
      instructions: ward.reception.phone
        ? `Call the ${ward.reception.label} (${ward.reception.phone}) to confirm whether and how it can be collected.`
        : `${ward.ward.name} disposal rules aren't loaded yet — check with the ward office.`,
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
  rule: RuleEvidence | null,
  resale: ResaleEstimate,
  moveShareJpy: number,
  daysLeft: number,
  ward: Ward,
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
            note: `${ward.ward.name} bulky-waste pickup ${yen(rule.feeJpy)}${rule.stickerCombination ? ` (${rule.stickerCombination})` : ""}${
              daysLeft < ward.collectionLeadDays && feasible("dispose")
                ? ward.leadDaysStated
                  ? " — book today, collection can take ~2 weeks"
                  : " — book today; the ward doesn't publish a waiting time"
                : ""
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
  return [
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
}

const ACTION_LABEL: Record<ItemAction, string> = {
  move: "move it",
  dispose: "ward bulky-waste pickup",
  sell: "sell it",
  give_away: "give it away",
  recycle: "appliance recycling",
};

function itemReasons(a: ItemAnalysis, action: ItemAction, priority: Priority, truckNote: string | null): string[] {
  const chosen = option(a, action);
  const alternatives = a.options
    .filter((o) => o.feasible && o.action !== action)
    .sort((x, y) => optionScore(x, priority) - optionScore(y, priority));
  const reasons = [chosen.note];
  if (alternatives[0]) {
    reasons.push(`Next best for a ${priority.replace("_", " ")} priority: ${ACTION_LABEL[alternatives[0].action]} — ${alternatives[0].note}`);
  }
  if (truckNote && a.options.find((o) => o.action === "move") && action !== "move" && truckNote.includes(a.item.name)) {
    reasons.push(truckNote);
  }
  if (a.rule?.kind === "bulky_fee" && action !== "dispose" && a.rule.feeJpy != null && alternatives[0]?.action !== "dispose") {
    reasons.push(`Fallback: ward bulky-waste pickup costs ${yen(a.rule.feeJpy)}.`);
  }
  if (a.rule?.sizeBandLabel && a.rule.measuredCm != null) {
    reasons.push(`Size band: ${a.rule.sizeBandLabel} (${MEASURE_LABELS[a.rule.measure]} = ${a.rule.measuredCm} cm).`);
  }
  for (const o of a.options) if (!o.feasible && o.action !== "sell") reasons.push(`Ruled out: ${ACTION_LABEL[o.action]} — ${o.note}`);
  return reasons;
}

function toItemRecommendation(
  a: ItemAnalysis,
  action: ItemAction,
  priority: Priority,
  truckNote: string | null,
): ItemRecommendation {
  return {
    itemId: a.item.id,
    disposalCostJpy: a.rule?.feeJpy ?? null,
    resaleValue: { currency: "JPY", low: a.resale.low, expected: a.resale.expected, high: a.resale.high },
    sellLikelihood: a.resale.sellLikelihood,
    giveawayLikelihood: a.resale.giveawayLikelihood,
    marketplaceSearchUrls: marketplaceSearchUrls(a.item, a.category),
    recommendedAction: action,
    reasons: itemReasons(a, action, priority, truckNote),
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
  if (pkg.status === "loaded" && daysLeft < pkg.collectionLeadDays) {
    warnings.push(
      pkg.leadDaysStated
        ? `Only ${daysLeft} day${daysLeft === 1 ? "" : "s"} until the deadline: ${pkg.ward.name} says bulky-waste collection can take about two weeks after booking.`
        : `Only ${daysLeft} day${daysLeft === 1 ? "" : "s"} until the deadline: ${pkg.ward.name} doesn't publish a waiting time for bulky-waste collection, so this plan assumes up to two weeks.`,
    );
  }

  const analyses: ItemAnalysis[] = [];
  const lookups: GraphLookup[] = [];
  for (const item of request.inventory.items as Item[]) {
    const category = resolveCategory(item.category, item.name);
    const started = performance.now();
    const rule = category
      ? await provider.lookup({ ward: request.originWard, category, dimensions: item.dimensions })
      : null;
    lookups.push({
      itemId: item.id,
      category,
      ruleId: rule?.ruleId ?? null,
      ms: category ? Math.round((performance.now() - started) * 10) / 10 : 0,
    });
    const resale = estimateResale(item, category, daysLeft);
    const options = buildOptions(rule, resale, fullMove.perItemJpy[item.id] ?? 0, daysLeft, pkg);
    analyses.push({ item, category, rule, resale, options, wardFeeJpy: rule?.feeJpy ?? null });
  }

  const { plans, recommendedId, truckNote } = buildPlans(request, analyses, now);
  const recommended = plans.find((p) => p.plan.id === recommendedId)!;
  for (const p of plans) {
    const note = p.plan.id === "best-mix" ? truckNote : null;
    p.meta.itemReasons = Object.fromEntries(
      analyses.map((a) => [a.item.id, itemReasons(a, p.meta.actions[a.item.id], request.priority, note)]),
    );
  }

  const result = recommendationResultSchema.parse({
    schemaVersion: "1.0",
    itemRecommendations: analyses.map((a) =>
      toItemRecommendation(a, recommended.meta.actions[a.item.id], request.priority, recommendedId === "best-mix" ? truckNote : null),
    ),
    moveEstimate: { currency: "JPY", low: fullMove.low, expected: fullMove.expected, high: fullMove.high },
    plans: plans.map((p) => p.plan),
    recommendedPlanId: recommendedId,
    generatedAt: now.toISOString(),
  });

  const items: ItemMeta[] = analyses.map((a) => ({
    itemId: a.item.id,
    name: a.item.name,
    category: a.category,
    categoryName: CATEGORIES.find((c) => c.slug === a.category)?.name ?? null,
    disposal: disposalInfo(a.rule, pkg),
    resaleFactors: a.resale.factors,
    options: a.options,
  }));

  return {
    result,
    analyses,
    meta: {
      ward: {
        slug: pkg.ward.slug,
        name: pkg.ward.name,
        nameJa: pkg.ward.nameJa,
        receptionLabel: pkg.reception.label,
        phone: pkg.reception.phone,
        hours: pkg.reception.hours,
        receptionUrl: pkg.reception.url,
        leadDays: pkg.collectionLeadDays,
        leadDaysStated: pkg.leadDaysStated,
      },
      evidenceSource: provider.source,
      ...(notice ? { notice } : {}),
      daysUntilDeadline: daysLeft,
      moveAssumptions: fullMove.assumptions,
      items,
      plans: plans.map((p) => p.meta),
      trace: {
        source: provider.source,
        totalMs: Math.round(lookups.reduce((s, l) => s + l.ms, 0) * 10) / 10,
        lookups,
      },
      warnings,
    },
  };
}
