import { expect, test } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { heatmapStart } from "../src/lib/domain/heatmap";
import { admin, localDate, onboard, resetUser, signIn, userId } from "./helpers";

const J = "june@e2e.test";
const K = "kofi@e2e.test";
const LA = "America/Los_Angeles";

test("heat map: levels, gaps, metrics, day details, more than 1,000 entries, only my data", async ({ browser }) => {
  expect((await resetUser(J, { invite: true })).error).toBeNull();
  expect((await resetUser(K, { invite: true })).error).toBeNull();
  const uid = await userId(J);
  const now = localDate(new Date(), LA);
  const today = now.hour < 3 ? addDays(now.date, -1) : now.date;
  const start = heatmapStart(today);
  const ago = (n: number) => addDays(today, -n);

  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, J);
  await onboard(page);

  const food = (user_id: string, log_date: string, kcal: number, protein_g: number | null) => ({
    id: crypto.randomUUID(), user_id, log_date, meal: "lunch", name: "fixture", kcal, protein_g, source: "app",
  });
  const { error: te } = await admin.from("targets").insert({ user_id: uid, effective_from: addDays(start, -1), kcal: 2000, protein_g: 160, source: "manual" });
  expect(te).toBeNull();
  // 1 = on target, 2 = over, 3 = low + blank protein, 4 = missed, 5 = only a deleted entry.
  const fixtures = [food(uid, ago(1), 1900, 165), food(uid, ago(2), 2300, 100), food(uid, ago(3), 600, null)];
  expect((await admin.from("entries").insert(fixtures)).error).toBeNull();
  expect((await admin.from("entries").insert({ ...food(uid, ago(5), 1900, 160), deleted_at: new Date().toISOString() })).error).toBeNull();
  // Someone else's food on my missed day must not show.
  expect((await admin.from("entries").insert(food(await userId(K), ago(4), 1900, 160))).error).toBeNull();
  // 60 days × 20 entries = 1,200 rows, past Supabase's 1,000-row page. Each day: 1,900 kcal, 160 g.
  const bulk = Array.from({ length: 1200 }, (_, i) => food(uid, ago(10 + (i % 60)), 95, 8));
  expect((await admin.from("entries").insert(bulk)).error).toBeNull();
  const workout = (log_date: string, minutes: number) => ({ id: crypto.randomUUID(), user_id: uid, log_date, type: "Run", minutes, source: "app" });
  expect((await admin.from("workouts").insert([workout(ago(1), 25), workout(ago(1), 40), workout(ago(4), 10)])).error).toBeNull();

  await page.goto("/history");
  const cell = (n: number) => page.locator(`[data-testid=heat-cell][data-date="${ago(n)}"]`);
  const cells = page.getByTestId("heat-cell");
  await expect(cells.first()).toHaveAttribute("data-date", start);
  await expect(cells.last()).toHaveAttribute("data-date", today);
  for (const [n, level] of [[1, "4"], [2, "over"], [3, "1"], [4, "0"], [5, "0"]] as const) await expect(cell(n)).toHaveAttribute("data-level", level);
  // Every bulk day is complete: none lost to the row cap.
  for (let n = 10; n < 70; n++) await expect(cell(n)).toHaveAttribute("data-level", "4");

  const detail = page.getByTestId("heat-detail");
  await expect(detail).toContainText("(today)");
  await cell(2).click();
  await expect(detail).toContainText("2,300 of 2,000 kcal · 300 over");
  await cell(4).click();
  await expect(detail).toContainText("Nothing logged");

  const map = page.getByTestId("heatmap");
  await map.getByRole("button", { name: "Protein", exact: true }).click();
  await expect(cell(1)).toHaveAttribute("data-level", "4");
  await expect(cell(2)).toHaveAttribute("data-level", "2");
  await cell(3).click();
  await expect(detail).toContainText("Protein not entered");

  await map.getByRole("button", { name: "Workouts", exact: true }).click();
  await expect(cell(1)).toHaveAttribute("data-level", "4");
  await expect(cell(4)).toHaveAttribute("data-level", "1");
  await cell(1).click();
  await expect(detail).toContainText("65 min · 2 workouts");

  // Keyboard: left = a week earlier.
  await cell(1).press("ArrowLeft");
  await expect(cell(8)).toBeFocused();
  await expect(detail).toContainText("No workout");

  // Fits a small phone without sideways scrolling.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });

  await cell(2).click();
  await map.getByRole("link", { name: "Open day" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${ago(2)}`));
  await expect(page.getByTestId("kcal-eaten")).toContainText("2300 eaten");
  expect(errors).toEqual([]);
  await ctx.close();
});

// Review screenshots with varied made-up data. Opt-in, like screens.spec.ts.
test("heat map screenshots", async ({ browser }) => {
  const dir = process.env.SCREENSHOTS_DIR;
  test.skip(!dir, "set SCREENSHOTS_DIR to capture screenshots");
  await resetUser(J, { invite: true });
  const uid = await userId(J);
  const now = localDate(new Date(), LA);
  const today = now.hour < 3 ? addDays(now.date, -1) : now.date;
  const start = heatmapStart(today);
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await signIn(page, J);
  await onboard(page);
  await admin.from("targets").insert({ user_id: uid, effective_from: start, kcal: 2200, protein_g: 170, source: "manual" });
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const entries = [], workouts = [];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (rnd() > 0.14) entries.push({ id: crypto.randomUUID(), user_id: uid, log_date: d, meal: "dinner", name: "Sample", kcal: Math.round(900 + 1500 * Math.sqrt(rnd())), protein_g: Math.round(60 + 130 * rnd()), source: "app" });
    if (rnd() > 0.5) workouts.push({ id: crypto.randomUUID(), user_id: uid, log_date: d, type: "Lift", minutes: Math.round(12 + 65 * rnd()), source: "app" });
  }
  await admin.from("entries").insert(entries);
  await admin.from("workouts").insert(workouts);
  await page.goto("/history");
  const map = page.getByTestId("heatmap");
  await page.locator(`[data-date="${addDays(today, -9)}"]`).click();
  await page.screenshot({ path: `${dir}/heatmap-page.png` });
  for (const m of ["Protein", "Workouts"]) {
    await map.getByRole("button", { name: m, exact: true }).click();
    await map.screenshot({ path: `${dir}/heatmap-${m.toLowerCase()}.png` });
  }
  await page.setViewportSize({ width: 390, height: 1180 });
  await page.goto("/");
  await page.getByTestId("mini-heatmap").waitFor();
  await page.screenshot({ path: `${dir}/today-full.png` });
  await ctx.close();
});
