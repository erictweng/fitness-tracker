import { expect, test, type Locator } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { admin, localDate, onboard, resetUser, signIn, userId } from "./helpers";

// Fixes from the 2026-12-26 UI audit (see DECISIONS.md).
const U = "uma@e2e.test";
const LA = "America/Los_Angeles";
const PAGES = ["/", "/history", "/weight", "/foods", "/settings", "/settings/targets", "/settings/goal", "/settings/logging", "/settings/whoop", "/settings/apps", "/settings/apps?app=codex", "/settings/data", "/settings/data/import"];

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
        if (el.dataset.testid === "heat-cell" || el.closest("[data-testid=month-heatmap]")) continue; // the whole plot is the target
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
  await expect(page.getByTestId("month-heatmap")).toBeVisible();
  // The heat map leads the page, above the numbers.
  expect((await page.getByTestId("month-heatmap").boundingBox())!.y).toBeLessThan((await page.getByTestId("stat-kcal").boundingBox())!.y);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastBox = (await page.getByTestId("workouts").boundingBox())!;
  const bar = (await page.getByTestId("tab-bar").boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(bar.y);

  // + works from another screen, and a reload doesn't reopen it.
  await page.getByTestId("tab-bar").getByRole("link", { name: "Food", exact: true }).click();
  await expect(page).toHaveURL(/\/foods$/);
  await page.getByTestId("tab-bar").getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history$/);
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
  await expect(page.getByTestId("protein-eaten")).toContainText("≥40g eaten");
  await page.goto("/foods");
  await expect(page.getByTestId("entry").filter({ hasText: "Mystery" })).toContainText("Protein N/A");
  await expect(page.getByTestId("meal-lunch").getByTestId("meal-total")).toHaveText("900 kcal · protein ≥40g");
  await admin.from("targets").insert({ user_id: await userId(U), effective_from: addDays(today(), -30), kcal: 2000, protein_g: 160, source: "manual" });
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: await userId(U), log_date: addDays(today(), -3), meal: "lunch", name: "No idea", kcal: 1500, protein_g: null, source: "app" });
  await page.goto("/");
  // -1: 200 g (hit), -2: 50 g (below), -3: blank (no bar, left out of the average), today: 40 g so far.
  await page.getByRole("button", { name: "7-day avg" }).click();
  await expect(page.getByTestId("avg-protein-left")).toHaveText("125g");
  await page.goto("/history");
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
  await expect(cell(over).locator("[aria-hidden]")).toHaveCount(1);
  await expect(cell(addDays(today(), -1)).locator("[aria-hidden]")).toHaveCount(0);
  const a = (await cell(addDays(today(), -28)).boundingBox())!, b = (await cell(over).boundingBox())!;
  await page.mouse.move(a.x + 9, a.y + 9);
  await page.mouse.down();
  await expect(page.getByTestId("heat-detail")).toContainText("Nothing logged");
  await page.mouse.move(b.x + 9, b.y + 9, { steps: 6 });
  await expect(page.getByTestId("heat-detail")).toContainText("1,500 over");
  await page.mouse.up();
  await expect(page.getByTestId("heat-detail")).toContainText("1,500 over");

  await page.goto("/foods");
  await page.getByLabel("Pick a day").fill(over);
  await expect(page).toHaveURL(new RegExp(`date=${over}`));
  await expect(page.getByTestId("entry")).toContainText("Party");
  // Calendar and Food stay on the same day; tapping the tab you're in goes back to today.
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(new RegExp(`/\\?date=${over}$`));
  await expect(page.getByTestId("kcal-eaten")).toContainText("3,500 eaten");
  await page.getByRole("link", { name: "Food", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/foods\\?date=${over}$`));
  await page.getByRole("link", { name: "Food", exact: true }).click();
  await expect(page).toHaveURL(/\/foods$/);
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

test("text-first look: the date is words, and light or dark follows the phone", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 320, height: 568 }, colorScheme: "light" });
  const page = await ctx.newPage();
  await signIn(page, U);
  await page.goto("/?date=2026-09-23"); // the longest month name, with both arrows, on the smallest phone
  await expect(page.getByRole("navigation", { name: "Day" })).toContainText("September 23rd, 2026");
  await expect(page.getByTestId("day-title")).toHaveText("Wednesday");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page.getByRole("navigation", { name: "Day" })).toContainText("September 24th, 2026");

  const look = () => page.evaluate(() => { const c = getComputedStyle(document.body); return { bg: c.backgroundColor, cloth: c.backgroundImage }; });
  const light = await look();
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await look();
  expect(light.bg).toBe("rgb(246, 246, 243)");
  expect(dark.bg).toBe("rgb(27, 28, 30)");
  for (const [l, file] of [[light, "linen-light.webp"], [dark, "linen-dark.webp"]] as const) {
    expect(l.cloth).toContain(file);
    expect((await page.request.get(`/textures/${file}`)).status()).toBe(200);
  }
  await ctx.close();
});

test("month heat map: covers the month on screen; tap or slide to open a day", async ({ browser }) => {
  const uid = await userId(U);
  const food = (log_date: string, kcal: number) => ({ id: crypto.randomUUID(), user_id: uid, log_date, meal: "lunch", name: "Oct", kcal, protein_g: 10, source: "app" });
  await admin.from("targets").insert({ user_id: uid, effective_from: "2026-10-01", kcal: 2000, protein_g: 160, source: "manual" });
  await admin.from("entries").insert([food("2026-10-31", 1900), food("2026-10-05", 2500), food("2026-11-01", 1900)]);
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  const map = page.getByTestId("month-heatmap");
  const cell = (d: string) => map.locator(`[data-date="${d}"]`);

  // The current month: today is ringed, later days are only outlines.
  await expect(page.getByTestId("day-ring")).toHaveAttribute("data-day", today());
  const levels = await map.locator("[data-date]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-date")!, e.getAttribute("data-level")!]));
  for (const [d, level] of levels) expect(level === "future", d).toBe(d > today());
  // Tapping a day that hasn't come yet does nothing.
  const future = levels.filter(([, level]) => level === "future").at(-1);
  if (future) {
    await cell(future[0]).click();
    await expect(page.getByTestId("month-reading")).toHaveCount(0);
    await expect(page).toHaveURL((u) => !u.searchParams.has("date"));
  }

  await page.goto("/?date=2026-10-31");
  await expect(map.locator("[data-date]")).toHaveCount(31);
  await expect(cell("2026-10-31")).toHaveAttribute("data-level", "4");
  await expect(cell("2026-10-05")).toHaveAttribute("data-level", "over");

  // Tap opens the day and keeps the numbers you chose.
  await page.getByRole("button", { name: "7-day avg" }).click();
  await expect(page.getByTestId("averages")).toBeVisible();
  await cell("2026-10-05").click();
  await expect(page).toHaveURL(/date=2026-10-05$/);
  await expect(page.getByRole("button", { name: "7-day avg" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Day", exact: true }).click();
  await expect(page.getByTestId("kcal-eaten")).toHaveText("2,500 eaten / 2,000");

  // Slide: reads each day on the way, opens the one you let go on.
  const at = async (d: string) => { const b = (await cell(d).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  await page.mouse.move(...(await at("2026-10-12")));
  await page.mouse.down();
  await expect(page.getByTestId("month-reading")).toHaveText("October 12th · Nothing logged");
  await page.mouse.move(...(await at("2026-10-31")), { steps: 6 });
  await expect(page.getByTestId("month-reading")).toContainText("October 31st · 1,900 of 2,000 kcal");
  await expect(page).toHaveURL(/date=2026-10-05$/);
  await page.mouse.up();
  await expect(page).toHaveURL(/date=2026-10-31$/);

  // Stepping into November swaps the month. Keyboard: arrows move, Enter opens.
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(map.locator("[data-date]")).toHaveCount(30);
  await cell("2026-11-01").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/date=2026-11-08$/);
  await ctx.close();
});

test("Today header: date centered; five buttons; numbers fit the smallest phone", async ({ browser }) => {
  const uid = await userId(U);
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: uid, log_date: "2026-10-20", meal: "lunch", name: "Feast", kcal: 9000, protein_g: 0.5, fat_g: 120.4, carbs_g: 310, source: "app" });
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: uid, log_date: "2026-10-20", meal: "lunch", name: "Bite", kcal: 10, protein_g: 0, source: "app" });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 320, height: 640 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  // Left to right.
  expect(await page.getByTestId("tab-bar").locator("a, button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual(["Calendar", "Food", "Add food", "History", "Settings"]);
  const modes = (await page.getByRole("group", { name: "Numbers show" }).boundingBox())!;
  expect(Math.abs(modes.x + modes.width / 2 - 160)).toBeLessThan(2);
  for (const path of ["/", "/?date=2026-10-20"]) {
    await page.goto(path);
    const h = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(Math.abs(h.x + h.width / 2 - 160), path).toBeLessThan(2);
  }
  await expect(page.getByTestId("fat-left")).toHaveText("≥120g");
  const spill = await page.locator("[data-testid^=stat-]").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
  expect(spill).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await ctx.close();
});

test("saved settings stay on screen, so saving again keeps them", async ({ browser }) => {
  const S = "sage@e2e.test";
  expect((await resetUser(S, { invite: true })).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);

  // Setup: a refused field leaves the other choices alone.
  await page.waitForURL(/\/onboarding$/);
  await page.getByLabel("Sex", { exact: true }).selectOption("female");
  await page.getByLabel("Birth date").fill("2000-01-15");
  await page.getByLabel("Height feet").fill("9");
  await page.getByLabel("Weight", { exact: true }).fill("150");
  await page.getByLabel("Activity").selectOption("light");
  await page.getByLabel("Goal").selectOption("maintain");
  await page.getByRole("button", { name: "Start logging" }).click();
  await expect(page.getByText(/Height looks off/)).toBeVisible();
  await expect(page.getByLabel("Sex", { exact: true })).toHaveValue("female");
  await expect(page.getByLabel("Goal")).toHaveValue("maintain");
  await page.getByLabel("Height feet").fill("5");
  await page.getByRole("button", { name: "Start logging" }).click();
  await page.waitForURL((u) => u.pathname === "/");

  const uid = await userId(S);
  const stored = async () => (await admin.from("profiles").select("goal, goal_adjust_kcal, activity_level, weight_unit, day_end_hour").eq("user_id", uid).single()).data;

  await page.goto("/settings/goal");
  await page.getByLabel("Goal").selectOption("bulk");
  await page.getByLabel("Activity").selectOption("moderate");
  await page.getByLabel(/Daily surplus/).fill("300");
  for (let i = 0; i < 2; i++) {
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: "Save goal" }).click();
    await saved;
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save goal" })).toBeEnabled();
    await expect(page.getByLabel("Goal")).toHaveValue("bulk");
    await expect(page.getByLabel("Activity")).toHaveValue("moderate");
    expect(await stored()).toMatchObject({ goal: "bulk", goal_adjust_kcal: 300, activity_level: "moderate" });
  }
  // A new protein rule starts empty: "1" per lb must not become 1 gram a day.
  await page.getByLabel("Protein rule").selectOption("fixed");
  await expect(page.getByLabel("Grams / day")).toHaveValue("");

  await page.goto("/settings/logging");
  await page.getByLabel("Weight unit").selectOption("kg");
  await page.getByLabel("Day ends at").selectOption("0");
  for (let i = 0; i < 2; i++) {
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByRole("button", { name: "Save logging" }).click();
    await saved;
    await expect(page.getByRole("button", { name: "Save logging" })).toBeEnabled();
    await expect(page.getByLabel("Weight unit")).toHaveValue("kg");
    expect(await stored()).toMatchObject({ weight_unit: "kg", day_end_hour: 0 });
  }
  await ctx.close();
});

test("equal weigh-ins, meal names, Back after adding, ranges and managing foods from a past day", async ({ browser }) => {
  const uid = await userId(U);
  const past = addDays(today(), -3);
  await admin.from("weigh_ins").delete().eq("user_id", uid);
  expect((await admin.from("weigh_ins").insert([0, -1].map((d) => ({ id: crypto.randomUUID(), user_id: uid, log_date: addDays(today(), d), weight_kg: 80 })))).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, U);

  // The same weight twice still draws a chart with a scale.
  await page.goto("/weight");
  await expect(page.locator("figure svg circle").first()).toBeVisible();
  expect(await page.locator("figure svg").first().evaluate((s) => s.outerHTML.includes("NaN"))).toBe(false);

  // Changing the range keeps your place on History.
  await page.goto("/history");
  await page.getByRole("link", { name: "30 days" }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.getByRole("link", { name: "30 days" }).click();
  await expect(page).toHaveURL(/range=30$/);
  await expect(page.getByRole("link", { name: "30 days" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(250);

  // + from History, close it, look at Weight, go Back: the sheet stays closed.
  await page.getByTestId("add-food").click();
  await expect(page.getByRole("dialog", { name: "Add food" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("weight-line").click();
  await expect(page).toHaveURL(/\/weight$/);
  await page.goBack();
  await expect(page.getByTestId("day-title")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Managing foods stays on the day you were on.
  await page.goto(`/foods?date=${past}`);
  await page.getByTestId("add-food").click();
  await page.getByRole("dialog").getByRole("button", { name: "Manage foods" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Saved foods" })).toBeInViewport();
  await expect(page).toHaveURL(new RegExp(`date=${past}$`));
  await page.goto(`/?date=${past}`);
  await page.getByTestId("add-food").click();
  await page.getByRole("dialog").getByRole("link", { name: "Manage foods" }).click();
  await expect(page).toHaveURL(new RegExp(`/foods\\?date=${past}$`));

  // The meal editor shows each food's name beside its servings.
  await page.getByRole("button", { name: "+ New meal" }).click();
  await page.getByLabel("Add a food to this meal").selectOption({ label: "Oats" });
  expect((await page.getByTestId("meal-items").getByText("Oats").boundingBox())!.width).toBeGreaterThan(100);
  await ctx.close();
});

test("desktop: menu on the left, two columns, settings beside their list; the phone keeps its layout", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 1440, height: 800 } });
  const page = await ctx.newPage();
  await signIn(page, U);
  const box = async (l: Locator) => (await l.boundingBox())!;

  // The bar's five links stand on the left with their names, adding food first.
  const menu = page.getByTestId("tab-bar");
  for (const name of ["Add food", "Calendar", "Food", "History", "Settings"]) await expect(menu.getByText(name, { exact: true })).toBeVisible();
  expect((await box(menu.getByText("Add food"))).y).toBeLessThan((await box(menu.getByText("Calendar"))).y);
  expect((await box(menu)).x + (await box(menu)).width).toBeLessThanOrEqual((await box(page.getByRole("heading", { level: 1 }))).x);

  // Month left, numbers right, and the page fits the window.
  const month = page.getByTestId("month-heatmap");
  await expect(month).toBeVisible();
  expect((await box(month)).x + (await box(month)).width).toBeLessThan((await box(page.getByTestId("stat-kcal"))).x);
  for (const path of PAGES) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBe(0);
    await expect(menu.locator("[aria-current=page]")).toHaveCount(1);
  }

  // The first Tab offers the menu.
  await page.goto("/");
  await expect(month).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Go to menu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("add-food")).toBeFocused();

  // A mouse reads a day by passing over it.
  await month.locator(`[data-date="${today()}"]`).hover();
  await expect(page.getByTestId("month-reading")).toContainText("kcal");
  await page.mouse.move(1300, 780);
  await expect(page.getByTestId("month-reading")).toHaveCount(0);

  // Letting go of the mouse outside a sheet keeps it, and what was typed; a click outside closes it.
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog", { name: "Quick add" });
  await sheet.getByLabel("Calories").fill("450");
  const field = await box(sheet.getByLabel("Calories"));
  await page.mouse.move(field.x + 20, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(60, 700, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  await expect(sheet.getByLabel("Calories")).toHaveValue("450");
  await page.mouse.click(60, 700);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Settings opens its first page beside the list, and saving updates the list.
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/targets$/);
  await page.getByRole("link", { name: /^Logging/ }).click();
  await expect(page.getByRole("heading", { name: "Logging" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Logging/ })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Weight unit").selectOption("kg");
  await page.getByRole("button", { name: "Save logging" }).click();
  await expect(page.getByRole("link", { name: /^Logging/ })).toContainText("kg");

  // On a phone it is the list, or the page opened from it.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("link", { name: /^Logging/ })).toBeHidden();
  await page.locator("header").getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("link", { name: /^Logging/ })).toContainText("kg");
  // It starts at the top, also on a short phone after scrolling another screen.
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto("/history");
  await page.evaluate(() => window.scrollTo(0, 400));
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeInViewport({ ratio: 1 });
  await expect(menu.getByText("Calendar", { exact: true })).toBeHidden();
  await ctx.close();
});
