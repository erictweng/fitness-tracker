import { expect, test } from "vitest";
import { isUuid, number } from "./form";
import { dayIn, one } from "./search-params";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

test("a blank or missing number is refused by range checks, never read as 0", () => {
  expect(number(form({ kcal: " 250 " }), "kcal")).toBe(250);
  for (const f of [form({}), form({ kcal: "" }), form({ kcal: "  " }), form({ kcal: "abc" })]) expect(number(f, "kcal")).toBeNaN();
});

test("ids", () => {
  expect(isUuid("3f2b8c1e-0000-4000-8000-000000000001")).toBe(true);
  for (const v of [undefined, null, "", "3f2b8c1e", "3f2b8c1e-0000-4000-8000-000000000001 or 1=1"]) expect(isUuid(v)).toBe(false);
});

test("the day in the address: real days up to today, otherwise today", () => {
  const today = "2026-12-27";
  expect(dayIn("2026-12-01", today)).toBe("2026-12-01");
  expect(dayIn(["2026-12-01", "2026-12-02"], today)).toBe("2026-12-01");
  for (const v of [undefined, "", "2026-12-28", "2026-02-30", "yesterday"]) expect(dayIn(v, today)).toBe(today);
  expect(one(undefined)).toBeUndefined();
});
