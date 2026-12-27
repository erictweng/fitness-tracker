import { expect, test } from "@playwright/test";
import { addDays } from "../src/lib/domain/day";
import { admin, localDate, onboard, openWorkouts, resetUser, signIn, userId } from "./helpers";

const LA = "America/Los_Angeles";
const S = "failed-saves@e2e.test";
const today = () => { const n = localDate(new Date(), LA); return n.hour < 3 ? addDays(n.date, -1) : n.date; };
const NO_ANSWER = "That didn't go through. Check your connection and try again.";

test("no signal: saves and deletes say so, and nothing typed or listed is lost", async ({ browser }) => {
  await resetUser(S, { invite: true });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await onboard(page);
  const uid = await userId(S);
  await admin.from("workouts").insert({ id: crypto.randomUUID(), user_id: uid, log_date: today(), type: "Push day", minutes: 45, source: "app" });
  const lost = page.getByTestId("load-error");

  await page.goto("/");
  await openWorkouts(page);
  await page.getByTestId("workout").click();
  await ctx.setOffline(true);
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("You're offline. Workouts need a connection.")).toBeVisible();
  await expect(page.getByTestId("workouts-line")).toContainText("Push day"); // still there
  await expect(page.getByTestId("workout-undo")).toHaveCount(0);
  await ctx.setOffline(false);

  await page.goto("/weight");
  await page.getByLabel("Weight", { exact: true }).fill("179.4");
  await ctx.setOffline(true);
  await page.getByRole("button", { name: "Save weigh-in" }).click();
  await expect(page.getByText(NO_ANSWER)).toBeVisible();
  await expect(page.getByLabel("Weight", { exact: true })).toHaveValue("179.4");
  await expect(lost).toHaveCount(0);
  await ctx.setOffline(false);
  await page.getByRole("button", { name: "Save weigh-in" }).click();
  await expect(page.getByTestId("latest-weight")).toHaveText("179.4");

  await page.goto("/foods");
  await page.getByRole("button", { name: "+ New food" }).click();
  const sheet = page.getByRole("dialog", { name: "New food" });
  await sheet.getByLabel("Name", { exact: true }).fill("Oat bowl");
  await sheet.getByLabel("Calories").fill("300");
  await sheet.getByLabel("Protein").fill("20");
  await ctx.setOffline(true);
  await sheet.getByRole("button", { name: "Save food" }).click();
  await expect(sheet.getByText(NO_ANSWER)).toBeVisible();
  await expect(sheet.getByLabel("Name", { exact: true })).toHaveValue("Oat bowl");
  await expect(lost).toHaveCount(0);
  await ctx.close();
});

test("targets changed twice in a day: the calendar and history use the last one", async ({ browser }) => {
  const uid = await userId(S);
  const at = (hh: number) => new Date(Date.now() + hh * 60_000).toISOString();
  await admin.from("targets").insert([
    { user_id: uid, effective_from: today(), kcal: 1900, protein_g: 150, source: "manual", created_at: at(1) },
    { user_id: uid, effective_from: today(), kcal: 2345, protein_g: 150, source: "manual", created_at: at(2) },
  ]);
  await admin.from("entries").insert({ id: crypto.randomUUID(), user_id: uid, log_date: today(), meal: "lunch", name: "Rice", kcal: 500, protein_g: 10, source: "app" });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, S);
  await expect(page.locator(`[data-testid=month-heatmap] [data-date="${today()}"]`)).toHaveAccessibleName(/500 of 2,345 kcal/);
  await page.goto("/history");
  await expect(page.getByTestId("heatmap")).toContainText("500 of 2,345 kcal");
  await ctx.close();
});
