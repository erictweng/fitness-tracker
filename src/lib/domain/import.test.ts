import { describe, expect, it } from "vitest";
import { cellDate, dayTotals, mealFromLabel, planImport, readFile, rowId, type Cell, type Choices, type Existing, type FoodWithId, type Sheet } from "./import";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const HEAD = ["Date", "Meal", "Food", "Portion", "Status", "Calories", "Protein (g)", "Fat (g)", "Carbs (g)", "Entry ID", "Notes", "Source"];
const food = (date: Cell, name: string, over: Partial<Record<"meal" | "status" | "kcal" | "p" | "f" | "c" | "id" | "notes" | "portion", Cell>> = {}): Cell[] => {
  const o = { meal: "Lunch", status: "Consumed", kcal: 100, p: 10, f: null, c: null, id: null, notes: null, portion: null, ...over };
  return [date, o.meal, name, o.portion, o.status, o.kcal, o.p, o.f, o.c, o.id, o.notes, null];
};
const log = (...rows: Cell[][]): Sheet => ({ sheet: "Food log", data: [HEAD, ...rows] });
const read = (...sheets: Sheet[]) => readFile(sheets, "2026-12-29", "lb");

describe("cells", () => {
  it("reads dates however the sheet stores them", () => {
    expect(cellDate(day("2026-09-08"))).toBe("2026-09-08");
    expect(cellDate(46273)).toBe("2026-09-08"); // Excel's day number
    expect(cellDate("2026-09-08")).toBe("2026-09-08");
    expect(cellDate("10/9/2026")).toBe("2026-10-09");
    for (const bad of [null, "", "Total", "2026-02-30", "13/40/2026", 12, true]) expect(cellDate(bad), String(bad)).toBeNull();
  });
  it("finds the meal in the words people use, and says when it can't", () => {
    for (const [label, meal] of [
      ["Lunch", "lunch"], ["Lunch (~2 p.m.)", "lunch"], ["Late lunch", "lunch"], ["Lunch drink", "lunch"], ["Linner", "lunch"],
      ["Breakfast / snack", "breakfast"], ["First meal", "breakfast"], ["Morning snack", "snack"], ["Drink", "snack"], ["Pre-workout snack", "snack"],
      ["Birthday dinner", "dinner"], ["Evening", "dinner"], ["Evening snack", "snack"], ["Meal", null], ["No meal", null],
    ] as const) expect(mealFromLabel(label), label).toBe(meal);
  });
});

describe("readFile", () => {
  it("keeps unknown macros unknown, joins portion and notes, and leaves out what wasn't eaten", () => {
    const f = read(log(
      food(day("2026-09-08"), "Rice bowl", { kcal: 510, p: 31.5, f: 12.4, c: 62, id: "a-1", portion: "1 bowl", notes: "No beans" }),
      food(46274, "Bar", { p: null, kcal: "1,150" }),
      food(day("2026-09-09"), "Soup", { status: "Planned" }),
      food(day("2026-09-09"), "Tea", { kcal: null }),
      food(day("2027-01-02"), "Cake"),
      food(null, "Mystery"),
      food(day("2026-09-09"), "Typo", { kcal: 99999 }),
      food(day("2026-09-09"), "Water", { kcal: 0, status: null }),
      Array(12).fill(null),
    ));
    expect(f.foods).toHaveLength(3);
    expect(f.foods[0]).toMatchObject({ key: "id:a-1", date: "2026-09-08", meal: "lunch", name: "Rice bowl", kcal: 510, protein_g: 31.5, fat_g: 12.4, carbs_g: 62, notes: "1 bowl. No beans", shortened: false });
    expect(f.foods[1]).toMatchObject({ date: "2026-09-09", kcal: 1150, protein_g: null, fat_g: null, carbs_g: null, notes: null });
    expect(f.foods[2]).toMatchObject({ name: "Water", kcal: 0 });
    expect(f.leftOut.map((r) => `${r.name}: ${r.why}`)).toEqual(["Soup: Planned", "Tea: No calories", "Cake: After today", "Mystery: No date", "Typo: Number out of range"]);
  });
  it("keeps the same food eaten twice in a day, with a key that stays the same next time", () => {
    const sheet = log(food(day("2026-09-08"), "Bar"), food(day("2026-09-08"), "Bar"), food(day("2026-09-08"), "Bar", { id: "x" }), food(day("2026-09-08"), "Bar", { id: "x" }));
    const keys = read(sheet).foods.map((f) => f.key);
    expect(new Set(keys).size).toBe(4);
    expect(read(sheet).foods.map((f) => f.key)).toEqual(keys);
  });
  it("shortens long names and notes without cutting an emoji in half", () => {
    const [f] = read(log(food(day("2026-09-08"), "x".repeat(78) + "🍕🍕", { notes: "n".repeat(400) }))).foods;
    expect(f.name).toBe("x".repeat(78) + "…");
    expect(f.notes).toHaveLength(280);
    expect(f.shortened).toBe(true);
  });
  it("finds tables below a title, weights in lb or kg, incomplete days and the goal", () => {
    const f = read(
      { sheet: "Summary", data: [["My tracker"], [], ["Metric", "Consumed", "Target low", "Target high"], ["Calories", 900, 2300, 2300], ["Protein (g)", 80, 140, 140]] },
      { sheet: "Check-ins", data: [["Date reported", "Weight (lb)", "Notes"], [day("2026-09-07"), 181.5, "start"], [day("2026-09-08"), null, "gym"], [day("2026-09-09"), 5000, ""], [day("2026-09-07"), 182, "again"]] },
      { sheet: "Days", data: [["Coverage"], ["Date", "Override (optional)", "Status used"], [day("2026-09-08"), null, "Tracked"], [day("2026-09-09"), "Partial", "Partial"], [day("2026-09-10"), null, "Untracked"]] },
    );
    expect(f.weights).toEqual([{ key: "weight:2026-09-07", date: "2026-09-07", kg: 82.55 }]);
    expect(f.leftOut).toEqual([{ date: "2026-09-09", name: "Weight 5000", why: "Number out of range" }]);
    expect(f.incomplete).toEqual({ "2026-09-09": "Partial", "2026-09-10": "Untracked" });
    expect(f.goal).toEqual({ kcal: 2300, protein_g: 140 });
    expect(read({ sheet: "W", data: [["Date", "Weight (kg)"], [day("2026-09-07"), 77]] }).weights[0].kg).toBe(77);
    expect(read({ sheet: "Other", data: [["Name", "Phone"], ["A", 1]] })).toEqual({ foods: [], weights: [], leftOut: [], incomplete: {}, goal: null });
  });
});

describe("planImport", () => {
  const NONE: Existing = { entries: [], weighDays: [], goal: null, goalFrom: null };
  const PICK: Choices = { incomplete: false, appDays: false, meals: {}, goal: "app" };
  const file = {
    ...read(
      log(food(day("2026-09-08"), "A", { id: "1" }), food(day("2026-09-08"), "B", { id: "2", meal: "Meal" }), food(day("2026-09-09"), "C", { id: "3" }), food(day("2026-09-10"), "D", { id: "4" })),
      { sheet: "W", data: [["Date", "Weight"], [day("2026-09-07"), 170], [day("2026-09-09"), 171]] },
      { sheet: "Days", data: [["Date", "Status"], [day("2026-09-09"), "Partial"]] },
    ),
    goal: { kcal: 2300, protein_g: 140 },
  };
  const foods: FoodWithId[] = file.foods.map((f, i) => ({ ...f, id: `id-${i + 1}` }));
  const names = (l: { name: string }[]) => l.map((f) => f.name).join("");

  it("adds complete days, asks about an unclear meal, and starts the goal on the first day", () => {
    const p = planImport(file, foods, NONE, "2026-12-29", PICK);
    expect(names(p.foods)).toBe("ABD");
    expect(p.askMeal).toEqual([{ label: "Meal", count: 1 }]);
    expect(names(p.incomplete)).toBe("C");
    expect(p.goals).toEqual([{ kcal: 2300, protein_g: 140, effective_from: "2026-09-07" }]);
    expect(p.askGoal).toBeNull();
    const chosen = planImport(file, foods, NONE, "2026-12-29", { ...PICK, incomplete: true, meals: { Meal: "dinner" } });
    expect(names(chosen.foods)).toBe("ABCD");
    expect(names(chosen.incomplete)).toBe("C"); // still listed, so it can be taken back
    expect(chosen.foods[1].meal).toBe("dinner");
  });
  it("adds nothing twice, keeps the app's own days and weights, and leaves deleted rows deleted", () => {
    const have: Existing = {
      entries: [{ id: "id-1", log_date: "2026-09-08", deleted: true }, { id: "own", log_date: "2026-09-10", deleted: false }, { id: "own2", log_date: "2026-09-08", deleted: true }],
      weighDays: ["2026-09-07"], goal: { kcal: 2300, protein_g: 140 }, goalFrom: "2026-09-01",
    };
    const p = planImport(file, foods, have, "2026-12-29", PICK);
    expect(names(p.foods)).toBe("B");
    expect([p.already, names(p.appDays), p.weighedAlready, p.weights.length]).toEqual([1, "D", 1, 1]);
    expect(p.goals).toEqual([]);
    expect(names(planImport(file, foods, have, "2026-12-29", { ...PICK, appDays: true }).foods)).toBe("BD");
  });
  it("keeps the app's goal unless the file's is chosen", () => {
    const have: Existing = { ...NONE, goal: { kcal: 1900, protein_g: 160 }, goalFrom: "2026-11-16" };
    const p = planImport(file, foods, have, "2026-12-29", PICK);
    expect(p.askGoal).toEqual({ app: { kcal: 1900, protein_g: 160 }, file: { kcal: 2300, protein_g: 140 } });
    expect(p.goals.map((g) => g.effective_from)).toEqual(["2026-09-07"]);
    expect(planImport(file, foods, have, "2026-12-29", { ...PICK, goal: "file" }).goals.map((g) => g.effective_from)).toEqual(["2026-09-07", "2026-12-29"]);
  });
  it("adds up each day", () => {
    expect(dayTotals(foods)).toEqual([{ date: "2026-09-08", count: 2, kcal: 200 }, { date: "2026-09-09", count: 1, kcal: 100 }, { date: "2026-09-10", count: 1, kcal: 100 }]);
  });
});

it("gives a row the same id every time, and a different one for someone else", async () => {
  const a = await rowId("user-1", "id:a-1");
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(await rowId("user-1", "id:a-1")).toBe(a);
  expect(await rowId("user-2", "id:a-1")).not.toBe(a);
});
