import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayEntry } from "./domain/history";
import type { WorkoutRow } from "./domain/heatmap";

const PAGE = 1000;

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
  const rows = await loadRange(supabase, "entries", "log_date, kcal, protein_g", from, to);
  return rows.map((e) => ({
    log_date: String(e.log_date),
    kcal: Number(e.kcal),
    protein_g: e.protein_g === null ? null : Number(e.protein_g),
  }));
}

export async function loadWorkoutMinutes(supabase: SupabaseClient, from: string, to: string): Promise<WorkoutRow[]> {
  const rows = await loadRange(supabase, "workouts", "log_date, minutes", from, to);
  return rows.map((w) => ({ log_date: String(w.log_date), minutes: Number(w.minutes) }));
}
