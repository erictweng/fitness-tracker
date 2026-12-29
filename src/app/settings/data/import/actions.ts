"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIsoDate, MEALS } from "@/lib/domain/day";
import { MACRO_MAX, NOTES_MAX } from "@/lib/domain/entries";
import { MAX_ROWS, NAME_MAX, type Existing } from "@/lib/domain/import";
import { existingFor } from "@/lib/import-data";
import { latestDayFor, todayFor } from "@/lib/profile";
import { requireUser } from "@/lib/session";

const DATE = z.string().refine(isIsoDate);
const grams = z.number().min(0).max(MACRO_MAX.protein_g).nullable();
const ROWS = z.object({
  foods: z.array(z.object({
    id: z.uuid(), date: DATE, meal: z.enum(MEALS), name: z.string().max(NAME_MAX), notes: z.string().max(NOTES_MAX).nullable(),
    kcal: z.number().min(0).max(MACRO_MAX.kcal), protein_g: grams, fat_g: grams, carbs_g: grams,
  })).max(MAX_ROWS),
  weights: z.array(z.object({ id: z.uuid(), date: DATE, kg: z.number().min(30).max(230) })).max(MAX_ROWS),
  goals: z.array(z.object({ effective_from: DATE, kcal: z.number().int().min(800).max(8000), protein_g: z.number().int().min(0).max(500) })).max(2),
});
export type ImportRows = z.input<typeof ROWS>;
const FILE = z.object({ from: DATE, to: DATE, ids: z.array(z.uuid()).max(2 * MAX_ROWS) });

/** Who the review was made for, and on which day. After midnight, or with another account signed in, it no longer fits. */
export type MadeFor = { userId: string; today: string };
/** `again`: this review can't be saved any more, so the file has to be chosen again. */
type No = { ok: false; message: string; again?: true };
const OUT_OF_DATE: No = { ok: false, message: "This page is out of date. Nothing was imported. Reload it and choose the file again.", again: true };

/** What the app already has of the file, so the review can leave it alone. */
export async function whatsThere(madeFor: MadeFor, raw: z.input<typeof FILE>): Promise<{ ok: true; have: Existing } | No> {
  const { supabase, profile } = await requireUser(), today = todayFor(profile), file = FILE.safeParse(raw);
  if (!file.success) return { ok: false, message: "Bad request." };
  if (madeFor.userId !== profile.user_id || madeFor.today !== today) return OUT_OF_DATE;
  return { ok: true, have: await existingFor(supabase, file.data, today) };
}

/** Saves the reviewed rows: exactly those, or none. `stamp` is what the log looked like when they were reviewed. */
export async function runImport(id: string, madeFor: MadeFor, stamp: string, raw: ImportRows): Promise<{ ok: true; foods: number; weights: number; goals: number } | No> {
  const { supabase, profile } = await requireUser();
  if (madeFor.userId !== profile.user_id || madeFor.today !== todayFor(profile)) return OUT_OF_DATE;
  const rows = ROWS.safeParse(raw), latest = latestDayFor(profile);
  if (!rows.success || !z.uuid().safeParse(id).success || [...rows.data.foods, ...rows.data.weights].some((r) => r.date > latest)) {
    return { ok: false, message: "Something in this file can't be saved. Nothing was imported." };
  }
  const { foods, weights, goals } = rows.data;
  const seen = new Map<string, number>();
  const { data, error } = await supabase.rpc("import_log", {
    p_id: id,
    p_seen: String(stamp),
    p_foods: foods.map(({ date, ...f }) => {
      const n = seen.get(date) ?? 0;
      seen.set(date, n + 1);
      // The file has no times. A second apart from noon keeps its order within the day.
      return { ...f, log_date: date, logged_at: new Date(Date.parse(`${date}T12:00:00Z`) + n * 1000).toISOString() };
    }),
    p_weights: weights.map((w) => ({ id: w.id, log_date: w.date, weight_kg: w.kg })),
    p_goals: goals,
  });
  if (error) {
    if (error.message === "changed_since_review") {
      return { ok: false, message: "Your log changed while you were checking the file, so this wasn't imported. Choose the file again.", again: true };
    }
    console.error("import_log failed", error.code);
    return { ok: false, message: "Couldn't import. Nothing was saved. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, ...(data as { foods: number; weights: number; goals: number }) };
}

/** Takes out what one import added, except anything changed since. */
export async function undoImport(id: string): Promise<{ ok: true; removed: number; kept: number } | { ok: false; message: string }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("undo_import", { p_id: id });
  if (error) {
    console.error("undo_import failed", error.code);
    return { ok: false, message: "Couldn't undo. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, ...(data as { removed: number; kept: number }) };
}
