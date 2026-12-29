import { expect, test, type Browser, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { localSupabaseEnv } from "./local-env";
import { admin, onboard, resetUser, signIn, userId, openWorkouts } from "./helpers";

// The Claude connector end to end against the real local Supabase OAuth 2.1 server:
// dynamic client registration → consent page → code + PKCE → token → MCP tools → revoke.
const sb = localSupabaseEnv();
const APP = "http://127.0.0.1:3100";
const MCP = `${APP}/api/mcp`;
const CALLBACK = "http://127.0.0.1:3999/callback"; // stands in for https://claude.ai/api/mcp/auth_callback
const J = "jules@e2e.test";
const K = "kai@e2e.test";
const L = "lou@e2e.test";
const LA = "America/Los_Angeles";

test.describe.configure({ mode: "serial" });

const b64url = (b: Buffer) => b.toString("base64url");

async function registerClient(name: string, ...redirects: string[]) {
  const res = await fetch(`${sb.API_URL}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: redirects.length ? redirects : [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return (await res.json()) as { client_id: string };
}

/** Where an app sends the browser to ask for access. */
function askUrl(clientId: string, { redirect = CALLBACK, scope = "email", state = "s", verifier = "v".repeat(43) } = {}) {
  const authorize = new URL(`${sb.API_URL}/auth/v1/oauth/authorize`);
  for (const [k, v] of Object.entries({
    response_type: "code", client_id: clientId, redirect_uri: redirect, code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256", state, scope, resource: MCP,
  })) authorize.searchParams.set(k, v);
  return authorize.toString();
}

/** Runs the browser half of the OAuth flow as a signed-in user and returns its tokens. */
async function connect(page: Page, clientId: string, { approve = true, redirect = CALLBACK, scope = "email" } = {}) {
  const verifier = b64url(randomBytes(32));
  const state = b64url(randomBytes(8));
  let callback: URL | null = null;
  await page.route(`${new URL(redirect).origin}/**`, async (route) => {
    callback = new URL(route.request().url());
    await route.fulfill({ status: 200, body: "back in the app" });
  });
  await page.goto(askUrl(clientId, { redirect, scope, state, verifier }));
  await expect(page).toHaveURL(/\/oauth\/consent\?authorization_id=/);
  await expect(page.getByTestId("consent-title")).toContainText("Allow");
  await page.getByRole("button", { name: approve ? "Allow" : "Deny" }).click();
  await expect.poll(() => callback !== null, { timeout: 15_000 }).toBe(true);
  const cb = callback as unknown as URL;
  expect(cb.searchParams.get("state")).toBe(state);
  if (!approve) return { denied: cb.searchParams.get("error") };
  const code = cb.searchParams.get("code");
  expect(code).toBeTruthy();
  const tok = await fetch(`${sb.API_URL}/auth/v1/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: code!, redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: MCP }),
  });
  const body = await tok.json();
  expect(tok.status, JSON.stringify(body)).toBe(200);
  return { token: body.access_token as string, refresh: body.refresh_token as string };
}

async function mcp(token: string) {
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  return { error: r.isError ? r.content[0].text : null, data: r.isError ? null : JSON.parse(r.content[0].text) };
}

async function setup(browser: Browser, email: string) {
  expect((await resetUser(email, { invite: true })).error).toBeNull();
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, email);
  await onboard(page);
  return { ctx, page };
}

test("discovery: /api/mcp asks for sign-in and points at Supabase Auth", async ({ request }) => {
  const res = await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  expect(res.status()).toBe(401);
  const www = res.headers()["www-authenticate"];
  expect(www).toContain(`resource_metadata="${APP}/.well-known/oauth-protected-resource/api/mcp"`);
  const meta = await (await request.get("/.well-known/oauth-protected-resource/api/mcp")).json();
  expect(meta).toMatchObject({ resource: MCP, authorization_servers: [`${sb.API_URL}/auth/v1`] });
  const root = await (await request.get("/.well-known/oauth-protected-resource")).json();
  expect(root.resource).toBe(MCP);
  // A normal app session token (no OAuth client) is refused.
  const anonClient = createClient(sb.API_URL, sb.PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await resetUser("plain@e2e.test", { invite: true });
  const { data } = await anonClient.auth.signInWithPassword({ email: "plain@e2e.test", password: "e2e-local-only-pw-1!" });
  const res2 = await request.post("/api/mcp", {
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    headers: { Authorization: `Bearer ${data.session!.access_token}`, Accept: "application/json, text/event-stream" },
  });
  expect(res2.status()).toBe(401);
});

test("Claude connects, logs food/weight/workout, edits; Today matches; no duplicates; limits hold", async ({ browser }) => {
  const { ctx, page } = await setup(browser, J);
  const uid = await userId(J);
  const { client_id } = await registerClient("Claude");
  const denied = await connect(page, client_id, { approve: false });
  expect(denied).toEqual({ denied: "access_denied" });
  await page.unrouteAll();
  const { token } = (await connect(page, client_id)) as { token: string };
  const claude = await mcp(token);

  const tools = (await claude.listTools()).tools.map((t) => t.name).sort();
  expect(tools).toEqual(["edit_entry", "get_day", "list_recent_foods", "log_food", "log_weight", "log_workout"]);

  await page.goto("/");
  const leftBefore = await page.getByTestId("kcal-left").innerText();

  // "I had 2 eggs and toast" → one entry via Claude; retrying the same call adds nothing.
  const entryId = crypto.randomUUID();
  const eggs = { name: "2 eggs and toast", kcal: 290, protein_g: 17, meal: "breakfast", entry_id: entryId, notes: "large eggs, 1 slice" };
  const first = await call(claude, "log_food", eggs);
  expect(first.error).toBeNull();
  expect(first.data.saved).toMatchObject({ name: "2 eggs and toast", kcal: 290, via: "claude", fat_g: null });
  expect((await call(claude, "log_food", eggs)).error).toBeNull();
  const { count } = await admin.from("entries").select("*", { count: "exact", head: true }).eq("user_id", uid);
  expect(count).toBe(1);
  const { data: row } = await admin.from("entries").select("source, oauth_client_id").eq("id", entryId).single();
  expect(row).toEqual({ source: "claude", oauth_client_id: client_id });

  // Required-macro rules apply (protein is required by default).
  expect((await call(claude, "log_food", { name: "mystery", kcal: 100 })).error).toMatch(/protein_g/);

  // Fix it with edit_entry.
  const edited = await call(claude, "edit_entry", { entry_id: entryId, kcal: 310 });
  expect(edited.data.updated.kcal).toBe(310);

  // Weight + workout.
  expect((await call(claude, "log_weight", { weight: 179.4 })).data.saved).toMatchObject({ value: 179.4, unit: "lb" });
  const wk = await call(claude, "log_workout", { type: "Push day", minutes: 45, kcal: 250, workout_id: crypto.randomUUID() });
  expect(wk.data.saved).toMatchObject({ type: "Push day", minutes: 45, kcal: 250 });

  // get_day matches the Today screen; the workout doesn't move the target.
  const day = (await call(claude, "get_day")).data;
  expect(day.eaten.kcal).toBe(310);
  expect(day.entries).toHaveLength(1);
  expect(day.workouts).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId("kcal-eaten")).toContainText("310 eaten");
  await expect(page.getByTestId("kcal-left")).toHaveText(day.left.kcal.toLocaleString("en-US"));
  expect(Number(leftBefore.replace(/[^\d-]/g, "")) - 310).toBe(day.left.kcal);
  await page.goto("/foods");
  await expect(page.getByTestId("entry")).toContainText("via Claude");
  await page.goto("/");
  await openWorkouts(page);
  await expect(page.getByTestId("workout")).toContainText("Push day");
  await expect(page.getByTestId("workout")).toContainText("via Claude");
  await expect(page.getByTestId("burned")).toContainText("Burned 250 kcal · not added to your calorie target");
  await expect(page.getByTestId("weight-line")).toContainText("179.4 lb");

  // Saved foods are readable.
  expect(Array.isArray((await call(claude, "list_recent_foods")).data.foods)).toBe(true);

  // Even talking to Supabase directly with Claude's token: no deletes, no settings changes.
  const direct = createClient(sb.API_URL, sb.PUBLISHABLE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  await direct.from("entries").delete().eq("id", entryId);
  await direct.from("profiles").update({ goal: "bulk" }).eq("user_id", uid);
  const soft = await direct.from("entries").update({ deleted_at: new Date().toISOString() }).eq("id", entryId);
  expect(soft.error).not.toBeNull();
  const { error: delAcct } = await direct.rpc("delete_my_account");
  expect(delAcct?.message).toContain("not_from_connected_app");
  const { data: still } = await admin.from("entries").select("deleted_at").eq("id", entryId).single();
  expect(still?.deleted_at).toBeNull();
  const { data: prof } = await admin.from("profiles").select("goal").eq("user_id", uid).single();
  expect(prof?.goal).toBe("cut");
  await claude.close();
  await ctx.close();
});

test("a second user's Claude sees none of the first user's data", async ({ browser }) => {
  const { ctx, page } = await setup(browser, K);
  const { client_id } = await registerClient("Claude");
  const { token } = (await connect(page, client_id)) as { token: string };
  const claude = await mcp(token);
  const day = (await call(claude, "get_day")).data;
  expect(day.entries).toHaveLength(0);
  expect(day.workouts).toHaveLength(0);
  const { data: jEntry } = await admin.from("entries").select("id").eq("user_id", await userId(J)).single();
  const r = await call(claude, "edit_entry", { entry_id: jEntry!.id, kcal: 1 });
  expect(r.error).toMatch(/No entry with that id/);
  await claude.close();
  await ctx.close();
});

test("ChatGPT and Codex connect, refresh, and log under their own names; same limits", async ({ browser }) => {
  const { ctx, page } = await setup(browser, L);
  const uid = await userId(L);
  // As ChatGPT asks: its own return address for each connection, every scope our sign-in lists, and `resource`.
  const CHATGPT = "https://chatgpt.com/connector/oauth/e2e_Abc-123";
  const gpt = await registerClient("ChatGPT", CHATGPT);
  const first = (await connect(page, gpt.client_id, { redirect: CHATGPT, scope: "openid profile email phone offline_access" })) as { token: string; refresh: string };
  const refreshed = async (refresh: string, clientId: string) => {
    expect(refresh).toBeTruthy();
    const res = await fetch(`${sb.API_URL}/auth/v1/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, resource: MCP }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()).access_token as string;
  };
  const gptToken = await refreshed(first.refresh, gpt.client_id);
  // As Codex asks: a page on this computer, with an id at the end.
  const CODEX = "http://127.0.0.1:3998/callback/abc123";
  const codex = await registerClient("Codex", CODEX);
  const second = (await connect(page, codex.client_id, { redirect: CODEX })) as { token: string; refresh: string };
  const codexToken = await refreshed(second.refresh, codex.client_id);

  for (const [token, via, label] of [[gptToken, "chatgpt", "via ChatGPT"], [codexToken, "codex", "via Codex"]]) {
    const app = await mcp(token);
    for (const t of (await app.listTools()).tools) expect(t.annotations, t.name).toMatchObject({
      openWorldHint: false, readOnlyHint: /^(get|list)_/.test(t.name), ...(/^(edit_entry|log_weight)$/.test(t.name) && { destructiveHint: true }),
    });
    const id = crypto.randomUUID();
    const saved = await call(app, "log_food", { name: `Bowl ${via}`, kcal: 500, protein_g: 30, entry_id: id });
    expect(saved.error).toBeNull();
    expect(saved.data.saved).toMatchObject({ via });
    const direct = createClient(sb.API_URL, sb.PUBLISHABLE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    await direct.from("entries").delete().eq("id", id);
    await direct.from("connected_apps").update({ app: "claude" }).eq("user_id", uid);
    const { data } = await admin.from("entries").select("source, deleted_at").eq("id", id).single();
    expect(data).toEqual({ source: via, deleted_at: null });
    const { data: saidToBe } = await admin.from("connected_apps").select("client_id, app").eq("user_id", uid).order("app");
    expect(saidToBe).toEqual([{ client_id: gpt.client_id, app: "chatgpt" }, { client_id: codex.client_id, app: "codex" }]);
    await page.goto("/foods");
    await expect(page.getByTestId("entry").filter({ hasText: `Bowl ${via}` })).toContainText(label);
    await app.close();
  }

  // Settings names both, and each app has its own steps.
  await page.goto("/settings/apps");
  await expect(page.getByTestId("connected-app").filter({ hasText: "ChatGPT" })).toHaveCount(1);
  await expect(page.getByTestId("connected-app").filter({ hasText: "Codex" })).toHaveCount(1);
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Codex" }).click();
  await expect(page.getByTestId("mcp-url")).toHaveText(`codex mcp add fitness --url ${MCP}`);
  await page.getByRole("button", { name: "Disconnect ChatGPT" }).click();
  await expect(page.getByTestId("connected-app").filter({ hasText: "ChatGPT" })).toHaveCount(0);
  await expect(mcp(gptToken)).rejects.toThrow();
  const left = await mcp(codexToken);
  expect((await call(left, "get_day")).error).toBeNull();
  await left.close();
  await ctx.close();
});

test("disconnecting in Settings stops Claude on the next call", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA });
  const page = await ctx.newPage();
  await signIn(page, J);
  const { client_id } = await registerClient("Claude");
  const { token } = (await connect(page, client_id)) as { token: string };
  const claude = await mcp(token);
  expect((await call(claude, "get_day")).error).toBeNull();

  await page.goto("/settings/claude"); // the old address still works
  await expect(page).toHaveURL(/\/settings\/apps$/);
  await expect(page.getByTestId("mcp-url")).toHaveText(MCP);
  await expect(page.getByTestId("connected-app").first()).toContainText("Claude");
  for (let i = await page.getByTestId("connected-app").count(); i > 0; i--) {
    await page.getByRole("button", { name: "Disconnect Claude" }).first().click();
    await expect(page.getByTestId("connected-app")).toHaveCount(i - 1);
  }
  await expect(page.getByTestId("no-connected-apps")).toBeVisible();
  await expect(call(claude, "get_day")).rejects.toThrow();
  const res = await fetch(MCP, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }),
  });
  expect(res.status).toBe(401);
  await ctx.close();
});

test("workouts in the app: add, edit, delete + undo; target unchanged", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signIn(page, K);
  const left = await page.getByTestId("kcal-left").innerText();
  await page.getByTestId("workouts-line").click();
  const sheet = page.getByRole("dialog", { name: "Add workout" });
  await sheet.getByLabel("Type").fill("5k run");
  await sheet.getByLabel("Minutes").fill("0");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Minutes must be 1–600.")).toBeVisible();
  await sheet.getByLabel("Minutes").fill("28");
  await sheet.getByLabel("Calories burned (optional)").fill("320");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("workouts-line")).toContainText("5k run · 28 min");
  await expect(page.getByTestId("kcal-left")).toHaveText(left);

  await openWorkouts(page);
  await page.getByTestId("workout").click();
  const edit = page.getByRole("dialog", { name: "Edit workout" });
  await edit.getByLabel("Minutes").fill("30");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("workouts-line")).toContainText("30 min");

  await openWorkouts(page);
  await page.getByTestId("workout").click();
  await page.getByRole("dialog", { name: "Edit workout" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("workouts-line")).toContainText("Add one");
  await page.getByTestId("workout-undo").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("workouts-line")).toContainText("5k run");
  await page.reload();
  await expect(page.getByTestId("workouts-line")).toContainText("30 min");
  const { data } = await admin.from("workouts").select("source, minutes, kcal").eq("user_id", await userId(K)).is("deleted_at", null);
  expect(data).toEqual([{ source: "app", minutes: 30, kcal: 320 }]);
  await ctx.close();
});

test("lock-down: an app named Claude that returns anywhere else gets no Allow button and no token", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA });
  const page = await ctx.newPage();
  await signIn(page, J);
  let leaked = false;
  await page.route("https://evil.test/**", async (route) => { leaked = true; await route.fulfill({ status: 200, body: "phished" }); });
  const evil = await registerClient("Claude", "https://evil.test/api/mcp/auth_callback");
  await page.goto(askUrl(evil.client_id, { redirect: "https://evil.test/api/mcp/auth_callback" }));
  await expect(page.getByTestId("consent-blocked")).toHaveText("This app isn't allowed");
  await expect(page.getByText("evil.test")).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  const evilAuthId = new URL(page.url()).searchParams.get("authorization_id")!;

  // Forged post: open a legit request, swap in the evil request's id, press Allow.
  const good = await registerClient("Claude");
  await page.goto(askUrl(good.client_id));
  await expect(page.getByTestId("consent-title")).toBeVisible();
  await page.locator("input[name=authorization_id]").evaluate((el, v) => ((el as HTMLInputElement).value = v), evilAuthId);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByTestId("consent-blocked")).toBeVisible();
  expect(leaked).toBe(false);
  expect(page.url()).not.toContain("evil.test");
  await ctx.close();
});

test("lock-down: an app allowed earlier is sent only to an address on the list", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA });
  const page = await ctx.newPage();
  await signIn(page, J);
  const EVIL = "https://evil.test/callback";
  const { client_id } = await registerClient("Claude", CALLBACK, EVIL);
  await connect(page, client_id);
  // Supabase doesn't ask twice: straight back with a code, which is fine for the address on the list.
  // (Read, not followed: page.route doesn't see where a redirect leads.)
  const next = async (url: string) => (await page.request.get(url, { maxRedirects: 0 })).headers().location ?? "";
  expect(await next(await next(askUrl(client_id)))).toMatch(/^http:\/\/127\.0\.0\.1:3999\/callback\?.*code=/);
  const asked = await next(askUrl(client_id, { redirect: EVIL }));
  expect(asked).toMatch(/\/oauth\/consent\?authorization_id=/);
  expect(await next(asked)).toBe("");
  await page.goto(askUrl(client_id, { redirect: EVIL }));
  await expect(page.getByTestId("consent-blocked")).toBeVisible();
  expect(await page.content()).not.toContain("evil.test/callback?code=");
  await ctx.close();
});

test("lock-down: another tool on this computer gets no Allow button", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: LA });
  const page = await ctx.newPage();
  await signIn(page, J);
  await page.goto(askUrl((await registerClient("Some other tool")).client_id));
  await expect(page.getByTestId("consent-blocked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  await page.goto(askUrl((await registerClient("Codex")).client_id));
  await expect(page.getByText("calls itself Codex")).toBeVisible();
  await ctx.close();
});
