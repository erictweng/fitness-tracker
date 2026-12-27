import { expect, test, type Browser, type Page } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { admin, localDate, onboard, openWorkouts, resetUser, signIn, userId } from "./helpers";

const LA = "America/Los_Angeles";
const V = "motion@e2e.test";
const today = () => { const n = localDate(new Date(), LA); return n.hour < 3 ? addDays(n.date, -1) : n.date; };
const back = (n: number) => addDays(today(), -n);
const tab = (page: Page, name: string) => page.getByTestId("tab-bar").getByRole("link", { name, exact: true }).click();
const eaten = (page: Page) => page.getByTestId("kcal-eaten");

async function open(browser: Browser, o: { reducedMotion?: "reduce" } = {}) {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 }, ...o });
  const page = await ctx.newPage();
  await signIn(page, V);
  return page;
}
/** The save reaches the server only after `ms`. */
const slowSaves = (page: Page, ms: number) => page.route("**/*", async (r) => {
  if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, ms));
  await r.continue().catch(() => {});
});
async function quickAdd(page: Page, f: { name?: string; kcal: string; protein?: string }) {
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog", { name: "Quick add" });
  if (f.name) await sheet.getByLabel("Name (optional)").fill(f.name);
  await sheet.getByLabel("Calories").fill(f.kcal);
  await sheet.getByLabel(/^Protein g/).fill(f.protein ?? "10");
  await sheet.getByRole("button", { name: "Save" }).click();
  return sheet;
}
/** Every different text `testId` shows from now on, frame by frame. */
const watch = (page: Page, testId: string) => page.evaluate((id) => {
  const w = window as unknown as { seen: string[] };
  w.seen = [];
  const f = () => { const t = document.querySelector(`[data-testid=${id}]`)?.textContent ?? "gone"; if (w.seen.at(-1) !== t) w.seen.push(t); requestAnimationFrame(f); };
  f();
}, testId);
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen);

test.describe.configure({ mode: "serial" });

test("saving: the sheet closes and the number moves before the server answers, and never dips back", async ({ browser }) => {
  await resetUser(V, { invite: true });
  const first = await (await browser.newContext({ timezoneId: LA })).newPage();
  await signIn(first, V);
  await onboard(first);
  await first.context().close();
  const uid = await userId(V);
  await admin.from("foods").insert([{ user_id: uid, name: "Oats", kcal: 150, protein_g: 5, serving_label: "1 cup" }, { user_id: uid, name: "Doomed", kcal: 90, protein_g: 5, serving_label: "1 cup" }]);
  await admin.from("entries").insert([[1, 3400, 210.5], [2, 900, 40]].map(([d, kcal, protein_g]) => ({ id: crypto.randomUUID(), user_id: uid, log_date: back(d), meal: "lunch", name: `Day ${d}`, kcal, protein_g, source: "app" })));

  await admin.from("targets").insert({ user_id: uid, effective_from: back(30), kcal: 2200, protein_g: 170, source: "manual" });

  const page = await open(browser);
  await page.goto("/");
  await expect(eaten(page)).toContainText("0 eaten");
  await slowSaves(page, 1500);
  await watch(page, "kcal-eaten");
  const sheet = await quickAdd(page, { name: "Toast", kcal: "300" });
  await expect(eaten(page)).toContainText("300 eaten", { timeout: 700 });
  await expect(sheet).toHaveCount(0, { timeout: 700 });
  // Not stuck waiting: another tab opens, and shows it too.
  await tab(page, "Food");
  await expect(page.getByTestId("entry")).toContainText("Toast", { timeout: 1000 });
  await tab(page, "Calendar");
  await expect(eaten(page)).toContainText("300 eaten");
  await expect.poll(async () => (await admin.from("entries").select("id").eq("user_id", uid).eq("name", "Toast")).data?.length).toBe(1);
  await page.waitForTimeout(1500);
  await expect(eaten(page)).toContainText("300 eaten");

  // A saved food, staying put: 300, then 450, and nothing else on any frame.
  await watch(page, "kcal-eaten");
  await page.getByTestId("add-food").click();
  await page.getByTestId("food-option").filter({ hasText: "Oats" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 700 });
  await page.waitForTimeout(3000);
  expect((await seen(page)).map((t) => t.split(" ")[0])).toEqual(["300", "450"]);
  await page.context().close();
});

test("a refused save puts the number back and reopens the sheet with what you typed; fixing it saves once", async ({ browser }) => {
  const uid = await userId(V);
  const page = await open(browser);
  await page.goto("/");
  await expect(eaten(page)).toContainText("450 eaten");
  await admin.from("profiles").update({ require_fat: true }).eq("user_id", uid); // changed elsewhere: this page doesn't know
  await slowSaves(page, 600);
  await watch(page, "kcal-eaten");
  await quickAdd(page, { name: "Soup", kcal: "220", protein: "12" });
  const again = page.getByRole("dialog", { name: "Quick add" });
  await expect(again.getByText("Required.")).toBeVisible();
  expect((await seen(page)).map((t) => t.split(" ")[0])).toEqual(["450", "670", "450"]);
  await expect(again.getByLabel("Name (optional)")).toHaveValue("Soup");
  await expect(again.getByLabel("Calories")).toHaveValue("220");
  await expect(again.getByLabel(/^Protein g/)).toHaveValue("12");
  await again.getByLabel(/^Fat g/).fill("8");
  await again.getByRole("button", { name: "Save" }).click();
  await again.getByRole("button", { name: "Save" }).click({ timeout: 500 }).catch(() => {}); // the "macros don't add up" check may ask twice
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(eaten(page)).toContainText("670 eaten");
  await expect.poll(async () => (await admin.from("entries").select("fat_g").eq("user_id", uid).eq("name", "Soup")).data).toEqual([{ fat_g: 8 }]);
  await admin.from("profiles").update({ require_fat: false }).eq("user_id", uid);
  await page.context().close();
});

test("a save that fails after you left still tells you, and Fix reopens it", async ({ browser }) => {
  const uid = await userId(V);
  const page = await open(browser);
  await page.goto(`/?date=${back(2)}`);
  await expect(eaten(page)).toContainText("900 eaten");
  await page.getByTestId("add-food").click();
  await page.getByTestId("food-option").filter({ hasText: "Doomed" }).click();
  await page.getByLabel("Amount").fill("2");
  await admin.from("foods").delete().eq("user_id", uid).eq("name", "Doomed");
  await slowSaves(page, 1000);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(eaten(page)).toContainText("1,080 eaten");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await tab(page, "History");
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByTestId("save-failed")).toContainText("Couldn't save Doomed");
  await page.getByTestId("save-failed").getByRole("link", { name: "Fix" }).click();
  const sheet = page.getByRole("dialog", { name: "Add food" });
  await expect(sheet.getByText("That food is gone.")).toBeVisible();
  await expect(sheet.getByLabel("Amount")).toHaveValue("2");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
  await tab(page, "History");
  await expect(page.getByTestId("save-failed")).toHaveCount(0);
  await page.context().close();
});

test("closing the app right after Save loses nothing and saves once", async ({ browser }) => {
  const uid = await userId(V);
  const page = await open(browser);
  const count = async (name: string) => (await admin.from("entries").select("id").eq("user_id", uid).eq("name", name)).data?.length;
  await page.goto(`/foods?date=${back(3)}`);

  // The save never reaches the server before the app goes away.
  let held = 0;
  await page.route("**/*", (r) => (r.request().method() === "POST" ? void (held += 1) : r.continue()));
  await quickAdd(page, { name: "Never sent", kcal: "111" });
  await expect.poll(() => held).toBe(1);
  await expect(page.getByTestId("entry")).toContainText("Never sent");
  await expect(page.getByTestId("pending-banner")).toHaveCount(0); // it's being sent, not waiting for signal
  expect(await count("Never sent")).toBe(0);
  await page.reload();
  await page.unrouteAll();
  // The resend on load may have been held too; the next load sends it.
  await page.reload();
  await expect(page.getByTestId("entry").filter({ hasText: "Never sent" })).toHaveCount(1);
  await expect(page.getByTestId("pending-banner")).toHaveCount(0);
  expect(await count("Never sent")).toBe(1);

  // It did reach the server, but the app closed before hearing back: sent again, stored once.
  await page.route("**/*", async (r) => { if (r.request().method() === "POST") { await r.fetch(); } else await r.continue(); });
  await quickAdd(page, { name: "No answer", kcal: "222" });
  await expect.poll(() => count("No answer")).toBe(1);
  await page.unrouteAll();
  await page.reload();
  await expect(page.getByTestId("entry").filter({ hasText: "No answer" })).toHaveCount(1);
  await page.waitForTimeout(1000);
  expect(await count("No answer")).toBe(1);
  expect(await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.startsWith("ft-queue") && v !== "[]"))).toEqual([]);
  await page.context().close();
});

test("reloading while a save is landing still shows the food", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/foods?date=${back(4)}`);
  for (let i = 1; i <= 6; i++) {
    let held = 0;
    await page.route("**/*", (r) => (r.request().method() === "POST" ? void (held += 1) : r.continue()));
    await quickAdd(page, { name: `Race ${i}`, kcal: "100" });
    await expect.poll(() => held).toBe(1);
    await page.unrouteAll(); // lets the save go, just as the page reloads
    await page.reload();
    await expect(page.getByTestId("entry").filter({ hasText: "Race" })).toHaveCount(i);
  }
  await page.context().close();
});

test("editing food: shows at once, comes back with the reason if refused, and a delete stays deleted", async ({ browser }) => {
  const uid = await userId(V);
  const page = await open(browser);
  await page.goto(`/foods?date=${back(2)}`);
  await slowSaves(page, 800);
  await page.getByTestId("entry").click();
  let edit = page.getByRole("dialog", { name: "Edit" });
  await edit.getByLabel("Calories").fill("950");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("entry")).toContainText("950", { timeout: 700 });
  await expect.poll(async () => (await admin.from("entries").select("kcal").eq("user_id", uid).eq("name", "Day 2")).data?.map((r) => Number(r.kcal))).toEqual([950]);

  await admin.from("profiles").update({ require_carbs: true }).eq("user_id", uid);
  await page.waitForTimeout(800);
  await page.getByTestId("entry").click();
  edit = page.getByRole("dialog", { name: "Edit" });
  await edit.getByLabel("Calories").fill("999");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByText("Required.")).toBeVisible();
  await expect(edit.getByLabel("Calories")).toHaveValue("999");
  await expect(page.getByTestId("entry")).toContainText("950");
  await admin.from("profiles").update({ require_carbs: false }).eq("user_id", uid);
  await edit.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("entry")).toHaveCount(0);
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("entry")).toHaveCount(0);
  await page.context().close();
});

test("one sheet, swapped in place: add food to quick add, workouts to edit, and back", async ({ browser }) => {
  const page = await open(browser);
  await page.goto("/");
  await page.getByTestId("add-food").click();
  await page.evaluate(() => { (window as unknown as { d: Element }).d = document.querySelector("dialog")!; });
  const kept = () => page.evaluate(() => (window as unknown as { d: HTMLDialogElement }).d.open && document.querySelectorAll("dialog").length === 1);
  await page.getByTestId("quick-add").click();
  await expect(page.getByRole("dialog", { name: "Quick add" }).getByLabel("Calories")).toBeFocused();
  expect(await kept()).toBe(true);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Add food" }).getByTestId("quick-add")).toBeVisible();
  expect(await kept()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await admin.from("workouts").insert({ id: crypto.randomUUID(), user_id: await userId(V), log_date: today(), type: "Run", minutes: 30, source: "app" });
  await page.reload();
  await openWorkouts(page);
  await page.getByTestId("workout").click();
  await page.getByRole("dialog", { name: "Edit workout" }).getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog", { name: "Workouts" })).toBeVisible();
  await page.context().close();
});

test("over is spelled out; the outline and underline sit where they should; nothing is left behind", async ({ browser }) => {
  const page = await open(browser);
  await page.goto("/");
  await page.getByRole("link", { name: "Previous day" }).click();
  await expect(page.getByTestId("kcal-label")).toHaveText("Calories over");
  await expect(page.getByTestId("kcal-left")).not.toContainText("-");
  await expect(page.getByTestId("protein-label")).toHaveText("Protein over");

  for (const n of [1, 2]) {
    if (back(n).slice(0, 7) !== today().slice(0, 7)) continue;
    await page.locator(`[data-testid=month-heatmap] [data-date="${back(n)}"]`).click();
    await expect(page.getByTestId("day-ring")).toHaveAttribute("data-day", back(n));
    await page.waitForTimeout(400);
    const [ring, cell] = [await page.getByTestId("day-ring").boundingBox(), await page.locator(`[data-testid=month-heatmap] button[data-date="${back(n)}"]`).boundingBox()];
    for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(ring![k] - cell![k]), k).toBeLessThan(1);
  }

  // Tap everything quickly, then let it settle.
  for (const m of ["7-day avg", "30-day avg", "Day", "30-day avg"]) await page.getByRole("button", { name: m, exact: true }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("link", { name: "Previous day" }).click();
  for (const t of ["Food", "History", "Settings", "Calendar"]) await tab(page, t);
  await expect(page.getByTestId("averages")).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.locator("[data-ghost]")).toHaveCount(0);
  const on = (await page.getByRole("button", { name: "30-day avg" }).boundingBox())!, line = (await page.locator(".choice-line").boundingBox())!;
  expect(line.x).toBeGreaterThanOrEqual(on.x);
  expect(line.x + line.width).toBeLessThanOrEqual(on.x + on.width);
  expect(line.width).toBeGreaterThan(on.width / 2);
  await page.context().close();
});

test("settings pages are loaded ahead; Archive is inside the food, with Undo; reduced motion moves nothing", async ({ browser }) => {
  const page = await open(browser, { reducedMotion: "reduce" });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.route(/_rsc=/, (r) => r.abort());
  await page.getByRole("link", { name: /^Daily targets/ }).click();
  await expect(page.getByRole("heading", { name: "Daily targets" })).toBeVisible();
  await page.unroute(/_rsc=/);

  await page.goto("/foods");
  const foods = page.getByTestId("manage-foods");
  await expect(foods.getByText("Archive")).toHaveCount(0);
  await foods.getByRole("button", { name: /Oats/ }).click();
  await page.getByRole("dialog", { name: "Edit food" }).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByTestId("archive-toast")).toContainText("Archived Oats");
  await expect(foods.getByText("Oats")).toHaveCount(0);
  await page.getByTestId("archive-toast").getByRole("button", { name: "Undo" }).click();
  await expect(foods.getByText("Oats")).toBeVisible();
  await expect(page.getByTestId("archive-toast")).toHaveCount(0);

  await page.evaluate(() => {
    const w = window as unknown as { ghosts: number };
    w.ghosts = 0;
    new MutationObserver(() => { w.ghosts += document.querySelectorAll("[data-ghost]").length; }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("link", { name: "Previous day" }).click();
  await tab(page, "Calendar");
  await expect(page.getByTestId("month-heatmap")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { ghosts: number }).ghosts)).toBe(0);
  await page.context().close();
});

test("desktop: workouts are a list, the outline fits its square, saving is instant, and the menu never moves", async ({ browser }) => {
  const uid = await userId(V);
  await admin.from("workouts").delete().eq("user_id", uid);
  await admin.from("workouts").insert({ id: crypto.randomUUID(), user_id: uid, log_date: today(), type: "Row", minutes: 20, source: "app" });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 1440, height: 800 } });
  const page = await ctx.newPage();
  await signIn(page, V);

  // The list is on the page, under the month. Editing opens straight away, with no list to go back to.
  const wide = page.getByTestId("workouts-wide");
  await expect(wide).toBeVisible();
  await expect(page.getByTestId("month-heatmap")).toBeVisible();
  await expect(page.getByTestId("workouts-line")).toBeHidden();
  const month = (await page.getByTestId("month-heatmap").boundingBox())!, list = (await wide.boundingBox())!;
  expect(list.y).toBeGreaterThan(month.y + month.height);
  expect(Math.abs(list.x - month.x)).toBeLessThan(2);
  await wide.getByRole("button", { name: /^Row/ }).click();
  const edit = page.getByRole("dialog", { name: "Edit workout" });
  await expect(edit.getByRole("button", { name: "Back" })).toHaveCount(0);
  await edit.getByRole("button", { name: "Delete" }).click();
  await expect(wide.getByText("None logged.")).toBeVisible();
  await page.getByTestId("workout-undo").getByRole("button", { name: "Undo" }).click();
  await expect(wide.getByRole("button", { name: /^Row/ })).toBeVisible();

  for (const day of [today(), back(1)]) {
    const cell = page.locator(`[data-testid=month-heatmap] button[data-date="${day}"]`);
    if (!(await cell.count())) continue; // the 1st: yesterday is on another page
    await cell.click();
    await expect(page.getByTestId("day-ring")).toHaveAttribute("data-day", day);
    await page.waitForTimeout(400);
    const [ring, square] = [(await page.getByTestId("day-ring").boundingBox())!, (await cell.boundingBox())!];
    for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(ring[k] - square[k]), `${day} ${k}`).toBeLessThan(1);
  }

  await page.goto("/");
  const before = Number((await eaten(page).innerText()).split(" ")[0].replace(",", ""));
  await slowSaves(page, 1200);
  const sheet = await quickAdd(page, { name: "Desk snack", kcal: "120" });
  await expect(eaten(page)).toContainText(`${(before + 120).toLocaleString("en-US")} eaten`, { timeout: 700 });
  await expect(sheet).toHaveCount(0, { timeout: 700 });

  // Watch the menu on every frame while going everywhere.
  await page.evaluate(() => {
    const w = window as unknown as { spots: Set<string> };
    w.spots = new Set();
    const f = () => {
      const nav = document.querySelector("[data-testid=tab-bar]");
      if (nav) {
        const r = nav.getBoundingClientRect();
        let o = 1;
        for (let e: Element | null = nav; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
        w.spots.add(`${Math.round(r.x)},${Math.round(r.y)},${o}`);
      }
      requestAnimationFrame(f);
    };
    f();
  });
  for (const name of ["Food", "History", "Settings"]) { await tab(page, name); await page.waitForTimeout(500); }
  await expect(page).toHaveURL(/\/settings\/targets$/);
  await page.getByRole("link", { name: /^Logging/ }).click();
  await expect(page.getByRole("heading", { name: "Logging" })).toBeVisible();
  await tab(page, "Calendar");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { spots: Set<string> }).spots.size)).toBe(1);
  await expect(page.locator("[data-ghost]")).toHaveCount(0);
  await ctx.close();
});
