import { expect, test, type Page } from "@playwright/test";
import { admin, onboard, resetUser, signIn, userId } from "./helpers";
import { xlsx } from "./xlsx";

// Import from Excel against the real local database: read, review, import, import again, undo.
const LA = "America/Los_Angeles";
const M = "mia@e2e.test";
const N = "noa@e2e.test";
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const HEAD = ["Date", "Meal", "Food", "Portion", "Status", "Calories", "Protein (g)", "Fat (g)", "Carbs (g)", "Entry ID", "Notes"];
const FILE = {
  Summary: [["My tracker"], ["Metric", "Consumed", "Target low", "Target high"], ["Calories", 0, 2300, 2300], ["Protein (g)", 0, 140, 140]],
  "Food log": [
    HEAD,
    [day("2026-09-08"), "Lunch", "Rice bowl", "1 bowl", "Consumed", 510, 31.5, 12.4, 62, "a-1", "No beans"],
    [46273, "Meal", "Bar", null, "Consumed", 200, 20, null, null, "a-2", null], // a date stored as a number
    [day("2026-09-08"), "Drink", "Bar", null, "Consumed", 200, 20, null, null, "a-3", null],
    [day("2026-09-09"), "Dinner", "Half a day", null, "Consumed", 300, 10, 10, 10, "a-4", null],
    [day("2026-09-10"), "Dinner", "Soup", null, "Planned", 300, 10, 10, 10, "a-5", null],
    [day("2026-09-11"), "Dinner", "Fish", null, "Consumed", 500, 40, 10, 10, "a-6", null],
  ],
  "Check-ins": [["Date reported", "Weight (lb)"], [day("2026-09-07"), 181.5], [day("2026-09-11"), 180]],
  Days: [["Coverage"], ["Date", "Status used"], [day("2026-09-08"), "Tracked"], [day("2026-09-09"), "Partial"]],
};
const pick = (page: Page) => page.getByTestId("import-file").setInputFiles({ name: "log.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsx(FILE) });
const group = (page: Page, text: string) => page.getByTestId("import-group").filter({ hasText: text });
const live = async (uid: string) => (await admin.from("entries").select("name, meal, log_date, kcal, protein_g, fat_g, notes, source").eq("user_id", uid).is("deleted_at", null).order("log_date").order("logged_at")).data!;

test("import an Excel log: review it, add it once, undo it", async ({ browser }) => {
  expect((await resetUser(M, { invite: true })).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, M);
  await onboard(page);
  const uid = await userId(M);
  await page.goto("/settings/data");
  await page.getByRole("link", { name: "Import from Excel" }).click();
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
  await page.getByTestId("import-file").setInputFiles({ name: "x.xlsx", mimeType: "application/zip", buffer: Buffer.from("not a file") });
  await expect(page.getByTestId("import-outcome")).toContainText("Couldn't read that file");

  await pick(page);
  await expect(group(page, "Food").first()).toContainText("4 to add");
  await expect(group(page, "Weight")).toContainText("2 to add");
  await expect(group(page, "marked incomplete")).toContainText("Food on 1 day marked incomplete");
  await expect(group(page, "Not eaten")).toContainText("1");
  await expect(page.getByTestId("import-goal")).toContainText("2,300 kcal · 140g protein");
  // Nothing is saved, and Import waits for the one thing the file doesn't say.
  await page.getByRole("button", { name: "Import 6" }).click();
  expect(await live(uid)).toHaveLength(0);
  await page.getByLabel(/Which meal is “Meal”/).selectOption("breakfast");
  await page.getByRole("button", { name: "Import 6" }).click();
  await expect(page.getByTestId("import-outcome")).toHaveText("Added 4 foods, 2 weights, and 1 daily goal.");
  expect(await live(uid)).toEqual([
    { name: "Rice bowl", meal: "lunch", log_date: "2026-09-08", kcal: 510, protein_g: 31.5, fat_g: 12.4, notes: "1 bowl. No beans", source: "app" },
    { name: "Bar", meal: "breakfast", log_date: "2026-09-08", kcal: 200, protein_g: 20, fat_g: null, notes: null, source: "app" },
    { name: "Bar", meal: "snack", log_date: "2026-09-08", kcal: 200, protein_g: 20, fat_g: null, notes: null, source: "app" },
    { name: "Fish", meal: "dinner", log_date: "2026-09-11", kcal: 500, protein_g: 40, fat_g: 10, notes: null, source: "app" },
  ]);
  const { data: goals } = await admin.from("targets").select("effective_from, kcal, protein_g").eq("user_id", uid).order("effective_from").limit(1);
  expect(goals).toEqual([{ effective_from: "2026-09-07", kcal: 2300, protein_g: 140 }]);

  // The same file again: only the day that was left out is new, also when a food has moved to another day since.
  await admin.from("entries").update({ log_date: "2026-10-20", updated_at: new Date().toISOString() }).eq("user_id", uid).eq("name", "Fish");
  await pick(page);
  await expect(page.getByTestId("import-review")).toContainText("Nothing new to add.");
  await expect(page.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
  await group(page, "marked incomplete").locator("summary").click();
  await page.getByLabel("Add these too").check();
  await page.getByRole("button", { name: "Import 1" }).click();
  await expect(page.getByTestId("import-outcome")).toHaveText("Added 1 food.");
  expect(await live(uid)).toHaveLength(5);

  // Undo the first import. The food moved since stays, and so does the second import.
  const first = page.getByTestId("past-import").filter({ hasText: "4 foods, 2 weights, and 1 daily goal" });
  await first.getByRole("button", { name: /^Undo import of/ }).click();
  await first.getByRole("button", { name: "Undo import", exact: true }).click();
  await expect(first).toHaveCount(0);
  await expect(page.getByTestId("undo-outcome")).toHaveText("Import undone. 6 rows removed, and 1 you changed since stays.");
  expect((await live(uid)).map((e) => e.name)).toEqual(["Half a day", "Fish"]);
  expect((await admin.from("weigh_ins").select("log_date").eq("user_id", uid).lt("log_date", "2026-11-01")).data).toEqual([]);
  await ctx.close();
});

test("import leaves the app's own food and weights alone", async ({ browser }) => {
  expect((await resetUser(N, { invite: true })).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await signIn(page, N);
  await onboard(page);
  const uid = await userId(N);
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: uid, log_date: "2026-09-11", meal: "lunch", name: "Typed in the app", kcal: 640 });
  await admin.from("weigh_ins").insert({ id: crypto.randomUUID(), user_id: uid, log_date: "2026-09-11", weight_kg: 80 });
  await page.goto("/settings/data/import");
  await pick(page);
  await expect(group(page, "already logged in the app")).toContainText("Food on 1 day already logged in the app");
  await expect(group(page, "Weight")).toContainText("1 to add");
  await page.getByLabel(/Which meal is “Meal”/).selectOption("snack");
  // Something gets logged while the file is being checked, so what's on screen is no longer true: nothing is saved.
  const meanwhile = crypto.randomUUID();
  await admin.from("entries").insert({ id: meanwhile, user_id: uid, log_date: "2026-09-08", meal: "lunch", name: "Rice, typed", kcal: 510 });
  await page.getByRole("button", { name: "Import 4" }).click();
  await expect(page.getByTestId("import-outcome")).toHaveText("Your log changed while you were checking the file, so this wasn't imported. Choose the file again.");
  expect((await live(uid)).map((e) => e.name)).toEqual(["Rice, typed", "Typed in the app"]);
  await admin.from("entries").delete().eq("id", meanwhile);
  await pick(page);
  await page.getByLabel(/Which meal is “Meal”/).selectOption("snack");
  await page.getByRole("button", { name: "Import 4" }).click();
  await expect(page.getByTestId("import-outcome")).toHaveText("Added 3 foods, 1 weight, and 1 daily goal.");
  expect((await live(uid)).filter((e) => e.log_date === "2026-09-11").map((e) => e.name)).toEqual(["Typed in the app"]);
  expect((await admin.from("weigh_ins").select("weight_kg").eq("user_id", uid).eq("log_date", "2026-09-11").single()).data).toEqual({ weight_kg: 80 });
  await ctx.close();
});
