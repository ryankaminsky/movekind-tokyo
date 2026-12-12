import type { Dimensions, Measure } from "./types.ts";

export type Measurements = Record<Exclude<Measure, "any">, number> & { any: number };

/** All the measurements a band can be defined on, from one item's W × D × H. */
export function measurements({ widthCm, depthCm, heightCm }: Dimensions): Measurements {
  const sides = [widthCm, depthCm, heightCm].map((v) => (Number.isFinite(v) && v > 0 ? v : 0)).sort((a, b) => b - a);
  return {
    any: 1,
    width: widthCm,
    height: heightCm,
    longestSide: sides[0],
    twoLongestSum: sides[0] + sides[1],
    widthPlusHeight: (Number.isFinite(widthCm) ? widthCm : 0) + (Number.isFinite(heightCm) ? heightCm : 0),
  };
}

export const MEASURE_LABELS: Record<Measure, string> = {
  any: "any size",
  width: "width",
  height: "height / thickness",
  longestSide: "longest side",
  twoLongestSum: "sum of the two longest sides",
  widthPlusHeight: "width + height",
};
