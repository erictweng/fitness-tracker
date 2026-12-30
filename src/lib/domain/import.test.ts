import { describe, expect, it } from "vitest";
import { cellDate, dayTotals, mealFromLabel, planImport, readFile, rowId, type Cell, type Choices, type Existing, type FoodWithId, type Sheet, type WeightWithId } from "./import";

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
    expect(cellDate("10/9/2026 12:30")).toBe("2026-10-09");
    for (const time of ["T12:30:00", " 12:30", " 8:05 PM", "T12:30:00.000Z", "T12:30:00-07:00"]) expect(cellDate(`2026-09-08${time}`), time).toBe("2026-09-08");
    for (const bad of [null, "", "Total", "2026-02-30", "13/40/2026", 12, 0.5, new Date("1899-12-31T08:30:00Z"), "1899-12-31", "12/31/1999", 36525, "2026-10-101", "2026-09-08 or so", "2026-09-08 12:30 or 2026-09-09", "10/9/2026 12:30 - 13:00", true]) expect(cellDate(bad), String(bad)).toBeNull();
  });
  it("finds the meal in the words people use, and says when it can't", () => {
    for (const [label, meal] of [
      ["Lunch", "lunch"], ["Lunch (around 1)", "lunch"], ["Late lunch", "lunch"], ["Lunch drink", "lunch"], ["Linner", "lunch"],
      ["Breakfast / snack", "breakfast"], ["First meal", "breakfast"], ["Morning snack", "snack"], ["Drink", "snack"], ["Pre-workout snack", "snack"],
      ["Birthday dinner", "dinner"], ["Evening", "dinner"], ["Evening snack", "snack"], ["After-dinner snack", "snack"], ["Meal", null], ["No meal", null],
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
    expect(f.foods[0]).toMatchObject({ key: JSON.stringify(["id", "a-1"]), date: "2026-09-08", meal: "lunch", name: "Rice bowl", kcal: 510, protein_g: 31.5, fat_g: 12.4, carbs_g: 62, notes: "1 bowl. No beans", shortened: false });
    expect(f.foods[1]).toMatchObject({ date: "2026-09-09", kcal: 1150, protein_g: null, fat_g: null, carbs_g: null, notes: null });
    expect(f.foods[2]).toMatchObject({ name: "Water", kcal: 0 });
    expect(f.leftOut.map((r) => `${r.name}: ${r.why}`)).toEqual(["Soup: Planned", "Tea: No calories", "Cake: After today", "Mystery: No date", "Typo: Number out of range"]);
  });
  it("keeps the same food eaten twice in a day, with a key that stays the same next time", () => {
    const bar = food(day("2026-09-08"), "Bar"), small = food(day("2026-09-08"), "Bar", { portion: "Half" }), soup = food(day("2026-09-08"), "Soup");
    const keys = read(log(bar, bar, small)).foods.map((f) => f.key);
    expect(new Set(keys).size).toBe(3);
    // Rows added or moved around later don't change what the others are.
    expect(read(log(soup, small, bar, bar)).foods.map((f) => f.key).slice(1).sort()).toEqual([...keys].sort());
  });
  it("leaves out rows that share an Entry ID, since either could be the real one", () => {
    const f = read(log(food(day("2026-09-08"), "A", { id: "x" }), food(day("2026-09-08"), "B", { id: "x" }), food(day("2026-09-08"), "C", { id: "y" })));
    expect(f.foods.map((r) => r.name)).toEqual(["C"]);
    expect(f.leftOut.map((r) => `${r.name}: ${r.why}`)).toEqual(["A: Entry ID used twice", "B: Entry ID used twice"]);
  });
  it("never guesses at a number", () => {
    const f = read(log(
      food(day("2026-09-08"), "Decimal comma", { p: "31,5" }), food(day("2026-09-08"), "Words", { kcal: "about 300" }), food(day("2026-09-08"), "A date", { f: day("2026-09-08") }),
      food(0.5, "A time"), food(day("2026-09-08"), "Fine", { kcal: "1,520.26", p: 31.04 }),
    ));
    expect(f.foods).toMatchObject([{ name: "Fine", kcal: 1520.3, protein_g: 31 }]);
    expect(f.leftOut.map((r) => `${r.name}: ${r.why}`)).toEqual(["Decimal comma: Number not clear", "Words: Number not clear", "A date: Number not clear", "A time: No date"]);
  });
  it("ignores columns in other units, and says which other tabs it didn't read", () => {
    const d = day("2026-09-08");
    const f = read(
      { sheet: "Mine", data: [["Day", "Date", "Food", "Energy (kJ)", "Energy (kcal)", "Protein (%)", "Protein (g)", "ID", "Entry ID (food code)"], ["Tuesday", d, "Rice", 2100, 500, 12, 15, 7, 1], ["Tuesday", d, "Fish", 1250, 300, 60, 45, 7, 1]] },
      { sheet: "Backup", data: [["Date", "Food", "Calories"], [d, "Rice", 500]] },
      { sheet: "Scale", data: [["Date", "Weight(kg)"], [d, 77]] },
      { sheet: "Old scale", data: [["Date", "Weight ( lb )"], [d, 240]] },
    );
    expect(f.foods).toMatchObject([{ name: "Rice", kcal: 500, protein_g: 15 }, { name: "Fish", kcal: 300, protein_g: 45 }]); // an ID that isn't the entry's own could repeat
    expect(f.weights[0].kg).toBe(77);
    expect(f.otherTabs).toEqual(["Backup", "Old scale"]);
    for (const h of ["Energy (kJ)", "Energy", "Calories (kJ)", "Calories left"]) expect(read({ sheet: "Mine", data: [["Date", "Food", h], [d, "Rice", 2100]] }).foods, h).toEqual([]);
  });
  it("takes the plain heading when two could fit, and no date column that means something else", () => {
    const d = day("2026-09-08"), later = day("2026-09-20");
    const one = (head: string[], row: Cell[]) => read({ sheet: "Mine", data: [head, row] }).foods.map((f) => [f.date, f.name]);
    expect(one(["Date added", "Date", "Name", "Food", "Calories"], [later, d, "Sam", "Toast", 100])).toEqual([["2026-09-08", "Toast"]]);
    expect(one(["Date reported", "Name", "Food", "Date", "Calories"], [later, "Sam", "Toast", d, 100])).toEqual([["2026-09-08", "Toast"]]);
    expect(one(["Date", "Food", "Calories", "Date", "Food"], [d, "Toast", 100, later, "Jam"])).toEqual([["2026-09-08", "Toast"]]);
    expect(one(["Date eaten", "Item", "Calories"], [d, "Toast", 100])).toEqual([["2026-09-08", "Toast"]]);
    expect(one(["Date added", "Food", "Calories"], [later, "Toast", 100])).toEqual([]);
  });
  it("keeps a log that has calories but no food names", () => {
    expect(read(log(food(day("2026-09-08"), "", { kcal: 640 }))).foods).toMatchObject([{ date: "2026-09-08", name: "", kcal: 640 }]);
  });
  it("skips a food tab with nothing in it", () => {
    const f = read({ sheet: "Template", data: [["Date", "Food", "Calories"], [null, null, null]] }, log(food(day("2026-09-08"), "Rice")));
    expect([f.foods.length, f.otherTabs]).toEqual([1, []]);
  });
  it("takes a goal only from rows that mean calories and protein in our units", () => {
    const goal = (...rows: Cell[][]) => read({ sheet: "Goals", data: [["Metric", "Target"], ...rows] }).goal;
    expect(goal(["Calories left", 900], ["Calories (kcal)", 2300], ["Protein", 140])).toEqual({ kcal: 2300, protein_g: 140 });
    expect(goal(["Calories (kJ)", 7500], ["Protein (%)", 25])).toBeNull();
    expect(goal(["Calories", 2300], ["Protein per meal", 25])).toBeNull();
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
      { sheet: "Check-ins", data: [["Date reported", "Weight (lb)", "Notes"], [day("2026-09-07"), 181.5, "start"], [day("2026-09-08"), null, "gym"], [day("2026-09-09"), 5000, ""], [day("2026-09-07"), 182, "again"], [null, 180, ""], [day("2026-09-10"), "81,5", ""]] },
      { sheet: "Days", data: [["Coverage"], ["Date", "Override (optional)", "Status used"], [day("2026-09-08"), null, "Tracked"], [day("2026-09-09"), "Partial", "Partial"], [day("2026-09-10"), null, "Untracked"]] },
    );
    expect(f.weights).toEqual([{ key: JSON.stringify(["weight", "2026-09-07"]), date: "2026-09-07", kg: 82.55 }]);
    expect(f.leftOut).toEqual([
      { date: "2026-09-09", name: "Weight 5000", why: "Number out of range" },
      { date: "2026-09-07", name: "Weight 181.5", why: "Weighed again that day" },
      { date: null, name: "Weight 180", why: "No date" },
      { date: "2026-09-10", name: "Weight 81,5", why: "Number not clear" },
    ]);
    expect(f.incomplete).toEqual({ "2026-09-09": "Partial", "2026-09-10": "Untracked" });
    expect(f.goal).toEqual({ kcal: 2300, protein_g: 140 });
    expect(read({ sheet: "W", data: [["Date", "Weight (kg)"], [day("2026-09-07"), 77]] }).weights[0].kg).toBe(77);
    expect(read({ sheet: "Other", data: [["Name", "Phone"], ["A", 1]] })).toEqual({ foods: [], weights: [], leftOut: [], incomplete: {}, goal: null, otherTabs: [] });
  });
});

describe("planImport", () => {
  const NONE: Existing = { stamp: "s", entries: [], weighIns: [], goal: null, goalFrom: null };
  const PICK: Choices = { incomplete: false, appDays: false, meals: {}, goal: "app" };
  const file = {
    ...read(
      log(food(day("2026-09-08"), "A", { id: "1" }), food(day("2026-09-08"), "B", { id: "2", meal: "Meal" }), food(day("2026-09-09"), "C", { id: "3" }), food(day("2026-09-10"), "D", { id: "4" })),
      { sheet: "W", data: [["Date", "Weight"], [day("2026-09-07"), 120], [day("2026-09-09"), 121]] },
      { sheet: "Days", data: [["Date", "Status"], [day("2026-09-09"), "Partial"]] },
    ),
    goal: { kcal: 2300, protein_g: 140 },
  };
  const foods: FoodWithId[] = file.foods.map((f, i) => ({ ...f, id: `id-${i + 1}` }));
  const weights: WeightWithId[] = file.weights.map((w, i) => ({ ...w, id: `w-${i + 1}` }));
  const names = (l: { name: string }[]) => l.map((f) => f.name).join("");

  it("adds complete days, asks about an unclear meal, and starts the goal on the first day", () => {
    const p = planImport(file, foods, weights, NONE, "2026-12-29", PICK);
    expect(names(p.foods)).toBe("ABD");
    expect(p.askMeal).toEqual([{ label: "Meal", count: 1 }]);
    expect(names(p.incomplete)).toBe("C");
    expect(p.goals).toEqual([{ kcal: 2300, protein_g: 140, effective_from: "2026-09-07" }]);
    expect(p.askGoal).toBeNull();
    const chosen = planImport(file, foods, weights, NONE, "2026-12-29", { ...PICK, incomplete: true, meals: { Meal: "dinner" } });
    expect(names(chosen.foods)).toBe("ABCD");
    expect(names(chosen.incomplete)).toBe("C"); // still listed, so it can be taken back
    expect(chosen.foods[1].meal).toBe("dinner");
  });
  it("adds nothing twice, keeps the app's own days and weights, and leaves deleted rows deleted", () => {
    const have: Existing = {
      ...NONE, entries: [{ id: "id-1", log_date: "2026-09-08", deleted: true }, { id: "own", log_date: "2026-09-10", deleted: false }, { id: "own2", log_date: "2026-09-08", deleted: true }],
      weighIns: [{ id: "own3", log_date: "2026-09-07" }], goal: { kcal: 2300, protein_g: 140 }, goalFrom: "2026-09-01",
    };
    const p = planImport(file, foods, weights, have, "2026-12-29", PICK);
    expect(names(p.foods)).toBe("B");
    expect([p.already, names(p.appDays), p.weighedAlready, p.weights.length]).toEqual([1, "D", 1, 1]);
    expect(p.goals).toEqual([]);
    expect(names(planImport(file, foods, weights, have, "2026-12-29", { ...PICK, appDays: true }).foods)).toBe("BD");
  });
  it("knows a food or weight that was moved to another day", () => {
    const p = planImport(file, foods, weights, { ...NONE, entries: [{ id: "id-1", log_date: "2026-10-20", deleted: false }], weighIns: [{ id: "w-1", log_date: "2026-10-20" }] }, "2026-12-29", PICK);
    expect([names(p.foods), p.already, p.weights.map((w) => w.id).join(), p.weighedAlready, p.appDays.length]).toEqual(["BD", 1, "w-2", 1, 0]);
  });
  it("adds a food held back for two reasons only when both are chosen", () => {
    const have: Existing = { ...NONE, entries: [{ id: "own", log_date: "2026-09-09", deleted: false }] };
    const plan = (pick: Partial<Choices>) => planImport(file, foods, weights, have, "2026-12-29", { ...PICK, ...pick });
    expect([names(plan({}).incomplete), names(plan({}).appDays)]).toEqual(["C", "C"]);
    expect(names(plan({ incomplete: true }).foods)).toBe("ABD");
    expect(names(plan({ appDays: true }).foods)).toBe("ABD");
    expect(names(plan({ incomplete: true, appDays: true }).foods)).toBe("ABCD");
  });
  it("keeps the app's goal unless the file's is chosen", () => {
    const have: Existing = { ...NONE, goal: { kcal: 1900, protein_g: 160 }, goalFrom: "2026-11-16" };
    const p = planImport(file, foods, weights, have, "2026-12-29", PICK);
    expect(p.askGoal).toEqual({ app: { kcal: 1900, protein_g: 160 }, file: { kcal: 2300, protein_g: 140 } });
    expect(p.goals.map((g) => g.effective_from)).toEqual(["2026-09-07"]);
    expect(planImport(file, foods, weights, have, "2026-12-29", { ...PICK, goal: "file" }).goals.map((g) => g.effective_from)).toEqual(["2026-09-07", "2026-12-29"]);
  });
  it("adds up each day", () => {
    expect(dayTotals(foods).map((d) => [d.date, names(d.foods), d.kcal])).toEqual([["2026-09-08", "AB", 200], ["2026-09-09", "C", 100], ["2026-09-10", "D", 100]]);
  });
});

it("gives a row the same id every time, and a different one for someone else", async () => {
  const a = await rowId("user-1", "id:a-1");
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(await rowId("user-1", "id:a-1")).toBe(a);
  expect(await rowId("user-2", "id:a-1")).not.toBe(a);
});
