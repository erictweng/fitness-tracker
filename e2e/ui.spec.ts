import { expect, test } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { admin, localDate, onboard, resetUser, signIn, userId } from "./helpers";

// Fixes from the 2026-12-26 UI audit (see DECISIONS.md).
const U = "uma@e2e.test";
const LA = "America/Los_Angeles";
const PAGES = ["/", "/history", "/weight", "/foods", "/settings", "/settings/targets", "/settings/goal", "/settings/logging", "/settings/whoop", "/settings/claude", "/settings/data"];

test.describe.configure({ mode: "serial" });

function today() {
  const now = localDate(new Date(), LA);
  return now.hour < 3 ? addDays(now.date, -1) : now.date;
}

test("tap targets, text size and width on every screen; tab bar", async ({ browser }) => {
  expect((await resetUser(U, { invite: true })).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, U);
  await onboard(page);
  const uid = await userId(U);
  const row = (kcal: number, protein_g: number | null, name: string, d = 0) => ({ id: crypto.randomUUID(), user_id: uid, log_date: addDays(today(), d), meal: "lunch", name, kcal, protein_g, source: "app" });
  expect((await admin.from("entries").insert([row(600, 40, "Bowl"), row(300, null, "Mystery"), row(1500, 200, "Feast", -1), row(1500, 50, "Light", -2)])).error).toBeNull();
  expect((await admin.from("foods").insert({ user_id: uid, name: "Oats", kcal: 150, protein_g: 5, serving_label: "1 cup" })).error).toBeNull();
  expect((await admin.from("workouts").insert({ id: crypto.randomUUID(), user_id: uid, log_date: today(), type: "Run", minutes: 30, source: "app" })).error).toBeNull();

  for (const path of PAGES) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("a, button, input:not([type=hidden]), select, textarea, summary")) {
        if (el.dataset.testid === "heat-cell") continue; // the whole plot is the target
        const box = (el.matches("input[type=checkbox]") ? el.closest("label")! : el).getBoundingClientRect();
        if (box.width > 0 && (box.height < 43.5 || box.width < 43.5)) out.push(`small target: ${el.getAttribute("aria-label") ?? el.textContent} ${box.width}x${box.height}`);
      }
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const p = walk.currentNode.parentElement!;
        if (walk.currentNode.textContent!.trim() && p.getClientRects().length && parseFloat(getComputedStyle(p).fontSize) < 11) out.push(`small text: ${walk.currentNode.textContent}`);
      }
      return out;
    });
    expect(bad, path).toEqual([]);
    await expect(page.getByTestId("tab-bar").locator("[aria-current=page]")).toHaveCount(1);
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
  }

  // The last thing on Today clears the tab bar when scrolled to the end.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/");
  await expect(page.getByTestId("mini-heatmap")).toContainText("3 days logged");
  // The heat map leads the page, above the numbers.
  expect((await page.getByTestId("mini-heatmap").boundingBox())!.y).toBeLessThan((await page.getByTestId("stat-kcal").boundingBox())!.y);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastBox = (await page.getByTestId("workouts").boundingBox())!;
  const bar = (await page.getByTestId("tab-bar").boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(bar.y);

  // + works from another screen, and a reload doesn't reopen it.
  await page.getByTestId("tab-bar").getByRole("link", { name: "Foods" }).click();
  await expect(page).toHaveURL(/\/foods$/);
  await page.getByTestId("add-food").click();
  await expect(page.getByRole("dialog", { name: "Add food" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByTestId("day-title")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("blank protein is unknown everywhere; beating the protein target isn't a warning", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  await expect(page.getByTestId("protein-eaten")).toContainText("40g + 1 unknown eaten");
  await expect(page.getByTestId("entry").filter({ hasText: "Mystery" })).toContainText("Protein not entered");
  await expect(page.getByTestId("meal-lunch").getByTestId("meal-total")).toHaveText("900 kcal · protein 40g + 1 unknown");
  await admin.from("targets").insert({ user_id: await userId(U), effective_from: addDays(today(), -30), kcal: 2000, protein_g: 160, source: "manual" });
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: await userId(U), log_date: addDays(today(), -3), meal: "lunch", name: "No idea", kcal: 1500, protein_g: null, source: "app" });
  await page.goto("/history");
  // -1: 200 g (hit), -2: 50 g (below), -3: blank (no bar, left out of the average), today: 40 g so far.
  await expect(page.getByTestId("avg-protein")).toHaveText("125g");
  await expect(page.getByTestId("days-logged")).toContainText("protein also skips 1 with blanks");
  expect(await page.getByTestId("history-protein-bar").evaluateAll((els) => els.map((e) => e.getAttribute("data-state")))).toEqual(["below", "met", "below"]);
  await ctx.close();
});

test("sheets: focus inside, Escape, swipe down, tap outside, focus returns", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  const dialog = page.getByRole("dialog");
  const inside = () => page.evaluate(() => !!document.activeElement?.closest("dialog"));
  const open = () => page.getByTestId("add-food").click();

  await open();
  expect(await inside()).toBe(true);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("dialog"))).toBe(true); // never the page behind
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("add-food")).toBeFocused();

  // Quick add focuses Calories.
  await open();
  await page.getByTestId("quick-add").click();
  await expect(page.getByRole("dialog", { name: "Quick add" }).getByLabel("Calories")).toBeFocused();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);

  // A short pull springs back; a long one closes.
  const pull = async (dy: number) => {
    const b = (await page.getByTestId("sheet-handle").boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 8);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 8 + dy, { steps: 5 });
    await page.mouse.up();
  };
  await open();
  await page.waitForTimeout(350);
  await pull(40);
  await page.waitForTimeout(350);
  await expect(dialog).toHaveCount(1);
  await pull(160);
  await expect(dialog).toHaveCount(0);

  await open();
  await page.mouse.click(195, 30);
  await expect(dialog).toHaveCount(0);
  await ctx.close();
});

test("heat map: slide across to pick days; over days carry a mark; picking a date opens it", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  const over = addDays(today(), -14);
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: await userId(U), log_date: over, meal: "lunch", name: "Party", kcal: 3500, protein_g: 90, source: "app" });
  await page.goto("/history");
  const cell = (d: string) => page.locator(`[data-testid=heat-cell][data-date="${d}"]`);
  await expect(cell(over).locator("span")).toHaveCount(1);
  await expect(cell(addDays(today(), -1)).locator("span")).toHaveCount(0);
  const a = (await cell(addDays(today(), -28)).boundingBox())!, b = (await cell(over).boundingBox())!;
  await page.mouse.move(a.x + 9, a.y + 9);
  await page.mouse.down();
  await expect(page.getByTestId("heat-detail")).toContainText("Nothing logged");
  await page.mouse.move(b.x + 9, b.y + 9, { steps: 6 });
  await expect(page.getByTestId("heat-detail")).toContainText("1,500 over");
  await page.mouse.up();
  await expect(page.getByTestId("heat-detail")).toContainText("1,500 over");

  await page.goto("/");
  await page.getByLabel("Pick a day").fill(over);
  await expect(page).toHaveURL(new RegExp(`date=${over}`));
  await expect(page.getByTestId("entry")).toContainText("Party");
  await ctx.close();
});

test("home screen icons are served signed out", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  for (const src of ["/apple-icon.png", ...manifest.icons.map((i: { src: string }) => i.src)]) {
    const res = await request.get(src, { maxRedirects: 0 });
    expect(res.status(), src).toBe(200);
    expect(res.headers()["content-type"], src).toMatch(/^image\//);
  }
});
