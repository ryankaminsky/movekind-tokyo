import type { DecisionRequest, RecommendationResult } from "@/lib/contracts";
import { addDays, isoDate } from "@/lib/decision-request";
import type { ActionOption, ItemAction, PlanMeta } from "@/lib/recommend-response";

import { LIKELIHOOD_PROBABILITY, type ResaleEstimate } from "./heuristics";
import { WARD_PACKAGES } from "@/server/graph/wards";

import { estimateMove, MOVING_ASSUMPTIONS } from "./moving";

type Item = DecisionRequest["inventory"]["items"][number];
type Priority = DecisionRequest["priority"];
type Plan = RecommendationResult["plans"][number];

export type AnalysedItem = {
  item: Item;
  options: ActionOption[];
  resale: ResaleEstimate;
  /** Fee from the graph, used for sticker totals in the steps. */
  wardFeeJpy: number | null;
};

/** How much each priority weighs cost vs effort. */
export const PRIORITY_WEIGHTS: Record<Priority, { cost: number; effort: number }> = {
  save_money: { cost: 0.85, effort: 0.15 },
  balanced: { cost: 0.5, effort: 0.5 },
  minimize_effort: { cost: 0.15, effort: 0.85 },
};
/** ¥10,000 per item counts the same as one full point of effort (on a 0–1 scale). */
export const COST_SCALE_JPY = 10_000;

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;

export function optionScore(option: ActionOption, priority: Priority): number {
  const w = PRIORITY_WEIGHTS[priority];
  return w.cost * (option.expectedCostJpy / COST_SCALE_JPY) + w.effort * (option.effort / 5);
}

export function option(a: AnalysedItem, action: ItemAction): ActionOption {
  return a.options.find((o) => o.action === action) ?? a.options[0];
}

/** The ward route (bulky-waste pickup or appliance recycling) is always the first option. */
export function wardRoute(a: AnalysedItem): ActionOption {
  return a.options[0];
}

function names(list: AnalysedItem[]): string {
  return list.map((a) => a.item.name).join(", ");
}

function fallbackRoutes(list: AnalysedItem[], wardName: string): string {
  const routes = new Set(
    list.map((a) => (wardRoute(a).action === "recycle" ? "appliance recycling" : `${wardName} bulky-waste pickup`)),
  );
  return [...routes].join(" or ");
}

export type BuiltPlan = { plan: Plan; meta: PlanMeta };

/** Cost range, effort, validity, steps and score for one assignment of actions to items. */
export function buildPlan(
  id: string,
  title: string,
  request: DecisionRequest,
  items: AnalysedItem[],
  assign: Record<string, ItemAction>,
  today: Date,
): BuiltPlan {
  const chosen = (a: AnalysedItem) => option(a, assign[a.item.id]);
  const by = (action: ItemAction) => items.filter((a) => assign[a.item.id] === action);
  const moved = by("move");
  const move = estimateMove(request, moved.map((a) => a.item));

  let low = move.low;
  let expected = move.expected;
  let high = move.high;
  let income = 0;
  for (const a of items) {
    const fallback = wardRoute(a).expectedCostJpy;
    const action = assign[a.item.id];
    if (action === "dispose") {
      low += fallback;
      expected += fallback;
      high += fallback;
    } else if (action === "recycle") {
      low += fallback / 2;
      expected += fallback;
      high += fallback * 1.5;
    } else if (action === "sell" || action === "give_away") {
      const p = LIKELIHOOD_PROBABILITY[action === "sell" ? a.resale.sellLikelihood : a.resale.giveawayLikelihood];
      expected += (1 - p) * fallback;
      high += fallback;
      if (action === "sell") income += p * a.resale.expected;
    }
  }

  const ward = WARD_PACKAGES[request.originWard];
  const infeasible = items.filter((a) => !chosen(a).feasible);
  const valid = infeasible.length === 0;

  const fallbackDate = isoDate(addDays(new Date(`${request.moveOutDeadline}T00:00:00`), -7));
  const fallbackBy = fallbackDate >= isoDate(today) ? fallbackDate : "today";
  const steps: string[] = [];
  if (by("sell").length) {
    steps.push(
      `List on Mercari or Jimoty today: ${names(by("sell"))}. If unsold by ${fallbackBy}, switch to ${fallbackRoutes(by("sell"), ward.ward.name)}.`,
    );
  }
  if (by("give_away").length) {
    steps.push(
      `Offer for free on Jimoty: ${names(by("give_away"))}. If nobody collects by ${fallbackBy}, switch to ${fallbackRoutes(by("give_away"), ward.ward.name)}.`,
    );
  }
  if (by("dispose").length) {
    const fees = by("dispose").reduce((s, a) => s + (a.wardFeeJpy ?? 0), 0);
    steps.push(
      `Book ${ward.ward.name} bulky-waste pickup (online or ${ward.reception.phone || "the ward office"}) for ${names(by("dispose"))}; buy ${yen(fees)} of ${ward.ward.name} stickers and put items out by 8:00 on collection day.`,
    );
  }
  if (by("recycle").length) {
    steps.push(`Arrange Home Appliance Recycling through the retailer or manufacturer for ${names(by("recycle"))}.`);
  }
  if (moved.length) {
    steps.push(`Get mover quotes for ${names(moved)} (estimate ${yen(move.low)}–${yen(move.high)}).`);
  }

  const n = Math.max(1, items.length);
  const effortAvg = items.reduce((s, a) => s + chosen(a).effort, 0) / n;
  const w = PRIORITY_WEIGHTS[request.priority];
  const score = w.cost * ((expected - income) / (COST_SCALE_JPY * n)) + w.effort * (effortAvg / 5);

  const plan: Plan = {
    id,
    title,
    totalCost: {
      currency: "JPY",
      low: Math.round(low),
      expected: Math.round(Math.max(low, expected)),
      high: Math.round(Math.max(high, expected)),
    },
    effortScore: Math.min(5, Math.max(1, Math.round(effortAvg))),
    validBeforeDeadline: valid,
    steps: steps.length ? steps : ["Nothing to do."],
    explanation: "",
  };
  return {
    plan,
    meta: {
      id,
      actions: assign,
      expectedIncomeJpy: Math.round(income),
      score: Math.round(score * 1000) / 1000,
      recommended: false,
      ...(valid
        ? {}
        : {
            excludedReason: `Can't be done before the deadline: ${infeasible
              .map((a) => `${a.item.name} (${chosen(a).note.replace(/\.$/, "")})`)
              .join("; ")}.`,
          }),
      itemsMoved: moved.length,
      itemReasons: {},
    },
  };
}

function bestAction(a: AnalysedItem, priority: Priority, allowMove: boolean): ItemAction {
  const ranked = a.options
    .filter((o) => o.feasible && (allowMove || o.action !== "move"))
    .sort((x, y) => optionScore(x, priority) - optionScore(y, priority));
  return ranked[0]?.action ?? "move";
}

function resellFirstAction(a: AnalysedItem): ItemAction {
  const sell = option(a, "sell");
  if (sell.feasible && a.resale.sellLikelihood !== "low") return "sell";
  const give = option(a, "give_away");
  if (give.feasible && a.resale.giveawayLikelihood !== "low") return "give_away";
  return wardRoute(a).feasible ? wardRoute(a).action : "move";
}

const PRIORITY_TEXT: Record<Priority, string> = {
  save_money: "saving money",
  balanced: "a balance of cost and effort",
  minimize_effort: "minimizing effort",
};

export type PlanSet = { plans: BuiltPlan[]; recommendedId: string; truckNote: string | null };

/**
 * Complete plans (move everything, ward route for everything, sell/give first) plus the best per-item mix.
 * Plans that miss the deadline stay visible but are excluded; the rest are ranked by the user's priority.
 */
export function buildPlans(request: DecisionRequest, items: AnalysedItem[], today: Date): PlanSet {
  const assign = (f: (a: AnalysedItem) => ItemAction) => Object.fromEntries(items.map((a) => [a.item.id, f(a)]));
  const priority = request.priority;

  // The truck has a fixed dispatch cost, so per-item choices are checked against a no-move variant.
  const withMove = buildPlan("best-mix", "Best option for each item", request, items, assign((a) => bestAction(a, priority, true)), today);
  const withoutMove = buildPlan("best-mix", "Best option for each item", request, items, assign((a) => bestAction(a, priority, false)), today);
  const mixUsesTruck = withMove.meta.itemsMoved > 0;
  const truckWorthIt = !mixUsesTruck || withMove.meta.score <= withoutMove.meta.score || !withoutMove.plan.validBeforeDeadline;
  const mix = truckWorthIt ? withMove : withoutMove;
  const truckNote =
    mixUsesTruck && !truckWorthIt
      ? `Moving only ${names(items.filter((a) => withMove.meta.actions[a.item.id] === "move"))} isn't worth a truck (${yen(MOVING_ASSUMPTIONS.baseDispatchJpy)} dispatch), so they get their next-best option.`
      : null;

  const candidates: BuiltPlan[] = [
    buildPlan("move-everything", "Move everything", request, items, assign(() => "move"), today),
    buildPlan(
      "ward-route",
      `${WARD_PACKAGES[request.originWard].ward.name} pickup / recycling for everything`,
      request,
      items,
      assign((a) => wardRoute(a).action),
      today,
    ),
    buildPlan("resell-first", "Sell or give away first", request, items, assign(resellFirstAction), today),
  ];
  const signature = (p: BuiltPlan) => JSON.stringify(p.meta.actions);
  const plans = candidates.some((p) => signature(p) === signature(mix)) ? candidates : [mix, ...candidates];

  const valid = plans.filter((p) => p.plan.validBeforeDeadline).sort((a, b) => a.meta.score - b.meta.score);
  const recommended = valid[0] ?? plans.find((p) => p.plan.id === "move-everything")!;
  const runnerUp = valid.find((p) => p !== recommended);

  for (const p of plans) {
    p.meta.recommended = p === recommended;
    const income = p.meta.expectedIncomeJpy
      ? ` Costs ≈ ${yen(p.plan.totalCost.expected)}, expected sale proceeds ≈ ${yen(p.meta.expectedIncomeJpy)}, so ${
          p.meta.expectedIncomeJpy >= p.plan.totalCost.expected
            ? `net proceeds ≈ ${yen(p.meta.expectedIncomeJpy - p.plan.totalCost.expected)}`
            : `net cost ≈ ${yen(p.plan.totalCost.expected - p.meta.expectedIncomeJpy)}`
        }.`
      : "";
    if (!p.plan.validBeforeDeadline) {
      p.plan.explanation = `Excluded. ${p.meta.excludedReason}`;
    } else if (p === recommended) {
      p.plan.explanation = `Recommended for ${PRIORITY_TEXT[priority]}: it scores best on expected cost against effort${
        runnerUp ? `, ahead of "${runnerUp.plan.title}"` : ""
      }.${p.plan.id === "best-mix" && truckNote ? ` ${truckNote}` : ""}${income}`;
    } else {
      p.plan.explanation = `Valid before the deadline, but scores lower than "${recommended.plan.title}" for ${PRIORITY_TEXT[priority]}.${income}`;
    }
  }
  return { plans, recommendedId: recommended.plan.id, truckNote };
}
