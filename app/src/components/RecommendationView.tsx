"use client";

import { useState } from "react";

import type { DecisionRequest, RecommendationResult } from "@/lib/contracts";
import type { ItemAction, ItemMeta, PlanMeta, RecommendMeta } from "@/lib/recommend-response";

type Props = { request: DecisionRequest; result: RecommendationResult; meta: RecommendMeta };
type Plan = RecommendationResult["plans"][number];
type ItemRec = RecommendationResult["itemRecommendations"][number];

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;

const ACTIONS: Record<ItemAction, { label: string; className: string }> = {
  sell: { label: "Sell", className: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  give_away: { label: "Give away", className: "bg-sky-100 text-sky-800 ring-sky-200" },
  dispose: { label: "Meguro pickup", className: "bg-amber-100 text-amber-900 ring-amber-200" },
  recycle: { label: "Appliance recycling", className: "bg-violet-100 text-violet-800 ring-violet-200" },
  move: { label: "Move", className: "bg-stone-200 text-stone-800 ring-stone-300" },
};

const PRIORITY_LABEL: Record<DecisionRequest["priority"], string> = {
  save_money: "Save money",
  balanced: "Balanced",
  minimize_effort: "Minimize effort",
};

function ActionChip({ action }: { action: ItemAction }) {
  const a = ACTIONS[action];
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${a.className}`}>{a.label}</span>;
}

function Effort({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Effort ${score} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`size-2 rounded-full ${i <= score ? "bg-stone-700" : "bg-stone-200"}`} />
      ))}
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
      <span className="size-1.5 rounded-full bg-amber-500" aria-hidden /> Local Meguro data package — Neo4j not connected
    </span>
  );
}

function actionSummary(planMeta: PlanMeta): string {
  const counts = new Map<ItemAction, number>();
  for (const a of Object.values(planMeta.actions)) counts.set(a, (counts.get(a) ?? 0) + 1);
  return [...counts.entries()].map(([a, n]) => `${ACTIONS[a].label} ${n}`).join(" · ");
}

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
          <span className="shrink-0 rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white">Recommended</span>
        ) : excluded ? (
          <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">Excluded</span>
        ) : null}
      </div>
      <p className="mt-2 text-lg font-semibold tabular-nums text-stone-900">
        {yen(plan.totalCost.expected)}
        <span className="ml-1 text-xs font-normal text-stone-500">
          {yen(plan.totalCost.low)}–{yen(plan.totalCost.high)}
        </span>
      </p>
      {planMeta.expectedIncomeJpy > 0 && (
        <p className="text-xs text-emerald-700">+ about {yen(planMeta.expectedIncomeJpy)} expected from sales</p>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs text-stone-500">
        Effort <Effort score={plan.effortScore} />
      </div>
      <p className="mt-2 text-xs text-stone-600">{actionSummary(planMeta)}</p>
      {excluded && <p className="mt-2 text-xs text-rose-700">{planMeta.excludedReason}</p>}
      <p className={`mt-auto pt-3 text-xs font-medium ${selected ? "text-teal-800" : "text-stone-400"}`}>
        {selected ? "Showing below ✓" : "Show this plan"}
      </p>
    </button>
  );
}

function EvidencePanel({
  rec,
  item,
  source,
  action,
  reasons,
}: {
  rec: ItemRec;
  item: ItemMeta;
  source: RecommendMeta["evidenceSource"];
  action: ItemAction;
  reasons: string[];
}) {
  const ev = rec.evidence[0];
  return (
    <details className="group mt-3 rounded-xl border border-stone-200 bg-stone-50/70 open:bg-white">
      <summary className="cursor-pointer select-none list-none px-4 py-2.5 text-sm font-medium text-teal-800 hover:text-teal-900">
        <span className="mr-1 inline-block transition group-open:rotate-90">›</span> Why this recommendation?
      </summary>
      <div className="space-y-4 px-4 pb-4 text-sm">
        <ul className="list-disc space-y-1 pl-5 text-stone-700">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="text-stone-500">
              <tr>
                <th className="py-1 pr-3 font-medium">Option</th>
                <th className="py-1 pr-3 font-medium">Expected cost</th>
                <th className="py-1 pr-3 font-medium">Effort</th>
                <th className="py-1 font-medium">Before deadline?</th>
              </tr>
            </thead>
            <tbody>
              {item.options.map((o) => (
                <tr key={o.action} className={`border-t border-stone-100 ${o.action === action ? "font-semibold text-stone-900" : "text-stone-600"}`}>
                  <td className="py-1.5 pr-3">{ACTIONS[o.action].label}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{o.expectedCostJpy < 0 ? `+${yen(-o.expectedCostJpy)} net` : yen(o.expectedCostJpy)}</td>
                  <td className="py-1.5 pr-3">
                    <Effort score={o.effort} />
                  </td>
                  <td className="py-1.5">{o.feasible ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-stone-500">Resale factors: {item.resaleFactors.join(" · ")}</p>
        </div>

        {ev ? (
          <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
              Official source · {source === "neo4j" ? "retrieved from Neo4j" : "local data package (Neo4j not connected)"}
            </p>
            <p className="mt-1 font-medium text-stone-900">{ev.documentTitle}</p>
            <blockquote className="mt-1.5 border-l-2 border-teal-400 pl-3 text-stone-700">{ev.excerpt}</blockquote>
            {item.disposal.instructions && <p className="mt-2 text-stone-700">{item.disposal.instructions}</p>}
            <p className="mt-2 text-xs text-stone-500">
              <a href={ev.sourceUrl} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline underline-offset-2">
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
            No Meguro rule matched this item, so no fee is shown. {item.disposal.instructions}
          </p>
        )}
      </div>
    </details>
  );
}

function ItemCard({
  index,
  rec,
  item,
  source,
  action,
  reasons,
}: {
  index: number;
  rec: ItemRec;
  item: ItemMeta;
  source: RecommendMeta["evidenceSource"];
  action: ItemAction;
  reasons: string[];
}) {
  const d = item.disposal;
  const [mercari, jimoty] = rec.marketplaceSearchUrls;
  return (
    <li className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-semibold text-white">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-semibold text-stone-900">{item.name}</h4>
            <ActionChip action={action} />
          </div>
          <p className="mt-1 text-sm text-stone-600">{reasons[0]}</p>
        </div>
      </div>

      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-lg bg-stone-50 p-3">
          <dt className="text-xs font-medium text-stone-500">Meguro route</dt>
          <dd className="mt-0.5 text-stone-900">
            {d.kind === "bulky_fee" && rec.disposalCostJpy != null ? (
              <>
                Bulky-waste pickup <span className="font-semibold">{yen(rec.disposalCostJpy)}</span>
                {d.stickers && <span className="block text-xs text-stone-500">Stickers: {d.stickers}</span>}
                {d.measuredCm != null && (
                  <span className="block text-xs text-stone-500">
                    {d.sizeBandLabel} ({d.measureLabel} {d.measuredCm} cm)
                  </span>
                )}
              </>
            ) : d.kind === "not_accepted" ? (
              <>Not bulky waste — appliance recycling</>
            ) : (
              <>Not on the online list — phone to confirm</>
            )}
          </dd>
        </div>
        <div className="rounded-lg bg-stone-50 p-3">
          <dt className="text-xs font-medium text-stone-500">Resale estimate</dt>
          <dd className="mt-0.5 text-stone-900">
            {rec.resaleValue.expected > 0 ? (
              <>
                <span className="font-semibold">
                  {yen(rec.resaleValue.low)}–{yen(rec.resaleValue.high)}
                </span>
                <span className="block text-xs text-stone-500">
                  Sell: {rec.sellLikelihood} · Give away: {rec.giveawayLikelihood}
                </span>
              </>
            ) : (
              <>
                Little resale value
                <span className="block text-xs text-stone-500">Give away: {rec.giveawayLikelihood}</span>
              </>
            )}
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {mercari && (
          <a href={mercari} target="_blank" rel="noreferrer" className="rounded-lg border border-stone-300 px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50">
            Check prices on Mercari ↗
          </a>
        )}
        {jimoty && (
          <a href={jimoty} target="_blank" rel="noreferrer" className="rounded-lg border border-stone-300 px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50">
            Jimoty listings ↗
          </a>
        )}
        {d.booking && (
          <a href={d.booking.url} target="_blank" rel="noreferrer" className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 font-medium text-teal-800 hover:bg-teal-100">
            {d.booking.label}
            {d.booking.phone ? ` · ${d.booking.phone}` : ""} ↗
          </a>
        )}
      </div>

      <EvidencePanel rec={rec} item={item} source={source} action={action} reasons={reasons} />
    </li>
  );
}

export function RecommendationView({ request, result, meta }: Props) {
  const [selectedId, setSelectedId] = useState(result.recommendedPlanId);
  const recommendedPlan = result.plans.find((p) => p.id === result.recommendedPlanId)!;
  const selected = result.plans.find((p) => p.id === selectedId) ?? recommendedPlan;
  const selectedMeta = meta.plans.find((p) => p.id === selected.id)!;
  const isRecommended = selected.id === recommendedPlan.id;
  const orderedPlans = [...result.plans].sort((a, b) => {
    const ma = meta.plans.find((p) => p.id === a.id)!;
    const mb = meta.plans.find((p) => p.id === b.id)!;
    if (ma.recommended !== mb.recommended) return ma.recommended ? -1 : 1;
    if (a.validBeforeDeadline !== b.validBeforeDeadline) return a.validBeforeDeadline ? -1 : 1;
    return ma.score - mb.score;
  });

  return (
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
      {meta.notice && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{meta.notice}</p>}
      {meta.warnings.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {meta.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {/* Recommended plan */}
      <div className="rounded-3xl bg-stone-900 p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-xs font-semibold uppercase tracking-wide ${isRecommended ? "text-teal-300" : "text-amber-300"}`}>
            {isRecommended ? "Recommended plan" : "Alternative plan"}
          </p>
          {!isRecommended && (
            <button
              type="button"
              onClick={() => setSelectedId(recommendedPlan.id)}
              className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white hover:bg-white/20"
            >
              Back to recommended: {recommendedPlan.title}
            </button>
          )}
        </div>
        <h3 className="mt-1 text-2xl font-semibold tracking-tight">{selected.title}</h3>
        <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
          <div>
            <p className="text-xs text-stone-400">Expected cost</p>
            <p className="text-3xl font-semibold tabular-nums">{yen(selected.totalCost.expected)}</p>
            <p className="text-xs text-stone-400">
              range {yen(selected.totalCost.low)}–{yen(selected.totalCost.high)}
            </p>
          </div>
          {selectedMeta.expectedIncomeJpy > 0 && (
            <div>
              <p className="text-xs text-stone-400">Expected from sales</p>
              <p className="text-xl font-semibold tabular-nums text-emerald-300">+{yen(selectedMeta.expectedIncomeJpy)}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-stone-400">Effort</p>
            <p className="mt-1">
              <span className="inline-flex gap-1">
                {[1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className={`size-2.5 rounded-full ${i <= selected.effortScore ? "bg-white" : "bg-white/20"}`} />
                ))}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-400">Deadline</p>
            <p className={`text-sm font-medium ${selected.validBeforeDeadline ? "text-teal-300" : "text-rose-300"}`}>
              {selected.validBeforeDeadline ? "Fits before the deadline" : "Misses the deadline"}
            </p>
          </div>
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-stone-300">{selected.explanation}</p>
        <ol className="mt-5 space-y-2">
          {selected.steps.map((step, i) => (
            <li key={step} className="flex gap-3 rounded-xl bg-white/5 px-3 py-2.5 text-sm text-stone-100">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-500 text-xs font-semibold text-stone-900">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      {/* Comparison */}
      <section aria-labelledby="compare-heading">
        <h3 id="compare-heading" className="mb-3 text-sm font-semibold text-stone-900">
          Compare plans
        </h3>
        <p className="-mt-2 mb-3 text-xs text-stone-500">Select a plan to see what it means for each item.</p>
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
        <details className="mt-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-stone-800">
            Moving everything: {yen(result.moveEstimate.low)}–{yen(result.moveEstimate.high)} (expected {yen(result.moveEstimate.expected)}) — assumptions
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
            {meta.moveAssumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      </section>

      {/* Items */}
      <section aria-labelledby="items-heading">
        <h3 id="items-heading" className="mb-3 text-sm font-semibold text-stone-900">
          What to do with each item
          <span className="ml-2 font-normal text-stone-500">in “{selected.title}”</span>
        </h3>
        <ol className="space-y-3">
          {result.itemRecommendations.map((rec, i) => {
            const item = meta.items.find((m) => m.itemId === rec.itemId)!;
            return (
              <ItemCard
                key={rec.itemId}
                index={i}
                rec={rec}
                item={item}
                source={meta.evidenceSource}
                action={selectedMeta.actions[rec.itemId] ?? rec.recommendedAction}
                reasons={selectedMeta.itemReasons[rec.itemId] ?? rec.reasons}
              />
            );
          })}
        </ol>
        <p className="mt-4 text-xs leading-relaxed text-stone-500">
          Fees and booking steps come from Meguro&apos;s official sources shown in each panel. Resale ranges, giveaway chances
          and moving costs are transparent estimates — use the marketplace links and mover quotes to confirm. Nothing is
          booked, listed or paid for you.
        </p>
      </section>
    </div>
  );
}
