import type { DecisionRequest } from "@/lib/contracts";
import { findWard, wardDistanceKm } from "@/lib/tokyo-wards";

import { volumeM3 } from "./heuristics";

type Item = DecisionRequest["inventory"]["items"][number];
type Access = DecisionRequest["originAccess"];

/** Every constant is shown to the user as an assumption — this is an estimate, not a quote. */
export const MOVING_ASSUMPTIONS = {
  baseDispatchJpy: 15_000,
  perM3Jpy: 6_000,
  loadFactor: 1.3,
  perKmJpy: 200,
  roadFactor: 1.3,
  perStairFloorJpy: 3_000,
  freeCarryMeters: 20,
  perExtraCarryMeterJpy: 100,
  maxCarrySurchargeJpy: 5_000,
  lowFactor: 0.8,
  highFactor: 1.4,
};

export type MoveEstimate = {
  low: number;
  expected: number;
  high: number;
  distanceKm: number;
  loadedVolumeM3: number;
  assumptions: string[];
  /** Variable cost per item (volume share), used to compare moving one item vs other options. */
  perItemJpy: Record<string, number>;
};

function seasonFactor(dateIso: string): { factor: number; label: string } {
  const [, m, d] = dateIso.split("-").map(Number);
  if (m === 3 || m === 4) return { factor: 1.5, label: "March–April peak season ×1.5" };
  if (m === 12 && d >= 25) return { factor: 1.2, label: "year-end rush ×1.2" };
  return { factor: 1, label: "regular season ×1.0" };
}

function stairsFloors(a: Access): number {
  return a.hasElevator ? 0 : Math.max(0, a.floor - 1);
}

function carrySurcharge(a: Access): number {
  const A = MOVING_ASSUMPTIONS;
  return Math.min(A.maxCarrySurchargeJpy, Math.max(0, a.carryDistanceMeters - A.freeCarryMeters) * A.perExtraCarryMeterJpy);
}

const yen = (n: number) => `¥${Math.round(n).toLocaleString("en-US")}`;
const round1000 = (n: number) => Math.round(n / 1_000) * 1_000;

/** Low / expected / high cost to move the given items from the origin ward to the destination. */
export function estimateMove(request: DecisionRequest, items: Item[] = request.inventory.items): MoveEstimate {
  const A = MOVING_ASSUMPTIONS;
  if (items.length === 0) {
    return { low: 0, expected: 0, high: 0, distanceKm: 0, loadedVolumeM3: 0, assumptions: ["Nothing to move."], perItemJpy: {} };
  }
  const origin = findWard(request.originWard);
  const destination = findWard(request.destination);
  const straightKm = origin && destination ? wardDistanceKm(origin, destination) : 10;
  const roadKm = Math.max(2, straightKm * A.roadFactor);

  const rawVolume = items.reduce((sum, item) => sum + volumeM3(item), 0);
  const loaded = rawVolume * A.loadFactor;
  const volumeCost = loaded * A.perM3Jpy;
  const distanceCost = roadKm * A.perKmJpy;
  const floors = stairsFloors(request.originAccess) + stairsFloors(request.destinationAccess);
  const stairsCost = floors * A.perStairFloorJpy;
  const carryCost = carrySurcharge(request.originAccess) + carrySurcharge(request.destinationAccess);
  const season = seasonFactor(request.moveDate ?? request.moveOutDeadline);

  const expected = (A.baseDispatchJpy + volumeCost + distanceCost + stairsCost + carryCost) * season.factor;
  const perItemJpy = Object.fromEntries(
    items.map((item) => {
      const share = rawVolume > 0 ? volumeM3(item) / rawVolume : 1 / items.length;
      return [item.id, Math.round((volumeCost + stairsCost + carryCost) * share * season.factor)];
    }),
  );

  return {
    low: round1000(expected * A.lowFactor),
    expected: round1000(expected),
    high: round1000(expected * A.highFactor),
    distanceKm: Math.round(roadKm * 10) / 10,
    loadedVolumeM3: Math.round(loaded * 100) / 100,
    perItemJpy,
    assumptions: [
      `Base dispatch (small truck, two movers): ${yen(A.baseDispatchJpy)}`,
      `Volume: ${rawVolume.toFixed(2)} m³ of furniture × ${A.loadFactor} packing space = ${loaded.toFixed(2)} m³ at ${yen(A.perM3Jpy)}/m³ → ${yen(volumeCost)}`,
      origin && destination
        ? `Distance: ${origin.name} → ${destination.name} ≈ ${roadKm.toFixed(1)} km by road (straight line × ${A.roadFactor}) at ${yen(A.perKmJpy)}/km → ${yen(distanceCost)}`
        : `Distance: destination not recognised, assuming 10 km → ${yen(distanceCost)}`,
      floors > 0
        ? `Stairs: ${floors} floor${floors === 1 ? "" : "s"} without an elevator at ${yen(A.perStairFloorJpy)} each → ${yen(stairsCost)}`
        : "Stairs: none (elevator or ground floor at both ends)",
      carryCost > 0
        ? `Carry distance over ${A.freeCarryMeters} m: ${yen(carryCost)}`
        : `Carry distance: within ${A.freeCarryMeters} m at both ends`,
      `Season: ${season.label}`,
      `Range: ${Math.round(A.lowFactor * 100)}%–${Math.round(A.highFactor * 100)}% of expected; real quotes vary by company and day of week`,
    ],
  };
}
