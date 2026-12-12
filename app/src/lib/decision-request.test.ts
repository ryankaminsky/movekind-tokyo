import { describe, expect, it } from "vitest";

import { decisionRequestSchema } from "@/lib/contracts";
import {
  buildDecisionRequest,
  daysUntil,
  defaultMoveDetails,
  isoDate,
  type MoveDetailsForm,
} from "@/lib/decision-request";
import { demoInventory } from "@/fixtures/demo";
import { findWard, TOKYO_WARDS, wardDistanceKm } from "@/lib/tokyo-wards";

const today = new Date(2026, 11, 12); // 12 Dec 2026, local time

function form(overrides: Partial<MoveDetailsForm> = {}): MoveDetailsForm {
  return { ...defaultMoveDetails(today), destinationWard: "setagaya", ...overrides };
}

describe("buildDecisionRequest", () => {
  it("defaults to Meguro, balanced priority and a deadline two weeks out", () => {
    const d = defaultMoveDetails(today);
    expect(d).toMatchObject({ originWard: "meguro", priority: "balanced", moveOutDeadline: "2026-12-26" });
  });

  it("produces a request that satisfies the frozen contract", () => {
    const result = buildDecisionRequest(
      demoInventory,
      form({
        moveOutDeadline: "2026-12-20",
        moveDate: "2026-12-18",
        originAccess: { floor: "3", hasElevator: true, carryDistanceMeters: "20" },
        destinationAccess: { floor: "2", hasElevator: false, carryDistanceMeters: "15" },
      }),
      today,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(decisionRequestSchema.safeParse(result.request).success).toBe(true);
    expect(result.request).toMatchObject({
      destination: "Setagaya, Tokyo",
      originAccess: { floor: 3, hasElevator: true, carryDistanceMeters: 20 },
      destinationAccess: { floor: 2, hasElevator: false, carryDistanceMeters: 15 },
      moveDate: "2026-12-18",
    });
  });

  it("omits the move date when it is left blank", () => {
    const result = buildDecisionRequest(demoInventory, form(), today);
    expect(result.ok && "moveDate" in result.request).toBe(false);
  });

  it("reports field errors instead of building an invalid request", () => {
    const result = buildDecisionRequest(
      demoInventory,
      form({
        destinationWard: "",
        moveOutDeadline: "2026-12-01",
        originAccess: { floor: "-1", hasElevator: false, carryDistanceMeters: "abc" },
      }),
      today,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      "destinationWard",
      "moveOutDeadline",
      "originAccess.carryDistanceMeters",
      "originAccess.floor",
    ]);
  });

  it("rejects a move date after the deadline", () => {
    const result = buildDecisionRequest(demoInventory, form({ moveOutDeadline: "2026-12-20", moveDate: "2026-12-22" }), today);
    expect(!result.ok && result.errors.moveDate).toMatch(/on or before/);
  });
});

describe("dates and wards", () => {
  it("formats local dates and counts days", () => {
    expect(isoDate(today)).toBe("2026-12-12");
    expect(daysUntil("2026-12-20", today)).toBe(8);
  });

  it("knows all 23 wards and rough distances", () => {
    expect(TOKYO_WARDS).toHaveLength(23);
    const km = wardDistanceKm(findWard("Meguro")!, findWard("Setagaya, Tokyo")!);
    expect(km).toBeGreaterThan(3);
    expect(km).toBeLessThan(6);
  });
});
