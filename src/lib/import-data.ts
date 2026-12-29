import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { must } from "./db";
import type { Existing } from "./domain/import";
import { targetsUpTo } from "./profile";

/** What the log holds on the file's days and under the file's row ids (deleted rows too), and the goals up to today. */
export async function existingFor(supabase: SupabaseClient, file: { from: string; to: string; ids: string[] }, today: string): Promise<Existing> {
  // The stamp is taken first: a goal that changes in between makes the review out of date, never wrong.
  const seen = must(await supabase.rpc("import_seen", { p_from: file.from, p_to: file.to, p_ids: file.ids }), "import_seen") as Pick<Existing, "stamp" | "entries"> & { weigh_ins: Existing["weighIns"] };
  const targets = await targetsUpTo(supabase, today), now = targets.at(-1);
  return {
    stamp: seen.stamp,
    entries: seen.entries,
    weighIns: seen.weigh_ins,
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
