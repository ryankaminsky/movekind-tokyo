"use client";

import {
  CATEGORY_SUGGESTIONS,
  CONDITIONS,
  DIMENSION_LABELS,
  itemErrors,
  type DimensionKey,
  type EditableField,
  type InventoryItem,
} from "@/lib/inventory";

type Props = {
  item: InventoryItem;
  index: number;
  canRemove: boolean;
  onFieldChange: (id: string, field: EditableField, value: string) => void;
  onDimensionChange: (id: string, key: DimensionKey, value: number) => void;
  onRemove: (id: string) => void;
};

const inputClass =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm outline-none transition placeholder:text-stone-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 aria-invalid:border-rose-400 aria-invalid:ring-rose-400/20";

export function InventoryCard({
  item,
  index,
  canRemove,
  onFieldChange,
  onDimensionChange,
  onRemove,
}: Props) {
  const errors = itemErrors(item);
  const fieldId = (name: string) => `${item.id}-${name}`;
  const assumed = item.dimensions.assumed;

  return (
    <li className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:shadow-md sm:p-6">
      <div className="mb-5 flex items-start gap-4">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white"
          aria-hidden
        >
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <label htmlFor={fieldId("name")} className="sr-only">
            Item {index + 1} name
          </label>
          <input
            id={fieldId("name")}
            value={item.name}
            placeholder="Item name, e.g. Bookshelf"
            onChange={(e) => onFieldChange(item.id, "name", e.target.value)}
            aria-invalid={Boolean(errors.name)}
            className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-lg font-semibold text-stone-900 outline-none transition placeholder:font-normal placeholder:text-stone-400 hover:border-stone-200 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 aria-invalid:border-rose-400"
          />
          {errors.name ? (
            <p className="mt-1 px-1 text-xs text-rose-600">{errors.name}</p>
          ) : (
            <p className="mt-1 px-1 text-xs text-stone-500">
              {item.confidence < 1
                ? `Detected with ${Math.round(item.confidence * 100)}% confidence`
                : "Added by you"}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          disabled={!canRemove}
          title={canRemove ? "Remove item" : "At least one item is required"}
          className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-stone-500"
        >
          Remove<span className="sr-only"> item {index + 1}</span>
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={fieldId("category")} className="mb-1.5 block text-xs font-medium text-stone-600">
            Category
          </label>
          <input
            id={fieldId("category")}
            list={fieldId("category-options")}
            value={item.category}
            onChange={(e) => onFieldChange(item.id, "category", e.target.value)}
            aria-invalid={Boolean(errors.category)}
            className={inputClass}
          />
          <datalist id={fieldId("category-options")}>
            {CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {errors.category && <p className="mt-1 text-xs text-rose-600">{errors.category}</p>}
        </div>
        <div>
          <label htmlFor={fieldId("condition")} className="mb-1.5 block text-xs font-medium text-stone-600">
            Condition
          </label>
          <select
            id={fieldId("condition")}
            value={item.condition}
            onChange={(e) => onFieldChange(item.id, "condition", e.target.value)}
            className={`${inputClass} capitalize`}
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {c === "unknown" ? "Not sure" : c[0].toUpperCase() + c.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="mt-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <legend className="text-xs font-medium text-stone-600">Dimensions (cm)</legend>
          {assumed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-300">
              <span aria-hidden>≈</span> Assumed — please measure
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
              <span aria-hidden>✓</span> Confirmed by you
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {(Object.keys(DIMENSION_LABELS) as DimensionKey[]).map((key) => (
            <div key={key}>
              <label htmlFor={fieldId(key)} className="mb-1 block text-[11px] uppercase tracking-wide text-stone-500">
                {DIMENSION_LABELS[key]}
              </label>
              <div className="relative">
                <input
                  id={fieldId(key)}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={item.dimensions[key] || ""}
                  onChange={(e) => onDimensionChange(item.id, key, Number(e.target.value) || 0)}
                  aria-invalid={Boolean(errors[key])}
                  className={`${inputClass} pr-9 tabular-nums ${assumed ? "border-dashed border-amber-400 bg-amber-50/40 italic text-stone-600" : ""}`}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-stone-400">
                  cm
                </span>
              </div>
            </div>
          ))}
        </div>
        {(errors.widthCm || errors.depthCm || errors.heightCm) && (
          <p className="mt-1.5 text-xs text-rose-600">Enter a size above 0 cm for each dimension.</p>
        )}
      </fieldset>

      {item.notes && <p className="mt-4 text-sm text-stone-500">{item.notes}</p>}
    </li>
  );
}
