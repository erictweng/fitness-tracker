import { addDays } from "./day";
import { sevenDayAverage, type WeighIn } from "./weight";

export type DayEntry = { log_date: string; kcal: number; protein_g: number | null; fat_g?: number | null; carbs_g?: number | null };
export type TargetRow = { effective_from: string; kcal: number; protein_g: number };

export type HistoryDay = {
  date: string;
  /** null = nothing logged that day (a gap, not a zero). */
  kcal: number | null;
  /** Known protein only; null when no entry that day has a number. */
  protein: number | null;
  targetKcal: number | null;
  targetProtein: number | null;
  weightKg: number | null;
  avgKg: number | null;
};

/** The target in effect on `date`: latest effective_from on or before it. */
export function targetOn(targets: TargetRow[], date: string): TargetRow | null {
  let best: TargetRow | null = null;
  for (const t of targets) if (t.effective_from <= date && (!best || t.effective_from >= best.effective_from)) best = t;
  return best;
}

export function historyDays(o: {
  from: string;
  to: string;
  entries: DayEntry[];
  targets: TargetRow[];
  weighIns: WeighIn[];
}): HistoryDay[] {
  const byDay = new Map<string, { kcal: number; protein: number; known: number }>();
  for (const e of o.entries) {
    const d = byDay.get(e.log_date) ?? { kcal: 0, protein: 0, known: 0 };
    d.kcal += Number(e.kcal);
    if (e.protein_g !== null) {
      d.protein += Number(e.protein_g);
      d.known += 1;
    }
    byDay.set(e.log_date, d);
  }
  const weights = new Map(o.weighIns.map((w) => [w.log_date, Number(w.weight_kg)]));
  const out: HistoryDay[] = [];
  for (let date = o.from; date <= o.to; date = addDays(date, 1)) {
    const d = byDay.get(date);
    const t = targetOn(o.targets, date);
    out.push({
      date,
      kcal: d ? Math.round(d.kcal) : null,
      protein: d && d.known > 0 ? Math.round(d.protein * 10) / 10 : null,
      targetKcal: t?.kcal ?? null,
      targetProtein: t?.protein_g ?? null,
      weightKg: weights.get(date) ?? null,
      avgKg: sevenDayAverage(o.weighIns, date),
    });
  }
  return out;
}
