import { describe, expect, it } from "vitest";
import { heatLevel, heatmapDays, heatmapStart, heatText, type HeatDay } from "./heatmap";
import { weekday } from "./day";

const day = (o: Partial<HeatDay>): HeatDay => ({
  date: "2026-11-10", kcal: null, protein: null, proteinUnknown: 0, targetKcal: 2000, targetProtein: 160, workouts: 0, minutes: 0, ...o,
});

describe("heatmapStart", () => {
  it("starts on a Sunday with today in the last column", () => {
    // 2026-12-26 is a Saturday, 2026-12-27 a Sunday.
    expect(weekday("2026-12-26")).toBe(6);
    expect(heatmapStart("2026-12-26")).toBe("2026-09-27"); // full 91 days
    expect(heatmapStart("2026-12-27")).toBe("2026-10-04"); // new column with one day
    expect(weekday(heatmapStart("2026-12-23"))).toBe(0);
  });
});

describe("heatmapDays", () => {
  const days = heatmapDays({
    from: "2026-11-08",
    to: "2026-11-11",
    entries: [
      { log_date: "2026-11-08", kcal: 1000, protein_g: 80 },
      { log_date: "2026-11-08", kcal: 500.4, protein_g: null },
      { log_date: "2026-11-10", kcal: 700, protein_g: null },
    ],
    targets: [{ effective_from: "2026-11-09", kcal: 2000, protein_g: 160 }],
    workouts: [{ log_date: "2026-11-09", minutes: 30 }, { log_date: "2026-11-09", minutes: 15 }],
  });
  it("sums food and workouts per day; missed days are gaps", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11"]);
    expect(days[0]).toMatchObject({ kcal: 1500, protein: 80, proteinUnknown: 1, targetKcal: null, workouts: 0 });
    expect(days[1]).toMatchObject({ kcal: null, protein: null, targetKcal: 2000, workouts: 2, minutes: 45 });
    expect(days[3]).toMatchObject({ kcal: null, workouts: 0 });
  });
  it("a typed workout and WHOOP's recording of it count once", () => {
    const [d] = heatmapDays({ from: "2026-11-09", to: "2026-11-09", entries: [], targets: [], workouts: [
      { log_date: "2026-11-09", minutes: 45, source: "app" }, { log_date: "2026-11-09", minutes: 48, source: "whoop" },
    ] });
    expect(d).toMatchObject({ workouts: 1, minutes: 48 });
  });
  it("a day with only blank protein is unknown, not 0 g", () => {
    expect(days[2]).toMatchObject({ kcal: 700, protein: null, proteinUnknown: 1 });
    expect(heatLevel(days[2], "protein")).toBe(0);
    expect(heatText(days[2], "protein")).toBe("Protein N/A");
  });
});

describe("heatLevel", () => {
  it("calories: closer to target is stronger, above it is over", () => {
    const at = (kcal: number | null) => heatLevel(day({ kcal }), "kcal");
    expect([null, 0, 999, 1000, 1500, 1800, 2000, 2001].map(at)).toEqual([0, 1, 1, 2, 3, 4, 4, "over"]);
  });
  it("protein: full only at 100%, and more is never bad", () => {
    const at = (protein: number) => heatLevel(day({ kcal: 1, protein }), "protein");
    expect([79, 80, 120, 159.9, 160, 300].map(at)).toEqual([1, 2, 3, 3, 4, 4]);
  });
  it("workouts: by minutes", () => {
    const at = (minutes: number) => heatLevel(day({ workouts: 1, minutes }), "workouts");
    expect([1, 20, 40, 60].map(at)).toEqual([1, 2, 3, 4]);
    expect(heatLevel(day({}), "workouts")).toBe(0);
  });
  it("logged before any target → plain", () => {
    expect(heatLevel(day({ kcal: 1800, targetKcal: null }), "kcal")).toBe("plain");
  });
});

describe("heatText", () => {
  it("says the numbers in words", () => {
    expect(heatText(day({}), "kcal")).toBe("Nothing logged");
    expect(heatText(day({ kcal: 2150 }), "kcal")).toBe("2,150 of 2,000 kcal · 150 over");
    expect(heatText(day({ kcal: 2000 }), "kcal")).toBe("2,000 of 2,000 kcal · on target");
    expect(heatText(day({ kcal: 1, protein: 159.9, proteinUnknown: 2 }), "protein")).toBe("≥159.9g of 160g · 99%");
    expect(heatText(day({ workouts: 1, minutes: 45 }), "workouts")).toBe("45 min · 1 workout");
  });
});
