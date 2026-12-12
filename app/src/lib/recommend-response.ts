import type { RecommendationResult } from "@/lib/contracts";

/** UI-facing extras returned alongside the frozen RecommendationResult. Not part of the shared contracts. */
export type ItemAction = RecommendationResult["itemRecommendations"][number]["recommendedAction"];

export type ActionOption = {
  action: ItemAction;
  /** Expected out-of-pocket cost in yen; negative means expected income. */
  expectedCostJpy: number;
  effort: number;
  feasible: boolean;
  note: string;
};

export type DisposalInfo = {
  kind: "bulky_fee" | "not_accepted" | "no_rule";
  feeLabel: string;
  sizeBandLabel: string;
  measuredCm: number | null;
  measureLabel: string;
  stickers: string | null;
  instructions: string;
  booking: { label: string; url: string; phone?: string } | null;
  ruleId: string | null;
};

export type ItemMeta = {
  itemId: string;
  name: string;
  category: string | null;
  /** Display name of the graph ItemCategory node, when the item mapped to one. */
  categoryName: string | null;
  disposal: DisposalInfo;
  resaleFactors: string[];
  options: ActionOption[];
};

export type PlanMeta = {
  id: string;
  /** Which action each item takes in this plan. */
  actions: Record<string, ItemAction>;
  expectedIncomeJpy: number;
  /** Lower is better for the chosen priority. */
  score: number;
  recommended: boolean;
  excludedReason?: string;
  itemsMoved: number;
  /** Why each item takes its action in this plan (the contract only carries the recommended plan's reasons). */
  itemReasons: Record<string, string[]>;
};

/** One rule lookup as it actually ran (timed on the server, per item). */
export type GraphLookup = {
  itemId: string;
  category: string | null;
  ruleId: string | null;
  ms: number;
};

export type GraphTrace = {
  source: "neo4j" | "local-package";
  totalMs: number;
  lookups: GraphLookup[];
};

export type WardInfo = {
  slug: string;
  name: string;
  nameJa: string;
  receptionLabel: string;
  phone: string;
  hours: string;
  receptionUrl: string;
  leadDays: number;
  /** False when the ward doesn't publish a waiting time and leadDays is an assumption. */
  leadDaysStated: boolean;
};

export type RecommendMeta = {
  ward: WardInfo;
  /** Where disposal rules came from: the live graph, or the labelled local fallback. */
  evidenceSource: "neo4j" | "local-package";
  notice?: string;
  daysUntilDeadline: number;
  moveAssumptions: string[];
  items: ItemMeta[];
  plans: PlanMeta[];
  trace: GraphTrace;
  warnings: string[];
};

export type RecommendResponse =
  | { ok: true; result: RecommendationResult; meta: RecommendMeta }
  | { ok: false; error: string };
