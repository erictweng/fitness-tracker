/** Round axis values (1, 2, 2.5 or 5 × 10ⁿ apart) that cover min…max in at most `steps` steps. */
export function niceTicks(min: number, max: number, steps = 3): number[] {
  if (max - min < 0.01) { min -= 0.5; max += 0.5; } // the same value every day still needs a scale
  const span = max - min;
  const mag = 10 ** Math.floor(Math.log10(span / steps));
  for (const m of [1, 2, 2.5, 5, 10, 20]) {
    const step = m * mag;
    const lo = Math.floor(min / step + 1e-9), hi = Math.ceil(max / step - 1e-9);
    if (hi - lo <= steps) return Array.from({ length: Math.max(hi - lo, 1) + 1 }, (_, i) => Number(((lo + i) * step).toFixed(6)));
  }
  return [min, max];
}
