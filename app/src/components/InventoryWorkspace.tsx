"use client";

import Image from "next/image";
import { useRef, useState } from "react";

import { InventoryCard } from "@/components/InventoryCard";
import { MoveDetailsForm } from "@/components/MoveDetailsForm";
import { RecommendationView } from "@/components/RecommendationView";
import { analyzeDemoPhoto, analyzePhoto, loadDemoPhoto, type AnalyzeResult } from "@/lib/analyze";
import { cropThumbnails } from "@/lib/thumbnails";
import { getRecommendation, type Recommendation } from "@/lib/recommend-client";
import type { DecisionRequest, DetectedInventory } from "@/lib/contracts";
import {
  addItem,
  buildInventory,
  countAssumed,
  removeItem,
  updateDimension,
  updateItemField,
  type DimensionKey,
  type EditableField,
  type InventoryItem,
} from "@/lib/inventory";

type Phase = "idle" | "analyzing" | "review";

export function InventoryWorkspace() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [base, setBase] = useState<DetectedInventory | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [confirmed, setConfirmed] = useState<DetectedInventory | null>(null);
  const [request, setRequest] = useState<DecisionRequest | null>(null);
  const detailsSection = useRef<HTMLElement>(null);
  const resultsSection = useRef<HTMLElement>(null);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [source, setSource] = useState<AnalyzeResult["source"] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const listEnd = useRef<HTMLDivElement>(null);

  function choosePhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("That file isn't an image. Try a JPG, PNG or HEIC photo of your room.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setError(null);
    setPhoto(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function analyze(input: File | null, demo = false) {
    setPhase("analyzing");
    setError(null);
    setConfirmed(null);
    setRequest(null);
    setRecommendation(null);
    setPlanError(null);
    setNotice(null);
    try {
      const result = demo && input ? await analyzeDemoPhoto(input) : await analyzePhoto(input);
      setBase(result.inventory);
      setItems(result.inventory.items);
      setSource(result.source);
      setThumbnails({});
      if (input && result.boxes) {
        cropThumbnails(input, result.boxes)
          .then(setThumbnails)
          .catch(() => setThumbnails({}));
      }
      setNotice(result.notice ?? null);
      setPhase("review");
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : "We couldn't analyze that photo. Please try again.",
      );
      setPhase("idle");
    }
  }

  function edit(next: InventoryItem[]) {
    setItems(next);
    setConfirmed(null);
    setRequest(null);
    setRecommendation(null);
    setPlanError(null);
    setError(null);
  }

  async function tryDemo() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setError(null);
    try {
      const file = await loadDemoPhoto();
      setPhoto(file);
      setPreviewUrl(URL.createObjectURL(file));
      void analyze(file, true);
    } catch {
      setPhoto(null);
      setPreviewUrl(null);
      void analyze(null);
    }
  }

  function startOver() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPhoto(null);
    setPreviewUrl(null);
    setBase(null);
    setItems([]);
    setConfirmed(null);
    setRequest(null);
    setRecommendation(null);
    setPlanError(null);
    setError(null);
    setSource(null);
    setNotice(null);
    setThumbnails({});
    setPhase("idle");
  }

  async function requestPlan(next: DecisionRequest) {
    setRequest(next);
    setRecommendation(null);
    setPlanError(null);
    setPlanning(true);
    try {
      setRecommendation(await getRecommendation(next));
      requestAnimationFrame(() => resultsSection.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : "We couldn't build a plan. Please try again.");
    } finally {
      setPlanning(false);
    }
  }

  function confirmInventory() {
    if (!base) return;
    const result = buildInventory(base, items);
    if (result.success) {
      setConfirmed(result.data);
      requestAnimationFrame(() => detailsSection.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      setError(null);
    } else {
      setError("Some items need attention — check the highlighted fields.");
    }
  }

  const assumedCount = countAssumed(items);

  return (
    <div className="space-y-12">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        {/* Photo panel */}
        <section aria-labelledby="photo-heading" className="lg:sticky lg:top-8">
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="photo-heading" className="text-base font-semibold text-stone-900">
                <span className="mr-2 text-teal-700">1</span>Your room photo
              </h2>
              {phase === "review" && (
                <button
                  type="button"
                  onClick={startOver}
                  className="text-sm font-medium text-stone-500 transition hover:text-stone-900"
                >
                  Start over
                </button>
              )}
            </div>

            <div
              role="button"
              tabIndex={phase === "idle" ? 0 : -1}
              aria-label="Upload a furniture photo"
              onClick={() => phase === "idle" && fileInput.current?.click()}
              onKeyDown={(e) => {
                if (phase === "idle" && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  fileInput.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (phase === "idle") setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (phase === "idle") choosePhoto(e.dataTransfer.files[0]);
              }}
              className={`relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed text-center outline-none transition focus-visible:ring-4 focus-visible:ring-teal-600/25 ${
                dragging
                  ? "border-teal-600 bg-teal-50"
                  : previewUrl
                    ? "border-transparent"
                    : "border-stone-300 bg-stone-50 hover:border-teal-500 hover:bg-teal-50/40"
              } ${phase === "idle" ? "cursor-pointer" : ""}`}
            >
              {previewUrl ? (
                <Image src={previewUrl} alt="Selected room" fill unoptimized className="object-cover" />
              ) : phase === "idle" ? (
                <div className="px-6">
                  <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-white text-2xl shadow-sm ring-1 ring-stone-200" aria-hidden>
                    📷
                  </div>
                  <p className="font-medium text-stone-800">Drop a photo of your furniture</p>
                  <p className="mt-1 text-sm text-stone-500">or click to browse · JPG, PNG, HEIC</p>
                </div>
              ) : (
                <div className="px-6 text-sm text-stone-500">
                  <div className="mx-auto mb-2 text-3xl" aria-hidden>🛋️</div>
                  Demo living room
                </div>
              )}

              {phase === "analyzing" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stone-900/55 text-white backdrop-blur-[2px]">
                  <span className="size-8 animate-spin rounded-full border-[3px] border-white/30 border-t-white" aria-hidden />
                  <p className="text-sm font-medium" role="status">
                    {photo ? "Looking at your photo — this usually takes 10–20 seconds…" : "Finding furniture and estimating sizes…"}
                  </p>
                </div>
              )}
            </div>

            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                choosePhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {phase === "idle" && (
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void analyze(photo)}
                  disabled={!photo}
                  className="flex-1 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
                >
                  Analyze photo
                </button>
                <button
                  type="button"
                  onClick={() => void tryDemo()}
                  className="rounded-xl border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50"
                >
                  Try the demo room
                </button>
              </div>
            )}

            {photo && phase !== "idle" && (
              <p className="mt-3 truncate text-xs text-stone-500">{photo.name}</p>
            )}

            {error && phase !== "review" && (
              <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </p>
            )}
          </div>

          <p className="mt-4 px-2 text-xs leading-relaxed text-stone-500">
            Your photo stays in your browser in this demo. Sizes from a photo are estimates — a quick tape-measure
            check makes the moving and disposal quotes far more accurate.
          </p>
        </section>

        {/* Inventory panel */}
        <section aria-labelledby="inventory-heading">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="inventory-heading" className="flex items-center gap-2 text-base font-semibold text-stone-900">
                <span><span className="mr-2 text-teal-700">2</span>Review your inventory</span>
                {phase === "review" && source && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
                      source === "nebius" || source === "recorded"
                        ? "bg-teal-50 text-teal-800 ring-teal-200"
                        : "bg-stone-100 text-stone-600 ring-stone-200"
                    }`}
                  >
                    {source === "nebius"
                    ? "AI-detected from your photo"
                    : source === "recorded"
                      ? "Recorded Nebius analysis"
                      : "Demo data"}
                  </span>
                )}
              </h2>
              <p className="mt-1 text-sm text-stone-500">
                {phase === "review"
                  ? `${items.length} item${items.length === 1 ? "" : "s"} · ${
                      assumedCount === 0 ? "all sizes confirmed" : `${assumedCount} with assumed sizes`
                    }`
                  : "Every item gets a numbered card you can correct before we plan."}
              </p>
            </div>
          </div>

          {phase !== "review" ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-white/60 p-8 text-center sm:p-12">
              {phase === "analyzing" ? (
                <ul className="space-y-3" aria-hidden>
                  {[0, 1].map((i) => (
                    <li key={i} className="h-28 animate-pulse rounded-2xl bg-stone-200/70" />
                  ))}
                </ul>
              ) : (
                <>
                  <p className="font-medium text-stone-700">No items yet</p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-stone-500">
                    Upload a photo or try the demo room. We&apos;ll list each piece with its category, size and
                    condition.
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              {notice && (
                <div role="status" className="mb-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                  {notice}
                </div>
              )}
              {base && base.warnings.length > 0 && (
                <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {base.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}

              <ol className="space-y-4">
                {items.map((item, index) => (
                  <InventoryCard
                    key={item.id}
                    item={item}
                    index={index}
                    thumbnail={thumbnails[item.id]}
                    canRemove={items.length > 1}
                    onFieldChange={(id, field: EditableField, value) => edit(updateItemField(items, id, field, value))}
                    onDimensionChange={(id, key: DimensionKey, value) => edit(updateDimension(items, id, key, value))}
                    onRemove={(id) => edit(removeItem(items, id))}
                  />
                ))}
              </ol>
              <div ref={listEnd} />

              <button
                type="button"
                onClick={() => {
                  edit(addItem(items, `item-${crypto.randomUUID().slice(0, 8)}`));
                  requestAnimationFrame(() => listEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
                }}
                className="mt-4 w-full rounded-2xl border-2 border-dashed border-stone-300 px-5 py-4 text-sm font-semibold text-stone-600 transition hover:border-teal-500 hover:bg-teal-50/50 hover:text-teal-800"
              >
                + Add an item we missed
              </button>

              <div className="mt-6 flex flex-col gap-3 rounded-2xl bg-stone-900 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  {confirmed ? (
                    <p role="status">
                      <span className="font-semibold text-teal-300">Inventory confirmed.</span>{" "}
                      {confirmed.items.length} items ready for your move plan.
                    </p>
                  ) : error ? (
                    <p role="alert" className="text-rose-300">{error}</p>
                  ) : (
                    <p className="text-stone-300">
                      Looks right? Confirm to lock in{" "}
                      {assumedCount > 0 ? "— assumed sizes will be treated as estimates." : "your measured sizes."}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={confirmInventory}
                  className="shrink-0 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-stone-900 transition hover:bg-teal-50"
                >
                  {confirmed ? "Confirmed ✓" : "Confirm inventory"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {confirmed && (
        <section ref={detailsSection} aria-labelledby="details-heading" className="scroll-mt-8">
          <h2 id="details-heading" className="text-base font-semibold text-stone-900">
            <span className="mr-2 text-teal-700">3</span>Your move
          </h2>
          <p className="mb-4 mt-1 text-sm text-stone-500">
            Where you&apos;re going, when you need to be out, and how easy it is to carry things at each end.
          </p>
          <MoveDetailsForm inventory={confirmed} busy={planning} onSubmit={(next) => void requestPlan(next)} />
          {planError && (
            <p role="alert" className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {planError}
            </p>
          )}
        </section>
      )}

      {confirmed && request && recommendation && (
        <section ref={resultsSection} aria-labelledby="results-heading" className="scroll-mt-8">
          <h2 id="results-heading" className="mb-4 text-base font-semibold text-stone-900">
            <span className="mr-2 text-teal-700">4</span>Your move-out plan
          </h2>
          <RecommendationView
            key={recommendation.result.generatedAt}
            request={request}
            result={recommendation.result}
            meta={recommendation.meta}
            thumbnails={thumbnails}
          />
        </section>
      )}
    </div>
  );
}
