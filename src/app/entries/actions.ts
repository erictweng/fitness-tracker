"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { latestDayFor, requiredMacros } from "@/lib/profile";
import { parseDayMeal, parseEntry } from "@/lib/domain/entries";
import { isUuid } from "@/lib/form";

export type EntryResult =
  | { ok: true }
  | { ok: false; errors?: Record<string, string>; message?: string; needsConfirm?: boolean };

function done(): EntryResult {
  revalidatePath("/");
  revalidatePath("/foods");
  return { ok: true };
}

export async function addEntry(form: FormData): Promise<EntryResult> {
  const { supabase, profile } = await requireUser();
  const id = String(form.get("id") ?? "");
  if (!isUuid(id)) return { ok: false, message: "Bad request." };
  const { logDate, meal, errors } = parseDayMeal(form, latestDayFor(profile));
  const parsed = parseEntry(form, requiredMacros(profile));
  if (!parsed.ok || Object.keys(errors).length) {
    return { ok: false, errors: { ...errors, ...(parsed.ok ? {} : parsed.errors) } };
  }
  if (parsed.needsConfirm && form.get("confirm") !== "1") return { ok: false, needsConfirm: true };

  let foodId: string | null = null;
  if (form.get("save_food") === "on") {
    if (!parsed.value.name) return { ok: false, errors: { name: "Name it to save it as a food." } };
    // Only once per entry id: a retried submit must not create a second food.
    const { data: existing } = await supabase.from("entries").select("food_id").eq("id", id).maybeSingle();
    if (existing) return { ok: true };
    const { data: food, error: foodErr } = await supabase
      .from("foods")
      .insert({ name: parsed.value.name, kcal: parsed.value.kcal, protein_g: parsed.value.protein_g, fat_g: parsed.value.fat_g, carbs_g: parsed.value.carbs_g })
      .select("id")
      .single();
    if (foodErr) return { ok: false, message: "Couldn't save the food." };
    foodId = food.id;
  }

  const loggedAt = String(form.get("logged_at") ?? "");
  const { error } = await supabase.from("entries").upsert(
    {
      id,
      log_date: logDate,
      meal,
      food_id: foodId,
      servings: foodId ? 1 : null,
      ...parsed.value,
      logged_at: Number.isNaN(Date.parse(loggedAt)) ? new Date().toISOString() : loggedAt,
      source: "app",
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (error) {
    console.error("addEntry failed", error.code);
    return { ok: false, message: "Couldn't save. Try again." };
  }
  return done();
}

export async function updateEntry(form: FormData): Promise<EntryResult> {
  const { supabase, profile } = await requireUser();
  const id = String(form.get("id") ?? "");
  if (!isUuid(id)) return { ok: false, message: "Bad request." };
  const { logDate, meal, errors } = parseDayMeal(form, latestDayFor(profile));
  const parsed = parseEntry(form, requiredMacros(profile));
  if (!parsed.ok || Object.keys(errors).length) {
    return { ok: false, errors: { ...errors, ...(parsed.ok ? {} : parsed.errors) } };
  }
  if (parsed.needsConfirm && form.get("confirm") !== "1") return { ok: false, needsConfirm: true };
  const { error } = await supabase
    .from("entries")
    .update({ log_date: logDate, meal, ...parsed.value, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, message: "Couldn't save. Try again." };
  return done();
}

export async function deleteEntry(id: string): Promise<EntryResult> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return { ok: false, message: "Bad request." };
  const { error } = await supabase
    .from("entries")
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, message: "Couldn't delete. Try again." };
  return done();
}

export async function restoreEntry(id: string): Promise<EntryResult> {
  const { supabase } = await requireUser();
  if (!isUuid(id)) return { ok: false, message: "Bad request." };
  const { error } = await supabase
    .from("entries")
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, message: "Couldn't undo. Try again." };
  return done();
}
