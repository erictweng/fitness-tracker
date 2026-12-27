import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntryRow } from "@/app/today/day-log";
import { must } from "./db";
import type { DayEntry } from "./domain/history";
import { heatmapDays, type HeatDay, type WorkoutRow } from "./domain/heatmap";
import { averageOver, type Average } from "./domain/averages";
import { addDays, monthOf } from "./domain/day";

const PAGE = 1000;
const num = (v: unknown) => (v === null ? null : Number(v));

/** Supabase returns at most 1,000 rows per request, and three months of food can pass that, so page through. */
async function loadRange(supabase: SupabaseClient, table: "entries" | "workouts", cols: string, from: string, to: string) {
  const rows: Record<string, unknown>[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(cols)
      .is("deleted_at", null)
      .gte("log_date", from)
      .lte("log_date", to)
      .order("id")
      .range(start, start + PAGE - 1);
    if (error) throw new Error(`history ${table}: ${error.code}`);
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE) return rows;
  }
}

export async function loadDayEntries(supabase: SupabaseClient, from: string, to: string): Promise<DayEntry[]> {
  const rows = await loadRange(supabase, "entries", "log_date, kcal, protein_g, fat_g, carbs_g", from, to);
  return rows.map((e) => ({
    log_date: String(e.log_date),
    kcal: Number(e.kcal),
    protein_g: num(e.protein_g),
    fat_g: num(e.fat_g),
    carbs_g: num(e.carbs_g),
  }));
}

export async function loadWorkoutMinutes(supabase: SupabaseClient, from: string, to: string): Promise<WorkoutRow[]> {
  const rows = await loadRange(supabase, "workouts", "log_date, minutes", from, to);
  return rows.map((w) => ({ log_date: String(w.log_date), minutes: Number(w.minutes) }));
}

/** One day's food, in the order it was logged. */
export async function loadDayRows(supabase: SupabaseClient, date: string): Promise<EntryRow[]> {
  const res = await supabase
    .from("entries")
    .select("id, name, meal, kcal, protein_g, fat_g, carbs_g, source, log_date, notes")
    .eq("log_date", date)
    .is("deleted_at", null)
    .order("logged_at", { ascending: true });
  return (must(res, "entries") ?? []).map((e) => ({ ...e, kcal: Number(e.kcal), protein_g: num(e.protein_g), fat_g: num(e.fat_g), carbs_g: num(e.carbs_g) })) as EntryRow[];
}

export type Trend = { month: HeatDay[]; averages: Record<7 | 30, Average> };

/**
 * The month around `date` plus 7- and 30-day averages. Averages end on `date`, or yesterday when `date`
 * is today, which is still in progress. Resolves to null on failure: it must never take the day's log down.
 */
export async function loadTrend(supabase: SupabaseClient, date: string, today: string): Promise<Trend | null> {
  const { first, last } = monthOf(date);
  const to = last < today ? last : today;
  const end = date === today ? addDays(today, -1) : date;
  const back = addDays(end, -29);
  try {
    const [entries, { data, error }] = await Promise.all([
      loadDayEntries(supabase, back < first ? back : first, to),
      supabase.from("targets").select("effective_from, kcal, protein_g").lte("effective_from", to).order("effective_from").order("created_at"),
    ]);
    if (error) throw new Error(`trend targets: ${error.code}`);
    const targets = data ?? [];
    return {
      month: heatmapDays({ from: first, to, entries, targets, workouts: [] }),
      averages: { 7: averageOver({ to: end, span: 7, entries, targets }), 30: averageOver({ to: end, span: 30, entries, targets }) },
    };
  } catch (e) {
    console.error("trend failed", e instanceof Error ? e.message : "");
    return null;
  }
}
