import { expect, test, type Page } from "@playwright/test";
import { addDays, longDate } from "../src/lib/domain/day";
import { admin, localDate, onboard, resetUser, signIn, userId } from "./helpers";

const LA = "America/Los_Angeles";
const S = "speed@e2e.test";
const today = () => { const n = localDate(new Date(), LA); return n.hour < 3 ? addDays(n.date, -1) : n.date; };
const back = (n: number) => addDays(today(), -n);
const header = (page: Page) => page.getByRole("navigation", { name: "Day" });
const prev = (page: Page) => page.getByRole("link", { name: "Previous day" });
const moving = (page: Page) => page.locator("main[data-moving]");
const row = (uid: string, log_date: string, name: string, kcal: number) => ({ id: crypto.randomUUID(), user_id: uid, log_date, meal: "lunch", name, kcal, protein_g: 10, source: "app" });

/** Every page load the app makes from now on waits `ms`, as on bad signal. */
const slow = (page: Page, ms: number) => page.route(/_rsc=/, async (r) => { await new Promise((ok) => setTimeout(ok, ms)); await r.continue().catch(() => {}); });

test.describe.configure({ mode: "serial" });

test("the next day is loaded before you tap", async ({ browser }) => {
  await resetUser(S, { invite: true });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await onboard(page);
  const uid = await userId(S);
  await admin.from("entries").insert([1, 2, 3, 4, 5, 6].map((k) => row(uid, back(k), `Day ${k}`, 100 * k)));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.route(/_rsc=/, (r) => r.abort()); // nothing more may come from the server
  await prev(page).click();
  await expect(page.getByTestId("kcal-eaten")).toContainText("100 eaten");
  await expect(header(page)).toContainText(longDate(back(1)));
  await ctx.close();
});

test("on slow signal: taps add up, the ring moves at once, old numbers fade, food goes to the day shown", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await slow(page, 1500);
  await page.goto("/");
  await expect(page.getByTestId("month-heatmap")).toBeVisible();
  for (let i = 1; i <= 3; i++) {
    await prev(page).click();
    await expect(header(page)).toContainText(longDate(back(i)), { timeout: 400 });
  }
  await expect(moving(page)).toHaveCount(1);
  await expect(page.getByTestId("totals").locator(".day-data")).toHaveCSS("opacity", "0.2");
  await expect(page.getByTestId("kcal-eaten")).toContainText("300 eaten", { timeout: 15_000 });
  await expect(moving(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`date=${back(3)}$`));

  // The heat map shows only days in this month; pick another one if there is one.
  const target = [5, 1].map(back).find((d) => d.slice(0, 7) === back(3).slice(0, 7));
  if (target) {
    const cell = page.locator(`[data-testid=month-heatmap] [data-date="${target}"]`);
    await cell.click();
    await expect(page.getByTestId("day-ring")).toHaveAttribute("data-day", target, { timeout: 400 });
    await expect(page.getByTestId("day-ring")).toHaveCount(1);
    await expect(moving(page)).toHaveCount(0, { timeout: 15_000 });
  }

  // Add food while the day is still loading: it belongs to the day in the header.
  await page.goto(`/?date=${back(7)}`);
  await prev(page).click();
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("[name=kcal]").fill("77");
  await sheet.locator("[name=protein_g]").fill("7");
  await sheet.locator("button[type=submit]").click();
  await expect(sheet).toHaveCount(0, { timeout: 15_000 });
  const { data } = await admin.from("entries").select("log_date").eq("user_id", await userId(S)).eq("kcal", 77);
  expect(data).toEqual([{ log_date: back(8) }]);
  await ctx.close();
});

test("changing the day keeps your place on the page", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 440 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  for (const path of ["/", `/foods?date=${back(1)}`]) {
    await page.goto(path);
    await expect(prev(page)).toBeVisible();
    await page.evaluate(() => scrollTo(0, 40));
    await prev(page).evaluate((a: HTMLElement) => a.click()); // a real click would scroll the arrow into view first
    await expect(moving(page)).toHaveCount(0);
    await expect(header(page)).toContainText(longDate(path === "/" ? back(1) : back(2)));
    expect(await page.evaluate(() => scrollY), path).toBe(40);
  }
  await ctx.close();
});

test("kept screens never go stale: after a save, and when you come back to the app", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  const tab = (name: string) => page.getByTestId("tab-bar").getByRole("link", { name, exact: true }).click();
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // Food and History are now preloaded without the new entry
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("[name=name]").fill("Fresh");
  await sheet.locator("[name=kcal]").fill("456");
  await sheet.locator("[name=protein_g]").fill("7");
  await sheet.locator("button[type=submit]").click();
  await expect(page.getByTestId("kcal-eaten")).toContainText("456 eaten");
  await tab("History");
  await expect(page.locator(`[data-testid=heat-cell][data-date="${today()}"]`)).not.toHaveAttribute("data-level", "0");
  await tab("Food");
  await expect(page.getByTestId("entry")).toContainText("Fresh");

  // Something else (Claude, another phone) logs food while the app is in the background.
  await page.waitForLoadState("networkidle");
  await admin.from("entries").insert(row(await userId(S), today(), "From Claude", 44));
  await page.evaluate(() => {
    const show = (v: string) => { Object.defineProperty(document, "visibilityState", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
    show("hidden");
    const now = Date.now;
    Date.now = () => now() + 60_000;
    show("visible");
  });
  await expect(page.getByTestId("entry").filter({ hasText: "From Claude" })).toBeVisible();
  await tab("Calendar");
  await expect(page.getByTestId("kcal-eaten")).toContainText("500 eaten");
  await ctx.close();
});

test("no signal: a day or tab waits instead of the browser's error page, and opens when signal is back", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const note = page.getByRole("status").filter({ hasText: "No signal" });

  await ctx.setOffline(true);
  for (let i = 0; i < 3; i++) await prev(page).click(); // the first day is preloaded, the third is not
  await expect(note).toBeVisible();
  await expect(header(page)).toContainText(longDate(back(3)));
  await expect(moving(page)).toHaveCount(1);
  await ctx.setOffline(false);
  await expect(page.getByTestId("kcal-eaten")).toContainText("300 eaten", { timeout: 15_000 });
  await expect(note).toHaveCount(0);

  // Connected in name only: the phone says online, nothing gets through.
  await page.goto(`/?date=${back(5)}`);
  await page.waitForLoadState("networkidle");
  await page.route(/_rsc=|icon-192/, (r) => r.abort());
  await prev(page).click();
  await prev(page).click();
  await expect(note).toBeVisible();
  // You aren't stuck: go back to the day you were on.
  await page.getByRole("link", { name: "Next day" }).click();
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(moving(page)).toHaveCount(0);
  await expect(page.getByTestId("kcal-eaten")).toContainText("500 eaten");
  // A screen that was never preloaded waits too.
  await page.getByTestId("weight-line").click();
  await page.unroute(/_rsc=|icon-192/);
  await expect(page.getByRole("heading", { name: "Weight", level: 1 })).toBeVisible({ timeout: 15_000 });
  await ctx.close();
});

test("weak signal while saving: the entry is still kept on the phone, then sent once", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("[name=kcal]").fill("88");
  await sheet.locator("[name=protein_g]").fill("8");
  await sheet.locator("button[type=submit]").click();
  await expect(page.getByTestId("pending-banner")).toContainText("1 waiting for signal");
  await page.unroute("**/*");
  await page.reload();
  await expect(page.getByTestId("pending-banner")).toHaveCount(0, { timeout: 15_000 });
  const { data } = await admin.from("entries").select("id").eq("user_id", await userId(S)).eq("kcal", 88);
  expect(data).toHaveLength(1);
  await ctx.close();
});

test("a day with nothing logged shows N/A for fat and carbs, not 0g", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await page.goto(`/?date=${back(20)}`);
  await expect(page.getByTestId("kcal-eaten")).toContainText("0 eaten");
  await expect(page.getByTestId("fat-left")).toHaveText("N/A");
  await expect(page.getByTestId("carbs-left")).toHaveText("N/A");
  await ctx.close();
});
