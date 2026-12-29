import { addDays, isIsoDate, MEALS, type Meal } from "./day";
import { MACRO_MAX, NOTES_MAX, type Macros } from "./entries";
import { lbToKg, round1, type WeightUnit } from "./units";

/**
 * Reading a food log out of an Excel file. Works on what the file reader returns, so nothing here opens a file.
 * Columns are found by their headings, wherever the table starts; docs/IMPORT.md lists the headings.
 */
export type Cell = string | number | boolean | Date | null;
export type Sheet = { sheet: string; data: Cell[][] };

export type ImportFood = Macros & {
  /** The same row always has the same key, wherever it sits in the file, so importing again adds only what's new. */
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
  /** More tabs with foods or weights. Only the first of each is read: the others may repeat it. */
  otherTabs: string[];
};

export const MAX_ROWS = 5000;
export const NAME_MAX = 80;

/** The whole heading has to fit. With another unit it's another thing: "Energy (kJ)" isn't calories, and "Energy" alone doesn't say. */
const COLUMNS = {
  date: /^(log )?date( (reported|eaten|measured|weighed))?$/,
  food: /^(food|food name|name|item)( \(.*\))?$/,
  meal: /^meal( \(.*\))?$/,
  kcal: /^((calories|kcal)( \((k?cals?|calories)\))?|energy \((k?cals?|calories)\))$/,
  protein: /^protein( \((g|grams?)\))?$/,
  fat: /^(total )?fat( \((g|grams?)\))?$/,
  carbs: /^(total )?(carbs?|carbohydrates?)( \((g|grams?)\))?$/,
  portion: /^(portion|serving|serving size|amount|quantity)( \(.*\))?$/,
  status: /^(day )?status( used)?( \(.*\))?$/,
  id: /^entry id$/,
  notes: /^(notes?|comments?)( \(.*\))?$/,
  weight: /^(body ?)?weight( \((kgs?|lbs?)\))?$/,
  metric: /^metric$/,
  target: /^(target|goal)( low)?$/,
} as const;
type Column = keyof typeof COLUMNS;
/** Where two headings fit, the plain one counts: "Date reported" next to "Date" isn't the day, and "Name" next to "Food" can be a person. */
const PLAIN: Partial<Record<Column, string>> = { date: "date", food: "food" };
type Table = { at: Partial<Record<Column, number>>; unit: string; rows: Cell[][]; tab: string };

const text = (c: Cell | undefined) => (c === null || c === undefined || c instanceof Date ? "" : String(c).replace(/\s+/g, " ").trim());
const heading = (c: Cell | undefined) => text(c).toLowerCase().replace(/ ?\( ?/g, " (").replace(/ \)/g, ")");

/** The first table in each tab with all of these headings and something under them. Tables may start a few rows down. */
function findTables(sheets: Sheet[], need: Column[], without: Column[] = []): Table[] {
  return sheets.flatMap(({ sheet: tab, data }) => {
    for (const [i, row] of data.slice(0, 15).entries()) {
      const at: Table["at"] = {};
      let unit = "";
      row.forEach((cell, c) => {
        const h = heading(cell);
        for (const k of Object.keys(COLUMNS) as Column[]) {
          if (!COLUMNS[k].test(h) || (at[k] !== undefined && (h !== PLAIN[k] || heading(row[at[k]!]) === h))) continue;
          at[k] = c;
          if (k === "weight") unit = /\((kg|lb)/.exec(h)?.[1] ?? "";
        }
      });
      if (!need.every((k) => at[k] !== undefined) || without.some((k) => at[k] !== undefined)) continue;
      const rows = data.slice(i + 1);
      return rows.some((r) => need.slice(1).some((k) => text(r[at[k]!]))) ? [{ at, unit, rows, tab }] : [];
    }
    return [];
  });
}

/** A date cell, a date stored as Excel's day number, or typed as 2026-09-08 or 9/8/2026, with or without a time. A time alone is a day in 1899. */
export function cellDate(c: Cell | undefined): string | null {
  let iso = "";
  if (c instanceof Date) iso = Number.isNaN(c.getTime()) ? "" : c.toISOString().slice(0, 10);
  else if (typeof c === "number") iso = c >= 1 && c < 80000 ? addDays("1899-12-30", Math.floor(c)) : "";
  else {
    const [, day = "", us] = /^(\d{4}-\d{2}-\d{2}|(\d{1,2}\/\d{1,2}\/\d{4}))([T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?( ?[ap]m)?(z|[+-]\d{2}:?\d{2})?)?$/i.exec(text(c)) ?? [], [m, d, y] = us?.split("/") ?? [];
    iso = us ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : day;
  }
  return isIsoDate(iso) && iso >= "2000-01-01" ? iso : null;
}

/**
 * A number with one decimal, as the database keeps it, or null for blank: blank is unknown, never 0. NaN for anything
 * that can't be read for sure. "1,520" is a thousand; "75,5" could be 75.5 or a typo.
 */
function cellNumber(c: Cell | undefined): number | null {
  if (typeof c === "number") return round1(c);
  if (c instanceof Date) return NaN;
  const s = text(c);
  if (s === "") return null;
  return /^\d+(\.\d+)?$|^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? round1(Number(s.replace(/,/g, ""))) : NaN;
}

/** "Lunch (around 1)" → lunch, "Birthday snack" → snack. Null when the word doesn't say which meal. */
export function mealFromLabel(label: string): Meal | null {
  const s = label.toLowerCase();
  if (/breakfast|first meal/.test(s)) return "breakfast";
  if (/snack|dessert|workout/.test(s) || (/drink/.test(s) && !/lunch|dinner/.test(s))) return "snack";
  if (/lunch|linner|dim sum|brunch/.test(s)) return "lunch";
  if (/dinner|supper|evening|late meal/.test(s)) return "dinner";
  return MEALS.find((m) => s === m) ?? null;
}

// Never through the middle of an emoji: the database refuses half a character.
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…` : s);
const tooBig = (m: Macros) => (Object.keys(MACRO_MAX) as (keyof Macros)[]).some((k) => m[k] !== null && (m[k]! < 0 || m[k]! > MACRO_MAX[k]));

/** Everything the file holds that this app can keep. `latest` is the last day that can be logged to. */
export function readFile(sheets: Sheet[], latest: string, unit: WeightUnit): ParsedFile {
  const out: ParsedFile = { foods: [], weights: [], leftOut: [], incomplete: {}, goal: null, otherTabs: [] };
  const count = (all: string[]) => all.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());

  const [log, ...others] = findTables(sheets, ["date", "food", "kcal"]);
  const ids = count((log?.rows ?? []).map((row) => (log.at.id === undefined ? "" : text(row[log.at.id]))));
  // The same food twice in a day is real. Rows that are the same in everything are told apart by a number.
  const same = new Map<string, number>();
  for (const row of log?.rows ?? []) {
    const cell = (k: Column) => (log.at[k] === undefined ? null : row[log.at[k]!]);
    const date = cellDate(cell("date")), food = text(cell("food")), status = text(cell("status"));
    if (!food && cellNumber(cell("kcal")) === null) continue;
    const skip = (why: string) => out.leftOut.push({ date, name: cut(food || "No name", NAME_MAX), why });
    const kcal = cellNumber(cell("kcal"));
    if (!date) { skip("No date"); continue; }
    if (status && !/^(consumed|eaten|logged|done|yes)$/i.test(status)) { skip(status); continue; }
    if (kcal === null) { skip("No calories"); continue; }
    if (date > latest) { skip("After today"); continue; }
    const macros: Macros = { kcal, protein_g: cellNumber(cell("protein")), fat_g: cellNumber(cell("fat")), carbs_g: cellNumber(cell("carbs")) };
    if (Object.values(macros).some(Number.isNaN)) { skip("Number not clear"); continue; }
    if (tooBig(macros)) { skip("Number out of range"); continue; }
    const label = text(cell("meal")) || "No meal", notes = [text(cell("portion")), text(cell("notes"))].filter(Boolean).join(". ");
    const id = text(cell("id")), content = JSON.stringify([date, label, food, notes, macros.kcal, macros.protein_g, macros.fat_g, macros.carbs_g]);
    if (id && ids.get(id)! > 1) { skip("Entry ID used twice"); continue; }
    if (!id) same.set(content, (same.get(content) ?? 0) + 1);
    out.foods.push({
      ...macros,
      key: id ? JSON.stringify(["id", id]) : JSON.stringify(["row", content, same.get(content)]),
      date,
      label,
      meal: mealFromLabel(label),
      name: cut(food, NAME_MAX),
      notes: cut(notes, NOTES_MAX) || null,
      shortened: food.length > NAME_MAX || notes.length > NOTES_MAX,
    });
  }

  const [weighed, ...otherWeights] = findTables(sheets, ["date", "weight"], ["food"]);
  out.otherTabs = [...others, ...otherWeights].map((t) => t.tab);
  const byDay = new Map<string, ImportWeight & { name: string }>();
  for (const row of weighed?.rows ?? []) {
    const date = cellDate(row[weighed.at.date!]), raw = row[weighed.at.weight!], v = typeof raw === "number" ? raw : cellNumber(raw);
    if (v === null) continue;
    const name = `Weight ${text(raw)}`, kg = Math.round(((weighed.unit || unit) === "lb" ? lbToKg(v) : v) * 100) / 100;
    const why = !date ? "No date" : Number.isNaN(v) ? "Number not clear" : date > latest ? "After today" : kg < 30 || kg > 230 ? "Number out of range" : null;
    if (why) { out.leftOut.push({ date, name, why }); continue; }
    const earlier = byDay.get(date!); // weighed twice in a day: the later row counts
    if (earlier) out.leftOut.push({ date, name: earlier.name, why: "Weighed again that day" });
    byDay.set(date!, { key: JSON.stringify(["weight", date]), date: date!, kg, name });
  }
  out.weights = [...byDay.values()].map(({ key, date, kg }) => ({ key, date, kg }));

  const [days] = findTables(sheets, ["date", "status"], ["food", "weight"]);
  for (const row of days?.rows ?? []) {
    const date = cellDate(row[days.at.date!]), status = text(row[days.at.status!]);
    if (date && /partial|untracked|incomplete|cheat|missing|excluded/i.test(status)) out.incomplete[date] = status;
  }

  const [goals] = findTables(sheets, ["metric", "target"]);
  const goal = (k: "kcal" | "protein") => {
    const row = goals?.rows.find((r) => COLUMNS[k].test(heading(r[goals.at.metric!])));
    const v = row ? cellNumber(row[goals.at.target!]) : null;
    return v === null || Number.isNaN(v) ? null : Math.round(v);
  };
  const kcal = goal("kcal"), protein_g = goal("protein");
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

/** What the app already has on the file's days, and the file's own rows wherever they are now. Deleted rows count: what someone deleted stays deleted. */
export type Existing = {
  /** What the whole log looked like. Saving checks that it still does. */
  stamp: string;
  entries: { id: string; log_date: string; deleted: boolean }[];
  weighIns: { id: string; log_date: string }[];
  /** The goal in effect today, and the first day any goal covers. */
  goal: Goal | null;
  goalFrom: string | null;
};
export type Choices = { incomplete: boolean; appDays: boolean; meals: Record<string, Meal>; goal: "app" | "file" };
export type FoodWithId = ImportFood & { id: string };
export type WeightWithId = ImportWeight & { id: string };

export type Plan = {
  foods: FoodWithId[];
  weights: WeightWithId[];
  /** Meal words we can't place, with how many foods use each. */
  askMeal: { label: string; count: number }[];
  already: number;
  weighedAlready: number;
  /** Held back unless chosen: on days the file calls incomplete, and on days that already have the app's own food. A food can be in both. */
  incomplete: FoodWithId[];
  appDays: FoodWithId[];
  /** The file's goal, from these days on. */
  goals: (Goal & { effective_from: string })[];
  /** Both goals, when they differ and one has to win from today on. */
  askGoal: { app: Goal; file: Goal } | null;
};

/** What pressing Import will do, given the file, what the app has and what was chosen on the screen. */
export function planImport(file: ParsedFile, foods: FoodWithId[], weights: WeightWithId[], have: Existing, today: string, pick: Choices): Plan {
  const fromFile = new Set(foods.map((f) => f.id)), there = new Set([...have.entries, ...have.weighIns].map((r) => r.id));
  // Days with food that didn't come from this file: adding the file's version as well could count a meal twice.
  const own = new Set(have.entries.filter((e) => !e.deleted && !fromFile.has(e.id)).map((e) => e.log_date));
  const plan: Plan = { foods: [], weights: [], askMeal: [], already: 0, weighedAlready: 0, incomplete: [], appDays: [], goals: [], askGoal: null };
  const ask = new Map<string, number>();
  for (const f of foods) {
    if (there.has(f.id)) {
      plan.already += 1;
      continue;
    }
    const held = [own.has(f.date) && "appDays", file.incomplete[f.date] && "incomplete"].filter((x) => x === "appDays" || x === "incomplete");
    for (const why of held) plan[why].push(f);
    if (held.some((why) => !pick[why])) continue;
    if (!f.meal) ask.set(f.label, (ask.get(f.label) ?? 0) + 1);
    plan.foods.push({ ...f, meal: f.meal ?? pick.meals[f.label] ?? null });
  }
  plan.askMeal = [...ask].map(([label, count]) => ({ label, count }));
  const weighed = new Set(have.weighIns.map((w) => w.log_date));
  plan.weights = weights.filter((w) => !weighed.has(w.date) && !there.has(w.id));
  plan.weighedAlready = weights.length - plan.weights.length;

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

/** Foods per day with the day's calories, oldest first, to check against the file. */
export function dayTotals<F extends { date: string; kcal: number }>(foods: F[]): { date: string; kcal: number; foods: F[] }[] {
  const days = new Map<string, { date: string; kcal: number; foods: F[] }>();
  for (const f of foods) {
    const d = days.get(f.date) ?? { date: f.date, kcal: 0, foods: [] };
    d.kcal += f.kcal;
    d.foods.push(f);
    days.set(f.date, d);
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
