import { expect, test, type Page } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { admin, localDate, onboard, resetUser, signIn, userId } from "./helpers";

const LA = "America/Los_Angeles";
const F = "fit@e2e.test";
const today = () => { const n = localDate(new Date(), LA); return n.hour < 3 ? addDays(n.date, -1) : n.date; };

test.describe.configure({ mode: "serial" });

test("Calendar fits one screen: busy day, WHOOP, suggestion, six-week month", async ({ browser }) => {
  await resetUser(F, { invite: true });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 664 } }); // iPhone Safari with its bars
  const page = await ctx.newPage();
  await signIn(page, F);
  await onboard(page);
  const uid = await userId(F);
  const days = [today(), "2026-08-15"]; // August 2026 spans six weeks
  const seed = [
    admin.from("workouts").insert(days.flatMap((log_date) => ["Push day", "Run", "Walk"].map((type) => ({ id: crypto.randomUUID(), user_id: uid, log_date, type, minutes: 30, source: "app" })))),
    admin.from("whoop_days").insert(days.map((log_date) => ({ user_id: uid, log_date, kcal: 2650 }))),
    admin.from("entries").insert(days.map((log_date) => ({ id: crypto.randomUUID(), user_id: uid, log_date, meal: "lunch", name: "Bowl", kcal: 3400, protein_g: 210.5, source: "app" }))),
    admin.from("targets").insert({ user_id: uid, effective_from: "2026-08-01", kcal: 1500, protein_g: 100, source: "manual" }),
    admin.from("weigh_ins").insert({ id: crypto.randomUUID(), user_id: uid, log_date: addDays(today(), -1), weight_kg: 81, source: "app" }),
  ];
  for (const r of await Promise.all(seed)) expect(r.error).toBeNull();
  await admin.from("targets").delete().eq("user_id", uid).eq("effective_from", today()); // so a suggestion is due

  for (const [width, height] of [[390, 664], [375, 667], [393, 759], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const path of ["/", "/?date=2026-08-15"]) {
      await page.goto(path);
      await expect(page.locator("[data-testid=month-heatmap]")).toBeVisible();
      await expect(page.getByTestId("suggestion")).toHaveCount(path === "/" ? 1 : 0);
      for (const mode of ["30-day avg", "Day"]) {
        await page.getByRole("button", { name: mode, exact: true }).click();
        const m = await page.evaluate(() => ({
          over: document.documentElement.scrollHeight - innerHeight,
          gap: document.querySelector("[data-testid=tab-bar]")!.getBoundingClientRect().top - document.querySelector("[data-testid=workouts]")!.getBoundingClientRect().bottom,
        }));
        expect(m.over, `${path} ${mode} at ${width}x${height} scrolls`).toBeLessThanOrEqual(0);
        expect(m.gap, `${path} ${mode} at ${width}x${height} under the tab bar`).toBeGreaterThanOrEqual(-0.5);
      }
    }
  }
  await ctx.close();
});

test("Day / 7-day / 30-day keeps your choice and stays put across days and tabs", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, F);
  await page.goto("/");
  const chosen = (p: Page) => p.getByRole("button", { name: "7-day avg" });
  const tab = (name: string) => page.getByTestId("tab-bar").getByRole("link", { name, exact: true }).click();
  const box = async () => JSON.stringify([await page.getByRole("group", { name: "Numbers show" }).boundingBox(), await page.getByTestId("weight-line").boundingBox()]);
  const before = await box();
  await chosen(page).click();
  await expect(page.getByTestId("averages")).toBeVisible();
  expect(await box(), "switching to averages moves the page").toBe(before);

  // Changing the day never redraws the switch: it is the same element, with the same choice.
  await page.evaluate(() => { (window as { sw?: Element }).sw = document.querySelector("[aria-label='Numbers show']")!; });
  await page.locator("[data-testid=month-heatmap] button").first().click();
  await expect(page).toHaveURL(/date=/);
  await page.getByRole("link", { name: "Previous day" }).click();
  await expect(chosen(page)).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => (window as { sw?: Element }).sw!.isConnected)).toBe(true);

  const dateAt = async () => (await page.getByRole("navigation", { name: "Day" }).boundingBox())!.y;
  const y = await dateAt();
  for (const name of ["Food", "History", "Settings"]) {
    await tab(name);
    if (name === "Food") { await expect(page).toHaveURL(/foods/); expect(await dateAt(), "the date jumps between Calendar and Food").toBe(y); }
    await expect(page.getByRole("group", { name: "Numbers show" })).toHaveCount(0);
    await tab("Calendar");
    await expect(chosen(page)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("averages")).toBeVisible();
  }
  await ctx.close();
});
