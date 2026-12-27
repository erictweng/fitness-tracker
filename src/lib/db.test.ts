import { describe, expect, it } from "vitest";
import { must } from "./db";

describe("must", () => {
  it("returns rows, including none", () => {
    expect(must({ data: [], error: null }, "entries")).toEqual([]);
    expect(must({ data: null, error: null }, "target")).toBeNull();
  });
  it("throws on an error instead of looking empty", () => {
    expect(() => must({ data: null, error: { code: "57014" } }, "entries")).toThrow("load entries failed: 57014");
    expect(() => must({ data: null, error: { code: "" } }, "entries")).toThrow("no answer");
  });
});
