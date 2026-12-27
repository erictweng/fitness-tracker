import { addDays } from "./day";
import { targetOn, type DayEntry, type TargetRow } from "./history";

/** `atLeast`: every logged day has blanks, so this is only a lower bound. */
export type MacroAverage = { value: number; atLeast: boolean } | null;

export type Average = {
  span: number;
  /** Days in the span with anything logged. */
  logged: number;
  kcal: number | null;
  kcalVsTarget: number | null;
  protein: MacroAverage;
  fat: MacroAverage;
  carbs: MacroAverage;
};

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/**
 * Per-day averages over the `span` days ending on `to`. Days with nothing logged are left out, not
 * counted as zero. A macro averages the days where every entry has it; if there are none, it averages
 * what is known and says so with `atLeast`.
 */
export function averageOver(o: { to: string; span: number; entries: DayEntry[]; targets: TargetRow[] }): Average {
  const from = addDays(o.to, -(o.span - 1));
  const days = new Map<string, DayEntry[]>();
  for (const e of o.entries) {
    if (e.log_date < from || e.log_date > o.to) continue;
    days.set(e.log_date, [...(days.get(e.log_date) ?? []), e]);
  }
  const kcal = [...days].map(([date, es]) => ({ date, sum: es.reduce((s, e) => s + e.kcal, 0) }));
  const vs = kcal.flatMap(({ date, sum }) => {
    const t = targetOn(o.targets, date);
    return t ? [sum - t.kcal] : [];
  });

  const macro = (k: "protein_g" | "fat_g" | "carbs_g"): MacroAverage => {
    const sums = [...days.values()].flatMap((es) => {
      const known = es.map((e) => e[k]).filter((v): v is number => v !== null && v !== undefined);
      return known.length ? [{ sum: known.reduce((s, v) => s + v, 0), full: known.length === es.length }] : [];
    });
    if (!sums.length) return null;
    const full = sums.filter((s) => s.full);
    return { value: Math.round(mean((full.length ? full : sums).map((s) => s.sum))), atLeast: !full.length };
  };

  return {
    span: o.span,
    logged: days.size,
    kcal: kcal.length ? Math.round(mean(kcal.map((d) => d.sum))) : null,
    kcalVsTarget: vs.length ? Math.round(mean(vs)) : null,
    protein: macro("protein_g"),
    fat: macro("fat_g"),
    carbs: macro("carbs_g"),
  };
}
