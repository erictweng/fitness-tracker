import { addDays, isIsoDate, MEALS, type Meal } from "./day";
import { MACRO_MAX, NOTES_MAX, type Macros } from "./entries";
import { lbToKg, type WeightUnit } from "./units";

/**
 * Reading a food log out of an Excel file. Works on what the file reader returns, so nothing here opens a file.
 * Columns are found by their headings, wherever the table starts; docs/IMPORT.md lists the headings.
 */
export type Cell = string | number | boolean | Date | null;
export type Sheet = { sheet: string; data: Cell[][] };

export type ImportFood = Macros & {
  /** The same row always has the same key, so importing a file again adds only what's new. */
  key: string;
  date: string;
  /** What the file calls the meal; `meal` is null when that says nothing ("Meal"). */
  label: string;
  meal: Meal | null;
  name: string;
  notes: string | null;
  shortened: boolean;
};
export type ImportWeight = { key: string; date: string; kg: number };
export type LeftOut = { date: string | null; name: string; why: string };
export type Goal = { kcal: number; protein_g: number };
export type ParsedFile = {
  foods: ImportFood[];
  weights: ImportWeight[];
  leftOut: LeftOut[];
  /** Days the file itself marks as not complete, with its own word for it. */
  incomplete: Record<string, string>;
  goal: Goal | null;
};

export const MAX_ROWS = 5000;
export const NAME_MAX = 80;

const COLUMNS = {
  date: /^(date|day)\b/,
  food: /^(food|food name|name|item)$/,
  meal: /^meal$/,
  kcal: /^(calories|kcal|energy)$/,
  protein: /^protein$/,
  fat: /^(total )?fat$/,
  carbs: /^(total )?(carbs?|carbohydrates?)$/,
  portion: /^(portion|serving|serving size|amount|quantity)$/,
  status: /^(day )?status( used)?$/,
  id: /^(entry )?id$/,
  notes: /^(notes?|comments?)$/,
  weight: /^(body ?)?weight$/,
  metric: /^metric$/,
  target: /^(target|goal)( low)?$/,
} as const;
type Column = keyof typeof COLUMNS;
type Table = { at: Partial<Record<Column, number>>; unit: string; rows: Cell[][] };

const text = (c: Cell | undefined) => (c === null || c === undefined || c instanceof Date ? "" : String(c).replace(/\s+/g, " ").trim());

/** The first table in the file with all of these headings. Tables may start a few rows down. */
function findTable(sheets: Sheet[], need: Column[], without: Column[] = []): Table | null {
  for (const { data } of sheets) {
    for (const [i, row] of data.slice(0, 15).entries()) {
      const at: Table["at"] = {};
      let unit = "";
      row.forEach((cell, c) => {
        const full = text(cell).toLowerCase(), heading = full.replace(/\(.*\)/, "").trim();
        for (const k of Object.keys(COLUMNS) as Column[]) {
          if (at[k] !== undefined || !COLUMNS[k].test(heading)) continue;
          at[k] = c;
          if (k === "weight") unit = /\(\s*(kg|lb)/.exec(full)?.[1] ?? "";
        }
      });
      if (need.every((k) => at[k] !== undefined) && !without.some((k) => at[k] !== undefined)) return { at, unit, rows: data.slice(i + 1) };
    }
  }
  return null;
}

/** A date cell, a date stored as Excel's day number, or typed as 2026-09-08 or 9/8/2026. */
export function cellDate(c: Cell | undefined): string | null {
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? null : c.toISOString().slice(0, 10);
  if (typeof c === "number") return c >= 20000 && c < 80000 ? addDays("1899-12-30", Math.floor(c)) : null;
  const s = text(c), us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : s.slice(0, 10);
  return isIsoDate(iso) ? iso : null;
}

/** A number, or null for blank and for text that isn't one. Blank is unknown, never 0. */
function cellNumber(c: Cell | undefined): number | null {
  const s = typeof c === "number" ? c : text(c).replace(/,/g, "");
  return s === "" || !Number.isFinite(Number(s)) ? null : Number(s);
}

/** "Lunch (~2 p.m.)" → lunch, "Birthday snack" → snack. Null when the word doesn't say which meal. */
export function mealFromLabel(label: string): Meal | null {
  const s = label.toLowerCase();
  if (/breakfast|first meal/.test(s)) return "breakfast";
  if (/snack|drink|dessert|workout/.test(s) && !/lunch|dinner/.test(s)) return "snack";
  if (/lunch|linner|dim sum|brunch/.test(s)) return "lunch";
  if (/dinner|supper|evening|late meal/.test(s)) return "dinner";
  return MEALS.find((m) => s === m) ?? null;
}

// Never through the middle of an emoji: the database refuses half a character.
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…` : s);
const tooBig = (m: Macros) => (Object.keys(MACRO_MAX) as (keyof Macros)[]).some((k) => m[k] !== null && (m[k]! < 0 || m[k]! > MACRO_MAX[k]));

/** Everything the file holds that this app can keep. `latest` is the last day that can be logged to. */
export function readFile(sheets: Sheet[], latest: string, unit: WeightUnit): ParsedFile {
  const out: ParsedFile = { foods: [], weights: [], leftOut: [], incomplete: {}, goal: null };
  const seen = new Map<string, number>();
  // The same food twice in a day is real, so a repeated key gets a number instead of being dropped.
  const unique = (key: string) => {
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n === 1 ? key : `${key}#${n}`;
  };

  const log = findTable(sheets, ["date", "food", "kcal"]);
  for (const row of log?.rows ?? []) {
    const cell = (k: Column) => (log!.at[k] === undefined ? null : row[log!.at[k]!]);
    const date = cellDate(cell("date")), food = text(cell("food")), status = text(cell("status"));
    if (!food && cellNumber(cell("kcal")) === null) continue;
    const skip = (why: string) => out.leftOut.push({ date, name: cut(food || "No name", NAME_MAX), why });
    const kcal = cellNumber(cell("kcal"));
    if (!date) { skip("No date"); continue; }
    if (status && !/^(consumed|eaten|logged|done|yes)$/i.test(status)) { skip(status); continue; }
    if (kcal === null) { skip("No calories"); continue; }
    if (date > latest) { skip("After today"); continue; }
    const macros: Macros = { kcal, protein_g: cellNumber(cell("protein")), fat_g: cellNumber(cell("fat")), carbs_g: cellNumber(cell("carbs")) };
    if (tooBig(macros)) { skip("Number out of range"); continue; }
    const label = text(cell("meal")) || "No meal", notes = [text(cell("portion")), text(cell("notes"))].filter(Boolean).join(". ");
    const id = text(cell("id"));
    out.foods.push({
      ...macros,
      key: unique((id ? `id:${id}` : `row:${date}|${label}|${kcal}|${food}`).slice(0, 200)),
      date,
      label,
      meal: mealFromLabel(label),
      name: cut(food, NAME_MAX),
      notes: cut(notes, NOTES_MAX) || null,
      shortened: food.length > NAME_MAX || notes.length > NOTES_MAX,
    });
  }

  const weighed = findTable(sheets, ["date", "weight"], ["food"]);
  const byDay = new Map<string, ImportWeight>();
  for (const row of weighed?.rows ?? []) {
    const date = cellDate(row[weighed!.at.date!]), v = cellNumber(row[weighed!.at.weight!]);
    if (!date || v === null) continue;
    const kg = Math.round(((weighed!.unit || unit) === "lb" ? lbToKg(v) : v) * 100) / 100;
    if (date > latest || kg < 30 || kg > 230) out.leftOut.push({ date, name: `Weight ${v}`, why: date > latest ? "After today" : "Number out of range" });
    else byDay.set(date, { key: `weight:${date}`, date, kg }); // weighed twice in a day: the later row counts
  }
  out.weights = [...byDay.values()];

  const days = findTable(sheets, ["date", "status"], ["food", "weight"]);
  for (const row of days?.rows ?? []) {
    const date = cellDate(row[days!.at.date!]), status = text(row[days!.at.status!]);
    if (date && /partial|untracked|incomplete|cheat|missing|excluded/i.test(status)) out.incomplete[date] = status;
  }

  const goals = findTable(sheets, ["metric", "target"]);
  const goal = (name: RegExp) => {
    const row = goals?.rows.find((r) => name.test(text(r[goals.at.metric!]).toLowerCase()));
    const v = row ? cellNumber(row[goals!.at.target!]) : null;
    return v === null ? null : Math.round(v);
  };
  const kcal = goal(/^(calories|kcal)/), protein_g = goal(/^protein/);
  if (kcal !== null && kcal >= 800 && kcal <= 8000 && protein_g !== null && protein_g >= 0 && protein_g <= 500) out.goal = { kcal, protein_g };
  return out;
}

/** Same person, same row → same id, so a second import of a row can't add it twice. */
export async function rowId(userId: string, key: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}|${key}`))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x80; // version 8: made from a hash
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/** What the app already has on the file's days. Deleted rows count: what someone deleted stays deleted. */
export type Existing = {
  entries: { id: string; log_date: string; deleted: boolean }[];
  weighDays: string[];
  /** The goal in effect today, and the first day any goal covers. */
  goal: Goal | null;
  goalFrom: string | null;
};
export type Choices = { incomplete: boolean; appDays: boolean; meals: Record<string, Meal>; goal: "app" | "file" };
export type FoodWithId = ImportFood & { id: string };

export type Plan = {
  foods: FoodWithId[];
  weights: ImportWeight[];
  /** Meal words we can't place, with how many foods use each. */
  askMeal: { label: string; count: number }[];
  already: number;
  weighedAlready: number;
  /** Held back unless chosen: on days the file calls incomplete, and on days that already have the app's own food. */
  incomplete: FoodWithId[];
  appDays: FoodWithId[];
  /** The file's goal, from these days on. */
  goals: (Goal & { effective_from: string })[];
  /** Both goals, when they differ and one has to win from today on. */
  askGoal: { app: Goal; file: Goal } | null;
};

/** What pressing Import will do, given the file, what the app has and what was chosen on the screen. */
export function planImport(file: ParsedFile, foods: FoodWithId[], have: Existing, today: string, pick: Choices): Plan {
  const fromFile = new Set(foods.map((f) => f.id)), there = new Set(have.entries.map((e) => e.id));
  // Days with food that didn't come from this file: adding the file's version as well could count a meal twice.
  const own = new Set(have.entries.filter((e) => !e.deleted && !fromFile.has(e.id)).map((e) => e.log_date));
  const plan: Plan = { foods: [], weights: [], askMeal: [], already: 0, weighedAlready: 0, incomplete: [], appDays: [], goals: [], askGoal: null };
  const ask = new Map<string, number>();
  for (const f of foods) {
    if (there.has(f.id)) {
      plan.already += 1;
      continue;
    }
    const held = own.has(f.date) ? "appDays" : file.incomplete[f.date] ? "incomplete" : null;
    if (held) plan[held].push(f);
    if (held && !pick[held]) continue;
    if (!f.meal) ask.set(f.label, (ask.get(f.label) ?? 0) + 1);
    plan.foods.push({ ...f, meal: f.meal ?? pick.meals[f.label] ?? null });
  }
  plan.askMeal = [...ask].map(([label, count]) => ({ label, count }));
  const weighed = new Set(have.weighDays);
  plan.weights = file.weights.filter((w) => !weighed.has(w.date));
  plan.weighedAlready = file.weights.length - plan.weights.length;

  const goal = file.goal, first = [...plan.foods, ...plan.weights].map((r) => r.date).sort()[0];
  if (goal) {
    const same = have.goal?.kcal === goal.kcal && have.goal.protein_g === goal.protein_g;
    // Days before the app's first goal have none, so the file's fills them in.
    if (first && (!have.goalFrom || first < have.goalFrom)) plan.goals.push({ ...goal, effective_from: first });
    if (have.goal && !same) {
      plan.askGoal = { app: have.goal, file: goal };
      if (pick.goal === "file") plan.goals.push({ ...goal, effective_from: today });
    }
  }
  return plan;
}

export type DayTotal = { date: string; count: number; kcal: number };

/** Foods per day, oldest first, to check against the file. */
export function dayTotals(foods: { date: string; kcal: number }[]): DayTotal[] {
  const days = new Map<string, DayTotal>();
  for (const f of foods) {
    const d = days.get(f.date) ?? { date: f.date, count: 0, kcal: 0 };
    days.set(f.date, { date: f.date, count: d.count + 1, kcal: d.kcal + f.kcal });
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
