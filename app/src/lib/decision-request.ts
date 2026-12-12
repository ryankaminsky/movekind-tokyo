import { decisionRequestSchema, type DecisionRequest, type DetectedInventory } from "@/lib/contracts";
import { destinationLabel, TOKYO_WARDS } from "@/lib/tokyo-wards";

export type OriginWard = DecisionRequest["originWard"];
export type Priority = DecisionRequest["priority"];

/** Form values are kept as strings while editing; buildDecisionRequest parses and validates them. */
export type AccessForm = { floor: string; hasElevator: boolean; carryDistanceMeters: string };

export type MoveDetailsForm = {
  originWard: OriginWard;
  destinationWard: string;
  moveOutDeadline: string;
  moveDate: string;
  originAccess: AccessForm;
  destinationAccess: AccessForm;
  priority: Priority;
};

export const ORIGIN_WARDS: { slug: OriginWard; name: string; ready: boolean }[] = [
  { slug: "meguro", name: "Meguro", ready: true },
  { slug: "shibuya", name: "Shibuya", ready: false },
  { slug: "minato", name: "Minato", ready: false },
];

export const PRIORITIES: { value: Priority; label: string; hint: string }[] = [
  { value: "save_money", label: "Save money", hint: "Lowest total cost, even if it takes more effort" },
  { value: "balanced", label: "Balanced", hint: "A sensible mix of cost and effort" },
  { value: "minimize_effort", label: "Minimize effort", hint: "Fewest steps, even if it costs more" },
];

/** Local calendar date as YYYY-MM-DD (the contract's date format). */
export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function defaultMoveDetails(today: Date): MoveDetailsForm {
  return {
    originWard: "meguro",
    destinationWard: "",
    moveOutDeadline: isoDate(addDays(today, 14)),
    moveDate: "",
    originAccess: { floor: "1", hasElevator: false, carryDistanceMeters: "10" },
    destinationAccess: { floor: "1", hasElevator: false, carryDistanceMeters: "10" },
    priority: "balanced",
  };
}

export type FormErrors = Partial<Record<string, string>>;

export type BuildResult = { ok: true; request: DecisionRequest } | { ok: false; errors: FormErrors };

function parseAccess(prefix: string, access: AccessForm, errors: FormErrors) {
  const floor = Number(access.floor);
  if (access.floor.trim() === "" || !Number.isInteger(floor) || floor < 0 || floor > 60) {
    errors[`${prefix}.floor`] = "Enter a floor from 0 to 60 (0 = ground / 1F entrance level).";
  }
  const carry = Number(access.carryDistanceMeters);
  if (access.carryDistanceMeters.trim() === "" || !Number.isFinite(carry) || carry < 0 || carry > 500) {
    errors[`${prefix}.carryDistanceMeters`] = "Enter a distance from 0 to 500 m.";
  }
  return { floor, hasElevator: access.hasElevator, carryDistanceMeters: carry };
}

/** Turn the reviewed inventory plus the form into the frozen DecisionRequest contract. */
export function buildDecisionRequest(inventory: DetectedInventory, form: MoveDetailsForm, today: Date): BuildResult {
  const errors: FormErrors = {};
  const todayIso = isoDate(today);

  if (!TOKYO_WARDS.some((w) => w.slug === form.destinationWard)) {
    errors.destinationWard = "Choose where you are moving to.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.moveOutDeadline)) {
    errors.moveOutDeadline = "Choose your move-out deadline.";
  } else if (form.moveOutDeadline < todayIso) {
    errors.moveOutDeadline = "The deadline can't be in the past.";
  }
  if (form.moveDate) {
    if (form.moveDate < todayIso) errors.moveDate = "The move date can't be in the past.";
    else if (form.moveOutDeadline && form.moveDate > form.moveOutDeadline)
      errors.moveDate = "The move date must be on or before the move-out deadline.";
  }
  const originAccess = parseAccess("originAccess", form.originAccess, errors);
  const destinationAccess = parseAccess("destinationAccess", form.destinationAccess, errors);

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const parsed = decisionRequestSchema.safeParse({
    schemaVersion: "1.0",
    inventory,
    originWard: form.originWard,
    destination: destinationLabel(form.destinationWard),
    moveOutDeadline: form.moveOutDeadline,
    ...(form.moveDate ? { moveDate: form.moveDate } : {}),
    originAccess,
    destinationAccess,
    priority: form.priority,
  });
  if (!parsed.success) {
    return { ok: false, errors: { form: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") } };
  }
  return { ok: true, request: parsed.data };
}

/** Whole days from today until the deadline (0 = today). */
export function daysUntil(dateIso: string, today: Date): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}
