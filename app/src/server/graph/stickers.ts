/**
 * Fewest stickers that add up exactly to the fee, e.g. 2,100 → "7 × ¥300". Pure arithmetic on the
 * ward's published denominations; returns null if the fee cannot be made exactly.
 */
export function stickerCombination(feeJpy: number, denominations: number[]): string | null {
  if (denominations.length === 0 || feeJpy <= 0) return null;
  const sorted = [...denominations].sort((a, b) => b - a);
  let best: number[] | null = null;

  function search(index: number, remaining: number, counts: number[]) {
    if (remaining === 0) {
      if (!best || sum(counts) < sum(best)) best = [...counts];
      return;
    }
    if (index >= sorted.length) return;
    for (let n = Math.floor(remaining / sorted[index]); n >= 0; n--) {
      counts[index] = n;
      search(index + 1, remaining - n * sorted[index], counts);
    }
    counts[index] = 0;
  }
  search(0, feeJpy, sorted.map(() => 0));

  const found = best as number[] | null;
  if (!found) return null;
  return sorted
    .map((value, i) => (found[i] ? `${found[i]} × ¥${value}` : null))
    .filter(Boolean)
    .join(" + ");
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
