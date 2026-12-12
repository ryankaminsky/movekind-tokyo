"use client";

import { createContext, Fragment, useContext, useState } from "react";

import type { DecisionRequest, RecommendationResult } from "@/lib/contracts";
import { addDays, isoDate } from "@/lib/decision-request";
import type { ItemAction, ItemMeta, PlanMeta, RecommendMeta, WardInfo } from "@/lib/recommend-response";
import { CopyCypherButton, ProvenanceGraph } from "@/components/GraphViews";
import { ItemThumb } from "@/components/ItemThumb";
import { itemProvenanceCypher, planProvenanceCypher } from "@/lib/cypher";

type Props = {
  request: DecisionRequest;
  result: RecommendationResult;
  meta: RecommendMeta;
  /** Cropped item photos keyed by item id (optional). */
  thumbnails?: Record<string, string>;
};
type Plan = RecommendationResult["plans"][number];
type ItemRec = RecommendationResult["itemRecommendations"][number];

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;

const ACTIONS: Record<ItemAction, { label: string; className: string }> = {
  sell: {
    label: "Sell",
    className: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  },
  give_away: {
    label: "Give away",
    className: "bg-sky-100 text-sky-800 ring-sky-200",
  },
  dispose: {
    label: "Ward pickup",
    className: "bg-amber-100 text-amber-900 ring-amber-200",
  },
  recycle: {
    label: "Appliance recycling",
    className: "bg-violet-100 text-violet-800 ring-violet-200",
  },
  move: {
    label: "Move",
    className: "bg-stone-200 text-stone-800 ring-stone-300",
  },
};
const ACTION_ORDER: ItemAction[] = ["sell", "give_away", "dispose", "recycle", "move"];

const PRIORITY_LABEL: Record<DecisionRequest["priority"], string> = {
  save_money: "Save money",
  balanced: "Balanced",
  minimize_effort: "Minimize effort",
};

/* ---------- small pieces ---------- */

/** The origin ward for this result, so labels say "Shibuya pickup", the right phone number, etc. */
const WardContext = createContext<WardInfo | null>(null);

function useWard(): WardInfo | null {
  return useContext(WardContext);
}

function useActionLabel(): (action: ItemAction) => string {
  const ward = useWard();
  return (action) => (action === "dispose" && ward ? `${ward.name} pickup` : ACTIONS[action].label);
}

function ActionChip({ action }: { action: ItemAction }) {
  const a = { ...ACTIONS[action], label: useActionLabel()(action) };
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${a.className}`}
    >
      {a.label}
    </span>
  );
}

function Effort({ score, light = false }: { score: number; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Effort ${score} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`size-2 rounded-full ${i <= score ? (light ? "bg-white" : "bg-stone-700") : light ? "bg-white/20" : "bg-stone-200"}`}
        />
      ))}
    </span>
  );
}

/** Parse "2 × A (¥200) + 3 × B (¥300)" into counts. */
function stickerCounts(text: string | null): { a: number; b: number } | null {
  if (!text) return null;
  const a = Number(text.match(/(\d+)\s*×\s*A/)?.[1] ?? 0);
  const b = Number(text.match(/(\d+)\s*×\s*B/)?.[1] ?? 0);
  return a || b ? { a, b } : null;
}

/** Our own simple ticket badges (not the ward's artwork): A = ¥200, B = ¥300. */
function Sticker({ kind }: { kind: "A" | "B" }) {
  return (
    <span
      title={kind === "A" ? "A sticker · ¥200" : "B sticker · ¥300"}
      className={`inline-flex h-5 w-4 items-center justify-center rounded-[3px] border border-dashed text-[10px] font-bold leading-none ${
        kind === "A" ? "border-amber-500 bg-amber-200 text-amber-900" : "border-sky-500 bg-sky-200 text-sky-900"
      }`}
    >
      {kind}
    </span>
  );
}

function Stickers({ a, b, compact = true }: { a: number; b: number; compact?: boolean }) {
  const group = (kind: "A" | "B", n: number) =>
    n === 0 ? null : compact && n > 5 ? (
      <span className="inline-flex items-center gap-0.5 text-xs text-stone-600">
        <Sticker kind={kind} />×{n}
      </span>
    ) : (
      <span className="inline-flex gap-0.5">
        {Array.from({ length: n }, (_, i) => (
          <Sticker key={i} kind={kind} />
        ))}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-1" aria-label={`${a} A stickers and ${b} B stickers`}>
      {group("A", a)}
      {group("B", b)}
    </span>
  );
}

function SourceBadge({ meta }: { meta: RecommendMeta }) {
  return meta.evidenceSource === "neo4j" ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-200">
      <span className="size-1.5 rounded-full bg-teal-600" aria-hidden /> Rules retrieved live from the Neo4j graph
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-300">
      <span className="size-1.5 rounded-full bg-amber-500" aria-hidden /> Local ward data package — Neo4j not connected
    </span>
  );
}

function countsByAction(planMeta: PlanMeta): [ItemAction, number][] {
  const counts = new Map<ItemAction, number>();
  for (const a of Object.values(planMeta.actions)) counts.set(a, (counts.get(a) ?? 0) + 1);
  return ACTION_ORDER.filter((a) => counts.has(a)).map((a) => [a, counts.get(a)!]);
}

function actionSummary(planMeta: PlanMeta, label: (a: ItemAction) => string): string {
  return countsByAction(planMeta)
    .map(([a, n]) => `${label(a)} ${n}`)
    .join(" · ");
}

/** Costs (what you pay out), expected sale proceeds, and the net of the two — same terms everywhere. */
function planMoney(plan: Plan, planMeta: PlanMeta) {
  const actions = new Set(Object.values(planMeta.actions));
  const parts = [
    actions.has("dispose") ? "pickup" : null,
    actions.has("recycle") ? "recycling" : null,
    planMeta.itemsMoved > 0 ? "moving" : null,
    !actions.has("dispose") && (actions.has("sell") || actions.has("give_away")) ? "pickup if unsold" : null,
  ].filter(Boolean);
  const costs = plan.totalCost.expected;
  const proceeds = planMeta.expectedIncomeJpy;
  return {
    costs,
    low: plan.totalCost.low,
    high: plan.totalCost.high,
    parts: parts.join(" · "),
    proceeds,
    net: proceeds - costs,
  };
}

function NetLabel({ net, className = "" }: { net: number; className?: string }) {
  return <span className={className}>{net >= 0 ? "Net proceeds" : "Net cost"}</span>;
}

function netValue(net: number): string {
  return net >= 0 ? `+${yen(net)}` : yen(-net);
}

const linkButton =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition";

/* ---------- plan cards ---------- */

function PlanCard({
  plan,
  planMeta,
  selected,
  onSelect,
}: {
  plan: Plan;
  planMeta: PlanMeta;
  selected: boolean;
  onSelect: () => void;
}) {
  const actionLabel = useActionLabel();
  const excluded = !plan.validBeforeDeadline;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex flex-col rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-600/25 ${
        selected
          ? "border-teal-600 bg-teal-50/60 ring-2 ring-teal-600/30"
          : excluded
            ? "border-stone-200 bg-stone-50 opacity-70 hover:opacity-100"
            : "border-stone-200 bg-white hover:border-stone-400 hover:shadow-sm"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-stone-900">{plan.title}</h4>
        {planMeta.recommended ? (
          <span className="shrink-0 rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white">
            Recommended
          </span>
        ) : excluded ? (
          <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
            Excluded
          </span>
        ) : null}
      </div>
      {(() => {
        const m = planMoney(plan, planMeta);
        return (
          <>
            <p
              className={`mt-2 text-lg font-semibold tabular-nums ${m.net >= 0 ? "text-emerald-700" : "text-stone-900"}`}
            >
              <NetLabel net={m.net} className="mr-1.5 text-xs font-medium text-stone-500" />
              {netValue(m.net)}
            </p>
            <dl className="mt-1 space-y-0.5 text-xs text-stone-600">
              <div className="flex justify-between gap-2">
                <dt>Costs{m.parts ? ` (${m.parts})` : ""}</dt>
                <dd className="tabular-nums">{yen(m.costs)}</dd>
              </div>
              {m.proceeds > 0 && (
                <div className="flex justify-between gap-2 text-emerald-700">
                  <dt>Sale proceeds</dt>
                  <dd className="tabular-nums">+{yen(m.proceeds)}</dd>
                </div>
              )}
            </dl>
          </>
        );
      })()}
      <div className="mt-2 flex items-center gap-2 text-xs text-stone-500">
        Effort <Effort score={plan.effortScore} />
      </div>
      <p className="mt-2 text-xs text-stone-600">{actionSummary(planMeta, actionLabel)}</p>
      {excluded && <p className="mt-2 text-xs text-rose-700">{planMeta.excludedReason}</p>}
      <p className={`mt-auto pt-3 text-xs font-medium ${selected ? "text-teal-800" : "text-stone-400"}`}>
        {selected ? "Showing below ✓" : "Show this plan"}
      </p>
    </button>
  );
}

/* ---------- plan summary ---------- */

type Step = { when: string; text: string };

function planChecklist(plan: Plan, planMeta: PlanMeta, meta: RecommendMeta, request: DecisionRequest): Step[] {
  const ward = meta.ward;
  const idsBy = (action: ItemAction) => Object.keys(planMeta.actions).filter((id) => planMeta.actions[id] === action);
  const plural = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
  const fallback = isoDate(addDays(new Date(`${request.moveOutDeadline}T00:00:00`), -7));
  const fallbackLabel = fallback >= isoDate(new Date()) ? `By ${fallback}` : "Soon";
  const steps: Step[] = [];

  const sell = idsBy("sell").length;
  const give = idsBy("give_away").length;
  if (sell)
    steps.push({
      when: "Today",
      text: `List ${plural(sell)} on Mercari or Jimoty`,
    });
  if (give)
    steps.push({
      when: "Today",
      text: `Offer ${plural(give)} for free on Jimoty`,
    });

  const dispose = idsBy("dispose");
  if (dispose.length) {
    let a = 0;
    let b = 0;
    let fee = 0;
    for (const id of dispose) {
      const d = meta.items.find((i) => i.itemId === id)?.disposal;
      const c = stickerCounts(d?.stickers ?? null);
      a += c?.a ?? 0;
      b += c?.b ?? 0;
      fee += (c?.a ?? 0) * 200 + (c?.b ?? 0) * 300;
    }
    steps.push({
      when: "Today",
      text: `Book ${ward.name} pickup for ${plural(dispose.length)} — online or ${ward.phone}`,
    });
    if (a || b)
      steps.push({
        when: "Before pickup",
        text: `Buy ${ward.name} stickers: ${a} × A + ${b} × B (${yen(fee)})`,
      });
    steps.push({
      when: "Pickup day",
      text: "Put items out by 8:00 with stickers showing the date and your name",
    });
  }
  if (sell || give)
    steps.push({
      when: fallbackLabel,
      text: `Anything still here: switch it to ${ward.name} pickup or recycling`,
    });

  const recycle = idsBy("recycle").length;
  if (recycle)
    steps.push({
      when: "Before moving",
      text: `Arrange appliance recycling for ${plural(recycle)} via the retailer or maker`,
    });

  if (planMeta.itemsMoved) {
    const range = plan.steps.find((s) => s.startsWith("Get mover quotes"))?.match(/\(estimate ([^)]+)\)/)?.[1];
    steps.push({
      when: "This week",
      text: `Get mover quotes for ${plural(planMeta.itemsMoved)}${range ? ` (est. ${range})` : ""}`,
    });
  }
  return steps;
}

function PlanSummary({
  plan,
  planMeta,
  isRecommended,
  recommendedTitle,
  onBack,
  meta,
  request,
}: {
  plan: Plan;
  planMeta: PlanMeta;
  isRecommended: boolean;
  recommendedTitle: string;
  onBack: () => void;
  meta: RecommendMeta;
  request: DecisionRequest;
}) {
  const actionLabel = useActionLabel();
  const names = (action: ItemAction) =>
    Object.keys(planMeta.actions)
      .filter((id) => planMeta.actions[id] === action)
      .map((id) => meta.items.find((i) => i.itemId === id)?.name ?? id);
  const steps = planChecklist(plan, planMeta, meta, request);

  return (
    <div className="rounded-3xl bg-stone-900 p-5 text-white sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          className={`text-xs font-semibold uppercase tracking-wide ${isRecommended ? "text-teal-300" : "text-amber-300"}`}
        >
          {isRecommended ? "Recommended plan" : "Alternative plan"}
        </p>
        {!isRecommended && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium hover:bg-white/20"
          >
            Back to recommended: {recommendedTitle}
          </button>
        )}
      </div>
      <h3 className="mt-1 text-2xl font-semibold tracking-tight">{actionSummary(planMeta, actionLabel)}</h3>
      <p className="mt-1 text-sm text-stone-300">{plan.title}</p>

      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {(() => {
          const m = planMoney(plan, planMeta);
          return (
            <>
              <div>
                <p className="text-xs text-stone-400">Costs{m.parts ? ` · ${m.parts}` : ""}</p>
                <p className="text-2xl font-semibold tabular-nums">{yen(m.costs)}</p>
                <p className="text-xs text-stone-400">
                  range {yen(m.low)}–{yen(m.high)}
                </p>
              </div>
              {m.proceeds > 0 && (
                <div>
                  <p className="text-xs text-stone-400">Sale proceeds</p>
                  <p className="text-2xl font-semibold tabular-nums text-emerald-300">+{yen(m.proceeds)}</p>
                  <p className="text-xs text-stone-400">expected</p>
                </div>
              )}
              <div className="rounded-xl bg-white/10 px-3 py-1.5">
                <p className="text-xs text-stone-300">
                  <NetLabel net={m.net} />
                </p>
                <p className={`text-2xl font-semibold tabular-nums ${m.net >= 0 ? "text-emerald-300" : "text-white"}`}>
                  {netValue(m.net)}
                </p>
                <p className="text-xs text-stone-400">{m.proceeds > 0 ? "sale proceeds − costs" : "total to pay"}</p>
              </div>
            </>
          );
        })()}
        <div>
          <p className="text-xs text-stone-400">Effort</p>
          <p className="mt-2">
            <Effort score={plan.effortScore} light />
          </p>
        </div>
        <div>
          <p className="text-xs text-stone-400">Deadline</p>
          <p className={`mt-1 text-sm font-medium ${plan.validBeforeDeadline ? "text-teal-300" : "text-rose-300"}`}>
            {plan.validBeforeDeadline ? "Fits before the deadline" : "Misses the deadline"}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {countsByAction(planMeta).map(([action]) => (
          <div key={action} className="rounded-xl bg-white/5 p-3">
            <ActionChip action={action} />
            <ul className="mt-2 space-y-0.5 text-sm text-stone-200">
              {names(action).map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <ol className="mt-5 divide-y divide-white/10 rounded-xl bg-white/5">
        {steps.map((s) => (
          <li key={s.text} className="flex gap-3 px-3 py-2.5 text-sm">
            <span className="w-28 shrink-0 text-xs font-semibold uppercase tracking-wide text-teal-300">{s.when}</span>
            <span className="text-stone-100">{s.text}</span>
          </li>
        ))}
      </ol>

      <details className="mt-4 text-sm text-stone-300">
        <summary className="cursor-pointer font-medium text-stone-200">Why this plan?</summary>
        <p className="mt-2 leading-relaxed">{plan.explanation}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-400">
          {plan.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/* ---------- item table ---------- */

function CostCell({ item, rec, highlighted }: { item: ItemMeta; rec: ItemRec; highlighted: boolean }) {
  const d = item.disposal;
  const counts = stickerCounts(d.stickers);
  return (
    <div className={`rounded-lg px-2 py-1 ${highlighted ? "bg-amber-50 ring-1 ring-amber-200" : ""}`}>
      {d.kind === "bulky_fee" && rec.disposalCostJpy != null ? (
        <>
          <p className="font-semibold tabular-nums text-stone-900">{yen(rec.disposalCostJpy)}</p>
          {counts && <Stickers a={counts.a} b={counts.b} />}
        </>
      ) : d.kind === "not_accepted" ? (
        <>
          <p className="font-medium text-stone-900">Maker&apos;s recycling fee</p>
          <p className="text-xs text-stone-500">not bulky waste</p>
        </>
      ) : (
        <>
          <p className="font-medium text-stone-900">Phone to confirm</p>
          <p className="text-xs text-stone-500">not on the online list</p>
        </>
      )}
    </div>
  );
}

function ProceedsCell({ rec, action }: { rec: ItemRec; action: ItemAction }) {
  const highlighted = action === "sell";
  if (action === "give_away") {
    return (
      <p className="rounded-lg bg-sky-50 px-2 py-1 text-sm font-medium text-sky-800 ring-1 ring-sky-200">
        Free to a new home
      </p>
    );
  }
  return (
    <div className={`rounded-lg px-2 py-1 ${highlighted ? "bg-emerald-50 ring-1 ring-emerald-200" : ""}`}>
      {rec.resaleValue.expected > 0 ? (
        <>
          <p className={`tabular-nums ${highlighted ? "font-semibold text-emerald-800" : "text-stone-700"}`}>
            {yen(rec.resaleValue.low)}–{yen(rec.resaleValue.high)}
          </p>
          <p className="text-xs text-stone-500">{rec.sellLikelihood} chance to sell</p>
        </>
      ) : (
        <p className="text-stone-400">—</p>
      )}
    </div>
  );
}

function NextStep({
  item,
  rec,
  action,
  scanNote,
}: {
  item: ItemMeta;
  rec: ItemRec;
  action: ItemAction;
  scanNote: string | undefined;
}) {
  const ward = useWard();
  const [mercari, jimoty] = rec.marketplaceSearchUrls;
  const booking = item.disposal.booking;
  switch (action) {
    case "sell":
      return (
        <div className="flex flex-wrap gap-1.5">
          {mercari && (
            <a
              href={mercari}
              target="_blank"
              rel="noreferrer"
              className={`${linkButton} border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100`}
            >
              Mercari ↗
            </a>
          )}
          {jimoty && (
            <a
              href={jimoty}
              target="_blank"
              rel="noreferrer"
              className={`${linkButton} border-stone-300 text-stone-700 hover:bg-stone-50`}
            >
              Jimoty ↗
            </a>
          )}
        </div>
      );
    case "give_away":
      return jimoty ? (
        <a
          href={jimoty}
          target="_blank"
          rel="noreferrer"
          className={`${linkButton} border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100`}
        >
          Offer free on Jimoty ↗
        </a>
      ) : null;
    case "dispose":
    case "recycle":
      return booking ? (
        <div>
          <a
            href={booking.url}
            target="_blank"
            rel="noreferrer"
            className={`${linkButton} border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100`}
          >
            {action === "dispose" ? `Book ${ward?.name ?? "ward"} pickup ↗` : "Appliance recycling guide ↗"}
          </a>
          {booking.phone && <p className="mt-1 text-xs text-stone-500">or call {booking.phone}</p>}
        </div>
      ) : (
        <p className="text-sm text-stone-700">Call {ward?.phone || "the ward office"}</p>
      );
    case "move":
      return <p className="text-sm text-stone-700">{scanNote ? `“${scanNote}”` : "Included in the mover quote"}</p>;
  }
}

function WhyPanel({
  rec,
  item,
  source,
  action,
  reasons,
  ward,
}: {
  rec: ItemRec;
  item: ItemMeta;
  source: RecommendMeta["evidenceSource"];
  action: ItemAction;
  reasons: string[];
  ward: DecisionRequest["originWard"];
}) {
  const actionLabel = useActionLabel();
  const wardName = useWard()?.name ?? "ward";
  const ev = rec.evidence[0];
  const d = item.disposal;
  const counts = stickerCounts(d.stickers);
  return (
    <div className="space-y-4 rounded-xl bg-stone-50 p-4 text-sm">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <ul className="list-disc space-y-1 pl-5 text-stone-700">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <table className="w-full text-left text-xs">
            <thead className="text-stone-500">
              <tr>
                <th className="py-1 pr-3 font-medium">Option</th>
                <th className="py-1 pr-3 font-medium">Expected cost</th>
                <th className="py-1 pr-3 font-medium">Effort</th>
                <th className="py-1 font-medium">In time?</th>
              </tr>
            </thead>
            <tbody>
              {item.options.map((o) => (
                <tr
                  key={o.action}
                  className={`border-t border-stone-200 ${o.action === action ? "font-semibold text-stone-900" : "text-stone-600"}`}
                >
                  <td className="py-1.5 pr-3">{actionLabel(o.action)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">
                    {o.expectedCostJpy < 0 ? `+${yen(-o.expectedCostJpy)} net` : yen(o.expectedCostJpy)}
                  </td>
                  <td className="py-1.5 pr-3">
                    <Effort score={o.effort} />
                  </td>
                  <td className="py-1.5">{o.feasible ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-stone-500">Resale factors: {item.resaleFactors.join(" · ")}</p>
        </div>
        {ev ? (
          <div className="rounded-lg border border-teal-200 bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
              Official source ·{" "}
              {source === "neo4j" ? "retrieved from Neo4j" : "local data package (Neo4j not connected)"}
            </p>
            <p className="mt-1 font-medium text-stone-900">{ev.documentTitle}</p>
            <blockquote className="mt-1.5 border-l-2 border-teal-400 pl-3 text-stone-700">{ev.excerpt}</blockquote>
            {item.disposal.measuredCm != null && (
              <p className="mt-2 text-xs text-stone-600">
                Size band: {item.disposal.sizeBandLabel} ({item.disposal.measureLabel} {item.disposal.measuredCm} cm)
              </p>
            )}
            <p className="mt-2 text-stone-700">{item.disposal.instructions}</p>
            <p className="mt-2 text-xs text-stone-500">
              <a
                href={ev.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-teal-800 underline underline-offset-2"
              >
                Official page
              </a>{" "}
              · verified {ev.verifiedAt} · chunk <code>{ev.chunkId}</code>
              {item.disposal.ruleId && (
                <>
                  {" "}
                  · rule <code>{item.disposal.ruleId}</code>
                </>
              )}
            </p>
          </div>
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
            No {wardName} rule matched this item, so no fee is shown. {item.disposal.instructions}
          </p>
        )}
      </div>
      {ev && d.ruleId && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-600">Graph path for this item</p>
            {source === "neo4j" && (
              <CopyCypherButton cypher={itemProvenanceCypher(ward, d.ruleId)} label="Copy Cypher for Neo4j Browser" />
            )}
          </div>
          <ProvenanceGraph
            source={source}
            input={{
              ward: ward[0].toUpperCase() + ward.slice(1),
              ruleId: d.ruleId,
              categoryName: item.categoryName,
              sizeBandLabel: d.sizeBandLabel || "Any size",
              measured: d.measuredCm != null ? `${d.measuredCm} cm` : null,
              fee:
                rec.disposalCostJpy != null
                  ? `${yen(rec.disposalCostJpy)}${counts ? ` · ${counts.a}A + ${counts.b}B` : ""}`
                  : null,
              bookingLabel: d.booking?.label ?? null,
              chunkLabel: `#${ev.chunkId.split(":").pop()} ${ev.chunkId.includes("-online-item-list") ? "「" + ev.excerpt.split("›").pop()!.split(":")[0].trim() + "」" : ev.excerpt.slice(0, 40)}`,
              documentTitle: ev.documentTitle,
            }}
          />
        </div>
      )}
    </div>
  );
}

function ItemTable({
  result,
  meta,
  planMeta,
  request,
  thumbnails,
  open,
  setOpen,
}: {
  result: RecommendationResult;
  meta: RecommendMeta;
  planMeta: PlanMeta;
  request: DecisionRequest;
  thumbnails: Record<string, string>;
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const cols =
    "md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_auto] md:items-center md:gap-3";

  let fees = 0;
  let a = 0;
  let b = 0;
  let saleLow = 0;
  let saleHigh = 0;
  for (const rec of result.itemRecommendations) {
    const action = planMeta.actions[rec.itemId];
    if (action === "dispose" && rec.disposalCostJpy != null) {
      fees += rec.disposalCostJpy;
      const item = meta.items.find((i) => i.itemId === rec.itemId);
      const c = stickerCounts(item?.disposal.stickers ?? null);
      a += c?.a ?? 0;
      b += c?.b ?? 0;
    }
    if (action === "sell") {
      saleLow += rec.resaleValue.low;
      saleHigh += rec.resaleValue.high;
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div
        className={`hidden border-b border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-medium text-stone-500 ${cols}`}
      >
        <span>Item</span>
        <span>Action</span>
        <span>Pickup / recycle cost</span>
        <span>Est. sale proceeds</span>
        <span>Next step</span>
        <span className="sr-only">Details</span>
      </div>
      <ol className="divide-y divide-stone-100">
        {result.itemRecommendations.map((rec, i) => {
          const item = meta.items.find((m) => m.itemId === rec.itemId)!;
          const action = planMeta.actions[rec.itemId] ?? rec.recommendedAction;
          const reasons = planMeta.itemReasons[rec.itemId] ?? rec.reasons;
          const scanNote = request.inventory.items.find((x) => x.id === rec.itemId)?.notes;
          const isOpen = open === rec.itemId;
          return (
            <Fragment key={rec.itemId}>
              <li id={`item-row-${rec.itemId}`} className={`scroll-mt-6 space-y-2 px-4 py-3 md:space-y-0 ${cols}`}>
                <div className="flex items-center gap-3">
                  <ItemThumb src={thumbnails[rec.itemId]} index={i} size="sm" />
                  <span className="font-medium text-stone-900">{item.name}</span>
                </div>
                <div>
                  <ActionChip action={action} />
                </div>
                <div className="flex items-start gap-2 md:block">
                  <span className="w-28 shrink-0 pt-1 text-xs text-stone-500 md:hidden">Pickup / recycle</span>
                  <CostCell item={item} rec={rec} highlighted={action === "dispose" || action === "recycle"} />
                </div>
                <div className="flex items-start gap-2 md:block">
                  <span className="w-28 shrink-0 pt-1 text-xs text-stone-500 md:hidden">Sale proceeds</span>
                  <ProceedsCell rec={rec} action={action} />
                </div>
                <div>
                  <NextStep item={item} rec={rec} action={action} scanNote={scanNote} />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : rec.itemId)}
                    aria-expanded={isOpen}
                    className="text-xs font-semibold text-teal-800 hover:text-teal-900"
                  >
                    {isOpen ? "Hide" : "Why?"}
                  </button>
                </div>
              </li>
              {isOpen && (
                <li className="px-4 pb-4">
                  <WhyPanel
                    rec={rec}
                    item={item}
                    source={meta.evidenceSource}
                    action={action}
                    reasons={reasons}
                    ward={request.originWard}
                  />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-stone-200 bg-stone-50 px-4 py-3 text-sm">
        <span className="font-medium text-stone-900">Totals for this plan</span>
        {fees > 0 && (
          <span className="inline-flex flex-wrap items-center gap-2 text-stone-700">
            Pickup costs {yen(fees)} · buy <Stickers a={a} b={b} compact /> ({a} × A + {b} × B)
          </span>
        )}
        {saleHigh > 0 && (
          <span className="text-emerald-800">
            Sale proceeds {yen(saleLow)}–{yen(saleHigh)}
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-2 text-xs text-stone-500">
          <Sticker kind="A" /> ¥200 <Sticker kind="B" /> ¥300
        </span>
      </div>
    </div>
  );
}

/* ---------- graph activity ---------- */

function GraphActivity({
  result,
  meta,
  ward,
  thumbnails,
  onOpen,
}: {
  result: RecommendationResult;
  meta: RecommendMeta;
  ward: DecisionRequest["originWard"];
  thumbnails: Record<string, string>;
  onOpen: (itemId: string) => void;
}) {
  const t = meta.trace;
  const ruleIds = t.lookups.map((l) => l.ruleId).filter((id): id is string => Boolean(id));
  const chunks = new Set(result.itemRecommendations.flatMap((r) => r.evidence.map((e) => e.chunkId)));
  const docs = new Set(result.itemRecommendations.flatMap((r) => r.evidence.map((e) => e.documentId)));
  const live = t.source === "neo4j";
  return (
    <details
      className={`group rounded-2xl border ${live ? "border-teal-200 bg-teal-50/40" : "border-amber-200 bg-amber-50/40"}`}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
        <span className={`font-semibold ${live ? "text-teal-900" : "text-amber-900"}`}>
          {live ? "Graph activity" : "Rule lookups (local package)"}
        </span>
        <span className="text-stone-700">
          {t.lookups.length} lookups · {t.totalMs} ms total · {new Set(ruleIds).size} rules · {chunks.size} source rows
          · {docs.size} document{docs.size === 1 ? "" : "s"}
        </span>
        <span className="ml-auto text-xs font-medium text-teal-800 group-open:hidden">Show each lookup ›</span>
        <span className="ml-auto hidden text-xs font-medium text-teal-800 group-open:inline">Hide</span>
      </summary>
      <div className="border-t border-stone-200/70 px-4 pb-4 pt-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-600">
            {live
              ? "Each row is one Cypher traversal run against Neo4j for this request, with its measured time."
              : "Neo4j isn't connected, so these lookups ran against the local ward package."}
          </p>
          {live && ruleIds.length > 0 && (
            <CopyCypherButton cypher={planProvenanceCypher(ward, ruleIds)} label="Copy Cypher for the whole plan" />
          )}
        </div>
        <ol className="divide-y divide-stone-200/70 text-sm">
          {t.lookups.map((l, i) => {
            const item = meta.items.find((m) => m.itemId === l.itemId)!;
            const rec = result.itemRecommendations.find((r) => r.itemId === l.itemId)!;
            const d = item.disposal;
            const ev = rec.evidence[0];
            const outcome =
              d.kind === "bulky_fee" && rec.disposalCostJpy != null
                ? yen(rec.disposalCostJpy)
                : d.kind === "not_accepted"
                  ? "not bulky waste → recycling"
                  : "no rule";
            return (
              <li key={l.itemId}>
                <button
                  type="button"
                  onClick={() => onOpen(l.itemId)}
                  className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-left hover:bg-white/60 md:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,2.4fr)_minmax(0,1.4fr)_auto]"
                >
                  <ItemThumb src={thumbnails[l.itemId]} index={i} size="sm" />
                  <span className="truncate font-medium text-stone-900">{item.name}</span>
                  <span
                    className="hidden truncate font-mono text-xs text-stone-600 md:block"
                    title={`${ward} → ${l.category ?? "?"}${d.measuredCm != null ? ` → ${d.measureLabel} ${d.measuredCm} cm` : ""}${
                      d.sizeBandLabel && d.sizeBandLabel !== "Any size" ? ` → ${d.sizeBandLabel}` : ""
                    } → ${outcome}`}
                  >
                    {ward} → {l.category ?? "?"}
                    {d.measuredCm != null ? ` → ${d.measureLabel} ${d.measuredCm} cm` : ""}
                    {d.sizeBandLabel && d.sizeBandLabel !== "Any size" ? ` → ${d.sizeBandLabel}` : ""} → {outcome}
                  </span>
                  <span className="hidden truncate text-xs text-stone-500 md:block">
                    {ev ? `← ${ev.chunkId}` : "—"}
                  </span>
                  <span className="text-right text-xs tabular-nums text-stone-500">
                    {l.category ? `${l.ms} ms` : "skipped"} <span className="text-teal-800">›</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </details>
  );
}

/* ---------- page ---------- */

export function RecommendationView({ request, result, meta, thumbnails = {} }: Props) {
  const [selectedId, setSelectedId] = useState(result.recommendedPlanId);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const recommendedPlan = result.plans.find((p) => p.id === result.recommendedPlanId)!;
  const selected = result.plans.find((p) => p.id === selectedId) ?? recommendedPlan;
  const selectedMeta = meta.plans.find((p) => p.id === selected.id)!;
  const orderedPlans = [...result.plans].sort((a, b) => {
    const ma = meta.plans.find((p) => p.id === a.id)!;
    const mb = meta.plans.find((p) => p.id === b.id)!;
    if (ma.recommended !== mb.recommended) return ma.recommended ? -1 : 1;
    if (a.validBeforeDeadline !== b.validBeforeDeadline) return a.validBeforeDeadline ? -1 : 1;
    return ma.score - mb.score;
  });

  return (
    <WardContext.Provider value={meta.ward}>
      <div className="space-y-8">
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge meta={meta} />
          <span className="rounded-full bg-white px-3 py-1 text-xs text-stone-600 ring-1 ring-stone-200">
            Priority: {PRIORITY_LABEL[request.priority]}
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-xs text-stone-600 ring-1 ring-stone-200">
            {meta.daysUntilDeadline} days until {request.moveOutDeadline}
          </span>
        </div>
        <GraphActivity
          result={result}
          meta={meta}
          ward={request.originWard}
          thumbnails={thumbnails}
          onOpen={(id) => {
            setOpenItem(id);
            requestAnimationFrame(() =>
              document.getElementById(`item-row-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
            );
          }}
        />
        {meta.notice && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{meta.notice}</p>}
        {meta.warnings.length > 0 && (
          <details className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <summary className="cursor-pointer font-medium">
              {meta.warnings.length} thing{meta.warnings.length === 1 ? "" : "s"} to double-check
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {meta.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </details>
        )}

        <section aria-labelledby="compare-heading">
          <h3 id="compare-heading" className="text-sm font-semibold text-stone-900">
            Compare plans
          </h3>
          <p className="mb-3 text-xs text-stone-500">Select a plan to see what it means for each item.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {orderedPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                planMeta={meta.plans.find((p) => p.id === plan.id)!}
                selected={plan.id === selected.id}
                onSelect={() => setSelectedId(plan.id)}
              />
            ))}
          </div>
        </section>

        <PlanSummary
          plan={selected}
          planMeta={selectedMeta}
          isRecommended={selected.id === recommendedPlan.id}
          recommendedTitle={recommendedPlan.title}
          onBack={() => setSelectedId(recommendedPlan.id)}
          meta={meta}
          request={request}
        />

        <section aria-labelledby="items-heading">
          <h3 id="items-heading" className="mb-3 text-sm font-semibold text-stone-900">
            What to do with each item
            <span className="ml-2 font-normal text-stone-500">in “{selected.title}”</span>
          </h3>
          <ItemTable
            result={result}
            meta={meta}
            planMeta={selectedMeta}
            request={request}
            thumbnails={thumbnails}
            open={openItem}
            setOpen={setOpenItem}
          />
          <details className="mt-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm">
            <summary className="cursor-pointer font-medium text-stone-800">
              Moving everything would cost {yen(result.moveEstimate.low)}–{yen(result.moveEstimate.high)} — see
              assumptions
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
              {meta.moveAssumptions.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
          <p className="mt-4 text-xs leading-relaxed text-stone-500">
            Fees and booking steps come from {meta.ward.name}&apos;s official sources (open “Why?” on any row). Resale
            ranges and moving costs are estimates — check the marketplace links and get mover quotes. Nothing is booked,
            listed or paid for you.
          </p>
        </section>
      </div>
    </WardContext.Provider>
  );
}
