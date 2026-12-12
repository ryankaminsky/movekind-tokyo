"use client";

import { useState } from "react";

import type { DecisionRequest, DetectedInventory } from "@/lib/contracts";
import {
  buildDecisionRequest,
  daysUntil,
  defaultMoveDetails,
  isoDate,
  ORIGIN_WARDS,
  PRIORITIES,
  type AccessForm,
  type FormErrors,
  type MoveDetailsForm as FormValues,
} from "@/lib/decision-request";
import { TOKYO_WARDS } from "@/lib/tokyo-wards";

type Props = {
  inventory: DetectedInventory;
  busy?: boolean;
  onSubmit: (request: DecisionRequest) => void;
};

const inputClass =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 aria-invalid:border-rose-400";
const labelClass = "mb-1.5 block text-xs font-medium text-stone-600";

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1 text-xs text-rose-600">{message}</p> : null;
}

function AccessFields({
  title,
  prefix,
  value,
  errors,
  onChange,
}: {
  title: string;
  prefix: "originAccess" | "destinationAccess";
  value: AccessForm;
  errors: FormErrors;
  onChange: (next: AccessForm) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
      <legend className="px-1 text-sm font-medium text-stone-800">{title}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${prefix}-floor`} className={labelClass}>
            Floor
          </label>
          <input
            id={`${prefix}-floor`}
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            value={value.floor}
            onChange={(e) => onChange({ ...value, floor: e.target.value })}
            aria-invalid={Boolean(errors[`${prefix}.floor`])}
            className={inputClass}
          />
          <FieldError message={errors[`${prefix}.floor`]} />
        </div>
        <div>
          <label htmlFor={`${prefix}-carry`} className={labelClass}>
            Carry to truck (m)
          </label>
          <input
            id={`${prefix}-carry`}
            type="number"
            inputMode="numeric"
            min={0}
            max={500}
            value={value.carryDistanceMeters}
            onChange={(e) => onChange({ ...value, carryDistanceMeters: e.target.value })}
            aria-invalid={Boolean(errors[`${prefix}.carryDistanceMeters`])}
            className={inputClass}
          />
          <FieldError message={errors[`${prefix}.carryDistanceMeters`]} />
        </div>
      </div>
      <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-stone-700">
        <input
          type="checkbox"
          checked={value.hasElevator}
          onChange={(e) => onChange({ ...value, hasElevator: e.target.checked })}
          className="size-4 rounded border-stone-300 accent-teal-700"
        />
        Elevator available
      </label>
    </fieldset>
  );
}

export function MoveDetailsForm({ inventory, busy = false, onSubmit }: Props) {
  const [today] = useState(() => new Date());
  const [values, setValues] = useState<FormValues>(() => defaultMoveDetails(today));
  const [errors, setErrors] = useState<FormErrors>({});

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
  };

  const daysLeft = /^\d{4}-\d{2}-\d{2}$/.test(values.moveOutDeadline) ? daysUntil(values.moveOutDeadline, today) : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = buildDecisionRequest(inventory, values, today);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.request);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="originWard" className={labelClass}>
            Moving out of
          </label>
          <select
            id="originWard"
            value={values.originWard}
            onChange={(e) => set("originWard", e.target.value as FormValues["originWard"])}
            className={inputClass}
          >
            {ORIGIN_WARDS.map((w) => (
              <option key={w.slug} value={w.slug} disabled={!w.ready}>
                {w.name}
                {w.ready ? "" : " — coming soon"}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-stone-500">Disposal rules are loaded for Meguro and Shibuya.</p>
        </div>
        <div>
          <label htmlFor="destinationWard" className={labelClass}>
            Moving to
          </label>
          <select
            id="destinationWard"
            value={values.destinationWard}
            onChange={(e) => set("destinationWard", e.target.value)}
            aria-invalid={Boolean(errors.destinationWard)}
            className={inputClass}
          >
            <option value="">Choose a ward…</option>
            {TOKYO_WARDS.map((w) => (
              <option key={w.slug} value={w.slug}>
                {w.name} ({w.nameJa})
              </option>
            ))}
          </select>
          <FieldError message={errors.destinationWard} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="moveOutDeadline" className={labelClass}>
            Move-out deadline
          </label>
          <input
            id="moveOutDeadline"
            type="date"
            min={isoDate(today)}
            value={values.moveOutDeadline}
            onChange={(e) => set("moveOutDeadline", e.target.value)}
            aria-invalid={Boolean(errors.moveOutDeadline)}
            className={inputClass}
          />
          <FieldError message={errors.moveOutDeadline} />
          {daysLeft !== null && daysLeft >= 0 && !errors.moveOutDeadline && (
            <p className={`mt-1 text-xs ${daysLeft < 14 ? "text-amber-700" : "text-stone-500"}`}>
              {daysLeft} day{daysLeft === 1 ? "" : "s"} left
              {daysLeft < 14 ? " — ward bulky-waste pickup can take about two weeks to book." : ""}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="moveDate" className={labelClass}>
            Move date <span className="font-normal text-stone-400">(optional)</span>
          </label>
          <input
            id="moveDate"
            type="date"
            min={isoDate(today)}
            max={values.moveOutDeadline || undefined}
            value={values.moveDate}
            onChange={(e) => set("moveDate", e.target.value)}
            aria-invalid={Boolean(errors.moveDate)}
            className={inputClass}
          />
          <FieldError message={errors.moveDate} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AccessFields
          title="Current home"
          prefix="originAccess"
          value={values.originAccess}
          errors={errors}
          onChange={(next) => set("originAccess", next)}
        />
        <AccessFields
          title="New home"
          prefix="destinationAccess"
          value={values.destinationAccess}
          errors={errors}
          onChange={(next) => set("destinationAccess", next)}
        />
      </div>

      <fieldset>
        <legend className={labelClass}>What matters most?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {PRIORITIES.map((p) => (
            <label
              key={p.value}
              className={`cursor-pointer rounded-xl border p-3 transition ${
                values.priority === p.value
                  ? "border-teal-600 bg-teal-50 ring-2 ring-teal-600/20"
                  : "border-stone-200 hover:border-stone-300"
              }`}
            >
              <input
                type="radio"
                name="priority"
                value={p.value}
                checked={values.priority === p.value}
                onChange={() => set("priority", p.value)}
                className="sr-only"
              />
              <span className="block text-sm font-semibold text-stone-900">{p.label}</span>
              <span className="mt-0.5 block text-xs text-stone-500">{p.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {errors.form && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {errors.form}
        </p>
      )}

      <div className="flex flex-col gap-3 border-t border-stone-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-stone-500">
          {inventory.items.length} item{inventory.items.length === 1 ? "" : "s"} from your reviewed inventory will be
          planned.
        </p>
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-wait disabled:bg-stone-400"
        >
          {busy ? "Working out your plan…" : "Get my move-out plan"}
        </button>
      </div>
    </form>
  );
}
