import { describe, expect, it } from "vitest";
import { niceTicks } from "./ticks";

describe("niceTicks", () => {
  it("uses round values that cover the data", () => {
    expect(niceTicks(0, 2350)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(0, 182)).toEqual([0, 100, 200]);
    expect(niceTicks(180.2, 183.8)).toEqual([180, 182, 184]);
  });
  it("covers any range in at most 3 steps", () => {
    for (const [a, b] of [[0, 1], [0, 999], [79.9, 80.1], [80, 80], [0, 12345], [60.3, 91.7]]) {
      const t = niceTicks(a, b);
      expect(t[0]).toBeLessThanOrEqual(a);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(b);
      expect(t.length).toBeGreaterThanOrEqual(2);
      expect(t.length).toBeLessThanOrEqual(4);
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
    }
  });
});
