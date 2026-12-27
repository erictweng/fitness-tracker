import { test } from "@playwright/test";
import { onboard, resetUser, signIn } from "./helpers";
import { localSupabaseEnv } from "./local-env";

// Phone screenshots for review. Opt-in: SCREENSHOTS_DIR=/abs/path npx playwright test e2e/screens.spec.ts
const dir = process.env.SCREENSHOTS_DIR;
test.skip(!dir, "set SCREENSHOTS_DIR to capture screenshots");

test("phone screenshots", async ({ browser }) => {
  await resetUser("erin@e2e.test", { invite: true });
  const ctx = await browser.newContext({ timezoneId: "America/Los_Angeles", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await signIn(page, "erin@e2e.test");
  await page.screenshot({ path: `${dir}/1-onboarding.png` });
  await onboard(page);
  await page.goto("/foods");
  for (const [name, serving, grams, kcal, p] of [["Greek yogurt", "1 cup", "", "150", "15"], ["Rice", "100 g", "100", "130", "2.7"], ["Chicken breast", "100 g", "100", "165", "31"]]) {
    await page.getByRole("button", { name: "+ New food" }).click();
    const d = page.getByRole("dialog", { name: "New food" });
    await d.getByLabel("Name").fill(name);
    await d.getByLabel("Serving (e.g. 1 cup)").fill(serving);
    if (grams) await d.getByLabel(/Serving weight g/).fill(grams);
    await d.getByLabel("Calories").fill(kcal);
    await d.getByLabel(/^Protein g/).fill(p);
    await d.getByRole("button", { name: "Save food" }).click();
    await d.waitFor({ state: "hidden" });
  }
  await page.getByRole("button", { name: "+ New meal" }).click();
  const m = page.getByRole("dialog", { name: "New meal" });
  await m.getByLabel("Meal name").fill("Chicken & rice");
  await m.getByLabel("Add a food to this meal").selectOption({ label: "Chicken breast" });
  await m.getByLabel("Add a food to this meal").selectOption({ label: "Rice" });
  await m.getByLabel("Servings of Chicken breast").fill("2");
  await m.getByLabel("Servings of Rice").fill("2");
  await m.getByRole("button", { name: "Save meal" }).click();
  await m.waitFor({ state: "hidden" });
  await page.screenshot({ path: `${dir}/5-foods.png`, fullPage: true });
  await page.goto("/");
  await page.getByTestId("add-food").click();
  await page.getByTestId("meals").getByRole("button", { name: /Chicken & rice/ }).click();
  await page.getByRole("button", { name: "Log meal" }).click();
  await page.getByTestId("add-food").click();
  await page.getByTestId("food-option").filter({ hasText: "Greek yogurt" }).first().click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByTestId("add-food").click();
  await page.screenshot({ path: `${dir}/3-add-sheet.png` });
  await page.getByTestId("food-option").filter({ hasText: "Rice" }).first().click();
  await page.getByLabel("Unit").selectOption("grams");
  await page.getByLabel("Amount").fill("180");
  await page.screenshot({ path: `${dir}/4-amount.png` });
  await page.getByRole("button", { name: "Close" }).click();
  await page.screenshot({ path: `${dir}/2-today.png` });
  await page.goto("/weight");
  for (let i = 9; i >= 1; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
    await page.getByLabel("Day", { exact: true }).fill(d);
    const v = (180 + 0.4 * i + (i % 3) * 0.3).toFixed(1);
    await page.getByLabel("Weight", { exact: true }).fill(v);
    await page.getByRole("button", { name: "Save weigh-in" }).click();
    await page.getByTestId("undo-toast").filter({ hasText: `Saved ${v}` }).waitFor();
  }
  await page.reload();
  await page.screenshot({ path: `${dir}/7-weight.png`, fullPage: true });
  await page.goto("/history");
  await page.screenshot({ path: `${dir}/8-history.png`, fullPage: true });
  await page.goto("/settings");
  await page.screenshot({ path: `${dir}/6-settings.png` });
  await page.goto("/settings/goal");
  await page.screenshot({ path: `${dir}/6b-settings-goal.png`, fullPage: true });
  await page.goto("/");
  await page.context().setOffline(true);
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const qa = page.getByRole("dialog", { name: "Quick add" });
  await qa.getByLabel("Name (optional)").fill("Protein bar");
  await qa.getByLabel("Calories").fill("210");
  await qa.getByLabel(/^Protein g/).fill("20");
  await qa.getByLabel("Notes (optional)").fill("from the gym vending machine");
  await qa.getByRole("button", { name: "Save" }).click();
  await page.getByTestId("pending-banner").waitFor();
  await page.screenshot({ path: `${dir}/9-offline.png` });
  await page.context().setOffline(false);
  await page.getByTestId("pending-banner").waitFor({ state: "detached" });

  // M4.5: a workout on Today, and the Claude consent screen.
  await page.getByTestId("workouts-line").click();
  const ws = page.getByRole("dialog", { name: "Add workout" });
  await ws.getByLabel("Type").fill("Push day");
  await ws.getByLabel("Minutes").fill("45");
  await ws.getByLabel("Calories burned (optional)").fill("250");
  await ws.getByRole("button", { name: "Save" }).click();
  await page.getByTestId("workouts-line").filter({ hasText: "Push day" }).click();
  await page.screenshot({ path: `${dir}/10-workouts.png` });
  await page.keyboard.press("Escape");
  const sb = localSupabaseEnv();
  const reg = await (await fetch(`${sb.API_URL}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: ["http://127.0.0.1:3999/callback"], token_endpoint_auth_method: "none" }),
  })).json();
  const auth = new URL(`${sb.API_URL}/auth/v1/oauth/authorize`);
  auth.search = new URLSearchParams({
    response_type: "code", client_id: reg.client_id, redirect_uri: "http://127.0.0.1:3999/callback",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", state: "s",
  }).toString();
  await page.goto(auth.toString());
  await page.getByTestId("consent-title").waitFor();
  await page.screenshot({ path: `${dir}/11-consent.png` });
  const evil = await (await fetch(`${sb.API_URL}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://evil.test/api/mcp/auth_callback"], token_endpoint_auth_method: "none" }),
  })).json();
  auth.search = new URLSearchParams({
    response_type: "code", client_id: evil.client_id, redirect_uri: "https://evil.test/api/mcp/auth_callback",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", state: "s",
  }).toString();
  await page.goto(auth.toString());
  await page.getByTestId("consent-blocked").waitFor();
  await page.screenshot({ path: `${dir}/13-consent-blocked.png` });
  await page.goto("/settings/claude");
  await page.getByTestId("connected-apps").scrollIntoViewIfNeeded();
  await page.getByTestId("connected-apps").screenshot({ path: `${dir}/12-settings-claude.png` });
  await ctx.close();
});

test("phone screenshots: WHOOP", async ({ browser }) => {
  const { addDays } = await import("../src/lib/domain/day");
  const { instantAt, localDate } = await import("./helpers");
  const LA = "America/Los_Angeles";
  const now = localDate(new Date(), LA);
  const today = now.hour < 3 ? addDays(now.date, -1) : now.date;
  const iso = (d: string, h: number, m = 0) => instantAt(d, h, m, LA).toISOString();
  const cycles = Array.from({ length: 10 }, (_, i) => {
    const d = addDays(today, -10 + i);
    return { id: i + 1, start: iso(d, 7), end: iso(addDays(d, 1), 6, 30), score_state: "SCORED", score: { kilojoule: 4184 * (2550 + ((i * 37) % 300)) / 1000 } };
  });
  cycles.push({ id: 99, start: iso(today, 6, 30), end: null as unknown as string, score_state: "SCORED", score: { kilojoule: 4184 * 1.42 } });
  const workouts = [{ id: "s-run", start: iso(today, 8), end: iso(today, 8, 34), sport_name: "running", score_state: "SCORED", score: { kilojoule: 1506, strain: 10.4 } }];
  await fetch("http://127.0.0.1:3199/__reset");
  await fetch("http://127.0.0.1:3199/__config", { method: "POST", body: JSON.stringify({ cycles, workouts }) });
  await resetUser("wes@e2e.test", { invite: true });
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await signIn(page, "wes@e2e.test");
  await onboard(page);
  await page.goto("/settings/whoop");
  await page.getByTestId("whoop-settings").screenshot({ path: `${dir}/14-whoop-connect.png` });
  await page.getByTestId("whoop-connect").click();
  await page.waitForURL(/whoop=connected/);
  await page.getByTestId("whoop-settings").screenshot({ path: `${dir}/15-whoop-connected.png` });
  await page.goto("/");
  await page.getByTestId("add-food").click();
  await page.getByTestId("quick-add").click();
  const sheet = page.getByRole("dialog", { name: "Quick add" });
  await sheet.getByLabel("Name (optional)").fill("Oatmeal + whey");
  await sheet.getByLabel("Calories").fill("520");
  await sheet.getByLabel(/^Protein g/).fill("42");
  await sheet.getByRole("button", { name: "Save" }).click();
  await sheet.waitFor({ state: "hidden" });
  await page.screenshot({ path: `${dir}/16-whoop-today.png`, fullPage: true });
  await ctx.close();
});
