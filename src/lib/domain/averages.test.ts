import { describe, expect, it } from "vitest";
import { averageOver } from "./averages";

const targets = [
  { effective_from: "2026-11-01", kcal: 2300, protein_g: 180 },
  { effective_from: "2026-11-10", kcal: 2200, protein_g: 176 },
];
const e = (log_date: string, kcal: number, protein_g: number | null, fat_g: number | null = null, carbs_g: number | null = null) => ({ log_date, kcal, protein_g, fat_g, carbs_g });

describe("averageOver", () => {
  const entries = [
    e("2026-11-03", 9000, 900), // the day before the window
    e("2026-11-04", 2100, 150, 60), // first day of the window
    e("2026-11-08", 1500, 100, 40, 90),
    e("2026-11-08", 600, null, null, 30),
    e("2026-11-10", 2400, 170),
    e("2026-11-11", 100, 5), // after the window
  ];
  const a = averageOver({ to: "2026-11-10", span: 7, entries, targets });
  it("covers exactly the span and skips missed days", () => {
    expect(a).toMatchObject({ span: 7, logged: 3, kcal: 2200 });
    // −200, −200, +200 against the target in effect each day
    expect(a.kcalVsTarget).toBe(-67);
  });
  it("macros use only fully entered days", () => {
    expect(a.protein).toEqual({ value: 160, atLeast: false }); // 150 and 170; 11-08 has a blank
    expect(a.fat).toEqual({ value: 60, atLeast: false });
    expect(a.carbs).toEqual({ value: 120, atLeast: false });
  });
  it("only partly entered days → at least; never entered → null", () => {
    const b = averageOver({ to: "2026-11-08", span: 1, entries, targets });
    expect(b.protein).toEqual({ value: 100, atLeast: true });
    expect(averageOver({ to: "2026-11-10", span: 1, entries, targets }).fat).toBeNull();
  });
  it("nothing logged → nulls", () => {
    expect(averageOver({ to: "2026-10-01", span: 7, entries, targets })).toEqual({ span: 7, logged: 0, kcal: null, kcalVsTarget: null, protein: null, fat: null, carbs: null });
  });
});
