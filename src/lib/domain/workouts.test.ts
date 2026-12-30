import { describe, expect, it } from "vitest";
import { burned, countedOnce, parseWorkout, whoopCopies } from "./workouts";

const f = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("parseWorkout", () => {
  it("accepts a normal workout and trims", () => {
    expect(parseWorkout(f({ type: " Push day ", minutes: "45", kcal: "250", notes: " felt good " }))).toEqual({
      ok: true,
      value: { type: "Push day", minutes: 45, kcal: 250, notes: "felt good" },
    });
  });
  it("kcal and notes are optional", () => {
    expect(parseWorkout(f({ type: "Walk", minutes: "20" }))).toEqual({ ok: true, value: { type: "Walk", minutes: 20, kcal: null, notes: null } });
  });
  it("enforces the limits", () => {
    const r = parseWorkout(f({ type: "", minutes: "0", kcal: "3001", notes: "x".repeat(281) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["kcal", "minutes", "notes", "type"]);
    expect(parseWorkout(f({ type: "x".repeat(61), minutes: "601" })).ok).toBe(false);
    expect(parseWorkout(f({ type: "Run", minutes: "600", kcal: "3000" })).ok).toBe(true);
    expect(parseWorkout(f({ type: "Run", minutes: "abc" })).ok).toBe(false);
  });
});

describe("burned", () => {
  it("sums known calories and counts unknown ones", () => {
    expect(burned([{ kcal: 250 }, { kcal: null }, { kcal: 100 }])).toEqual({ kcal: 350, unknown: 1 });
    expect(burned([])).toEqual({ kcal: 0, unknown: 0 });
  });
});

describe("countedOnce", () => {
  const w = (source: string, minutes: number) => ({ source, minutes });
  it("drops a typed or Claude workout within 10 minutes of a WHOOP one", () => {
    const whoop = w("whoop", 50);
    expect(countedOnce([w("app", 40), whoop])).toEqual([whoop]);
    expect(countedOnce([w("claude", 60), whoop])).toEqual([whoop]);
    expect(countedOnce([w("app", 39), whoop])).toHaveLength(2);
  });
  it("one WHOOP workout stands for one typed workout, the closest", () => {
    const near = w("app", 31), far = w("app", 38);
    expect([...whoopCopies([far, near, w("whoop", 30)])]).toEqual([near]);
    expect(countedOnce([far, near, w("whoop", 30), w("whoop", 40)])).toHaveLength(2);
  });
  it("leaves typed workouts alone without WHOOP, even equal ones", () => {
    expect(countedOnce([w("app", 30), w("app", 30)])).toHaveLength(2);
  });
});
