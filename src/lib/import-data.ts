import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "./db";
import type { Existing } from "./domain/import";
import { targetsUpTo } from "./profile";

const PAGE = 1000; // Supabase returns at most this many rows per request

/** What the log already holds between two days (deleted rows too), and the goals up to today. */
export async function existingBetween(supabase: SupabaseClient, from: string, to: string, today: string): Promise<Existing> {
  const rows = async (table: "entries" | "weigh_ins") => {
    const all: { id: string; log_date: string; deleted_at: string | null }[] = [];
    for (let at = 0; ; at += PAGE) {
      const page = must(
        await supabase.from(table).select("id, log_date, deleted_at").gte("log_date", from).lte("log_date", to).order("id").range(at, at + PAGE - 1),
        table,
      ) ?? [];
      all.push(...page);
      if (page.length < PAGE) return all;
    }
  };
  const [entries, weighIns, targets] = await Promise.all([rows("entries"), rows("weigh_ins"), targetsUpTo(supabase, today)]);
  const now = targets.at(-1);
  return {
    entries: entries.map((e) => ({ id: e.id, log_date: e.log_date, deleted: e.deleted_at !== null })),
    weighDays: weighIns.map((w) => w.log_date),
    goal: now ? { kcal: now.kcal, protein_g: now.protein_g } : null,
    goalFrom: targets[0]?.effective_from ?? null,
  };
}

export type PastImport = { id: string; at: string; foods: number; weights: number; goals: number };

/** Imports that can still be undone, newest first. */
export async function pastImports(supabase: SupabaseClient): Promise<PastImport[]> {
  const rows = must(await supabase.from("imports").select("id, created_at, entry_ids, weigh_in_ids, target_ids").order("created_at", { ascending: false }).limit(100), "imports") ?? [];
  return rows.map((r) => ({ id: r.id, at: r.created_at, foods: r.entry_ids.length, weights: r.weigh_in_ids.length, goals: r.target_ids.length }));
}
