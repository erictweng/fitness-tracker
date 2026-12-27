import { addDays } from "./day";
import { targetOn, type DayEntry, type TargetRow } from "./history";

export const HEATMAP_WEEKS = 13;

export type HeatMetric = "kcal" | "protein" | "workouts";

/** 0 = nothing recorded; 1–4 = light to strong; "over" = above the calorie target; "plain" = logged, but no target to compare with. */
export type HeatLevel = 0 | 1 | 2 | 3 | 4 | "over" | "plain";

export type HeatDay = {
  date: string;
  /** null = nothing logged (a gap, not a zero). */
  kcal: number | null;
  /** Known protein only; null when no entry that day has a protein number. */
  protein: number | null;
  /** Entries that day with protein left blank. */
  proteinUnknown: number;
  targetKcal: number | null;
  targetProtein: number | null;
  workouts: number;
  minutes: number;
};

export type WorkoutRow = { log_date: string; minutes: number };

/** 0 = Sunday … 6 = Saturday. */
export function weekday(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** First day of the grid: the Sunday that puts `today` in the last of `weeks` columns. */
export function heatmapStart(today: string, weeks = HEATMAP_WEEKS): string {
  return addDays(today, -weekday(today) - 7 * (weeks - 1));
}

/** One row per day, oldest first, from the grid's first Sunday through today. */
export function heatmapDays(o: {
  from: string;
  to: string;
  entries: DayEntry[];
  targets: TargetRow[];
  workouts: WorkoutRow[];
}): HeatDay[] {
  const food = new Map<string, { kcal: number; protein: number; known: number; unknown: number }>();
  for (const e of o.entries) {
    const d = food.get(e.log_date) ?? { kcal: 0, protein: 0, known: 0, unknown: 0 };
    d.kcal += e.kcal;
    if (e.protein_g === null) d.unknown += 1;
    else {
      d.protein += e.protein_g;
      d.known += 1;
    }
    food.set(e.log_date, d);
  }
  const moved = new Map<string, { count: number; minutes: number }>();
  for (const w of o.workouts) {
    const d = moved.get(w.log_date) ?? { count: 0, minutes: 0 };
    d.count += 1;
    d.minutes += w.minutes;
    moved.set(w.log_date, d);
  }
  const out: HeatDay[] = [];
  for (let date = o.from; date <= o.to; date = addDays(date, 1)) {
    const f = food.get(date);
    const w = moved.get(date);
    const t = targetOn(o.targets, date);
    out.push({
      date,
      kcal: f ? Math.round(f.kcal) : null,
      protein: f && f.known > 0 ? Math.round(f.protein * 10) / 10 : null,
      proteinUnknown: f?.unknown ?? 0,
      targetKcal: t?.kcal ?? null,
      targetProtein: t?.protein_g ?? null,
      workouts: w?.count ?? 0,
      minutes: w?.minutes ?? 0,
    });
  }
  return out;
}

function step(v: number, cuts: [number, number, number]): 1 | 2 | 3 | 4 {
  return v >= cuts[2] ? 4 : v >= cuts[1] ? 3 : v >= cuts[0] ? 2 : 1;
}

/**
 * Calories: stronger = closer to the target from below; above it is "over", as in the bar chart.
 * Protein: stronger = more of the target, full at 100%. Workouts: stronger = more minutes.
 */
export function heatLevel(d: HeatDay, metric: HeatMetric): HeatLevel {
  if (metric === "workouts") return d.workouts === 0 ? 0 : step(d.minutes, [20, 40, 60]);
  const v = metric === "kcal" ? d.kcal : d.protein;
  const target = metric === "kcal" ? d.targetKcal : d.targetProtein;
  if (v === null) return 0;
  if (!target) return "plain";
  if (metric === "protein") return step(v / target, [0.5, 0.75, 1]);
  return v > target ? "over" : step(v / target, [0.5, 0.75, 0.9]);
}

/** The day in words, for the detail line and screen readers. */
export function heatText(d: HeatDay, metric: HeatMetric): string {
  const n = (v: number) => v.toLocaleString("en-US");
  if (metric === "workouts") {
    if (d.workouts === 0) return "No workout";
    return `${n(d.minutes)} min · ${d.workouts} ${d.workouts === 1 ? "workout" : "workouts"}`;
  }
  if (d.kcal === null) return "Nothing logged";
  if (metric === "kcal") {
    if (d.targetKcal === null) return `${n(d.kcal)} kcal · no target set`;
    const diff = d.kcal - d.targetKcal;
    const rel = diff === 0 ? "on target" : `${n(Math.abs(diff))} ${diff > 0 ? "over" : "under"}`;
    return `${n(d.kcal)} of ${n(d.targetKcal)} kcal · ${rel}`;
  }
  if (d.protein === null) return "Protein not entered";
  const unknown = d.proteinUnknown > 0 ? ` + ${d.proteinUnknown} unknown` : "";
  if (!d.targetProtein) return `${n(d.protein)}g${unknown} · no target set`;
  return `${n(d.protein)}g${unknown} of ${n(d.targetProtein)}g · ${Math.floor((d.protein / d.targetProtein) * 100)}%`;
}
