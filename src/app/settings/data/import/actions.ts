"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIsoDate, MEALS } from "@/lib/domain/day";
import { MACRO_MAX, NOTES_MAX } from "@/lib/domain/entries";
import { MAX_ROWS, NAME_MAX, rowId, type Existing } from "@/lib/domain/import";
import { existingBetween } from "@/lib/import-data";
import { latestDayFor, todayFor } from "@/lib/profile";
import { requireUser } from "@/lib/session";

const DATE = z.string().refine(isIsoDate);
const KEY = z.string().min(1).max(220);
const grams = z.number().min(0).max(MACRO_MAX.protein_g).nullable();
const ROWS = z.object({
  foods: z.array(z.object({
    key: KEY, date: DATE, meal: z.enum(MEALS), name: z.string().max(NAME_MAX), notes: z.string().max(NOTES_MAX).nullable(),
    kcal: z.number().min(0).max(MACRO_MAX.kcal), protein_g: grams, fat_g: grams, carbs_g: grams,
  })).max(MAX_ROWS),
  weights: z.array(z.object({ key: KEY, date: DATE, kg: z.number().min(30).max(230) })).max(MAX_ROWS),
  goals: z.array(z.object({ effective_from: DATE, kcal: z.number().int().min(800).max(8000), protein_g: z.number().int().min(0).max(500) })).max(2),
});
export type ImportRows = z.input<typeof ROWS>;
export type ImportResult = { ok: true; foods: number; weights: number; goals: number } | { ok: false; message: string };

/** What the app already has on the file's days, so the review can leave it alone. */
export async function whatsThere(from: string, to: string): Promise<{ ok: true; have: Existing } | { ok: false; message: string }> {
  const { supabase, profile } = await requireUser();
  if (!isIsoDate(from) || !isIsoDate(to)) return { ok: false, message: "Bad request." };
  return { ok: true, have: await existingBetween(supabase, from, to, todayFor(profile)) };
}

/** Saves the reviewed rows: all of them or none. */
export async function runImport(id: string, raw: ImportRows): Promise<ImportResult> {
  const { supabase, profile } = await requireUser();
  const rows = ROWS.safeParse(raw), latest = latestDayFor(profile);
  if (!rows.success || !z.uuid().safeParse(id).success || [...rows.data.foods, ...rows.data.weights].some((r) => r.date > latest)) {
    return { ok: false, message: "Something in this file can't be saved. Nothing was imported." };
  }
  const { foods, weights, goals } = rows.data;
  const seen = new Map<string, number>();
  const { data, error } = await supabase.rpc("import_log", {
    p_id: id,
    p_foods: await Promise.all(foods.map(async ({ key, date, ...f }) => {
      const n = seen.get(date) ?? 0;
      seen.set(date, n + 1);
      // The file has no times. A second apart from noon keeps its order within the day.
      return { ...f, id: await rowId(profile.user_id, key), log_date: date, logged_at: new Date(Date.parse(`${date}T12:00:00Z`) + n * 1000).toISOString() };
    })),
    p_weights: await Promise.all(weights.map(async (w) => ({ id: await rowId(profile.user_id, w.key), log_date: w.date, weight_kg: w.kg }))),
    p_goals: goals,
  });
  if (error) {
    if (error.message === "nothing_new") return { ok: false, message: "Everything in this file is already in the app." };
    console.error("import_log failed", error.code);
    return { ok: false, message: "Couldn't import. Nothing was saved. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, ...(data as { foods: number; weights: number; goals: number }) };
}

export type UndoResult = { ok: true; removed: number; kept: number } | { ok: false; message: string };

/** Takes out what one import added, except anything changed since. */
export async function undoImport(id: string): Promise<UndoResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("undo_import", { p_id: id });
  if (error) {
    console.error("undo_import failed", error.code);
    return { ok: false, message: "Couldn't undo. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, ...(data as { removed: number; kept: number }) };
}
