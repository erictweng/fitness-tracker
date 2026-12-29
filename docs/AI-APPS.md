# AI apps: Claude, ChatGPT and Codex

Each user can connect their own Claude (claude.ai, the Claude phone/desktop apps, Claude Code), ChatGPT or
Codex, and log food, weight and workouts by talking to it. It runs on the user's own plan; the app pays nothing.

## How it works
- `/api/mcp` is a remote MCP server (Streamable HTTP, stateless) in this app.
- Sign-in is Supabase Auth's OAuth 2.1 server. The AI app finds it through
  `/.well-known/oauth-protected-resource` (returned in the 401 `WWW-Authenticate` header), registers
  itself (dynamic client registration), and sends the user to our consent page `/oauth/consent`.
- Its access token is a normal token for that user, plus a `client_id` claim. Every tool call runs
  with a Supabase client scoped to that token, so the usual row-level security applies.
- The database uses the `client_id` claim (migrations `0006`, `0009`) to:
  - stamp what it writes as `source = 'claude'`, `'chatgpt'` or `'codex'` (shown as "via ChatGPT" on food and workouts; an entry an AI app corrects takes that app's name). The consent page
    saves which app a connection is in `connected_apps` when the user taps Allow. A connection from before that is Claude
    (Codex connected back then shows as Claude until it connects again).
    A ChatGPT dot shows as "via ChatGPT": it uses the same connection,
  - block deletes, settings/targets/saved-food changes, account deletion and admin powers for these
    tokens, even if someone calls Supabase directly with one.
- **Only these three can connect.** Dynamic registration lets anyone register an app called "Claude", so the
  consent page checks where the app sends the user back (`src/lib/oauth-redirects.ts`): only
  `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`,
  `https://chatgpt.com/connector/oauth/<id>` (ChatGPT makes a new id for each connection),
  `https://chatgpt.com/connector_platform_oauth_redirect`, or loopback (`http://localhost|127.0.0.1|[::1]:<port>`, for Claude
  Code and Codex on your own computer). A local tool can only be told by the name it gives, so the page says that, and
  refuses names other than those two. An app that was allowed before gets the same address check. Anything else gets
  "This app isn't allowed", no Allow button, and the request is denied without sending the browser there.
  The approve action re-checks, so a forged form post can't get around it.
- **Known limit:** these tokens can read the user's own settings too (goal, body stats), which the tools never return.
- **Known limit:** Supabase doesn't tie a token to one server address ([auth#2610](https://github.com/supabase/auth/issues/2610)).
  If a user adds someone else's malicious server to their AI app, and that server names our sign-in as its own, allowing it
  would give that server a working token for that user. The limits above still hold. The consent page says to allow only
  what you just started.
- `/api/mcp` checks each token with Supabase Auth on every call, so **Disconnect** in Settings works
  on the next call (not after the token expires).

## Tools
| Tool | What it does |
|------|--------------|
| `get_day` | totals, target, what's left, entries (with ids), workouts, latest weight |
| `log_food` | one item: name, kcal, protein/fat/carbs, meal, date, notes, `entry_id` |
| `edit_entry` | change fields of an existing entry (no deletes) |
| `log_weight` | one weigh-in per day (a second replaces it) |
| `log_workout` | type, minutes, kcal burned, notes; never changes the calorie target |
| `list_recent_foods` | saved foods (recent first) and saved meals |

Retries: the AI app is told to send a fresh UUID per item (`entry_id` / `workout_id` / `weigh_in_id`) and
reuse it only when retrying, so a retried call never logs twice.

## One-time setup on the hosted Supabase project (Eric)
1. **SQL Editor:** run `supabase/migrations/0006_m45_claude_workouts.sql`.
2. **Authentication → OAuth Server:**
   - turn on **Enable OAuth server**,
   - **Authorization path:** `/oauth/consent`,
   - turn on **Allow dynamic client registration**.
3. **Authentication → URL Configuration:** Site URL must be the live app domain
   (`https://fitness-tracker-vert-three.vercel.app`, or the new domain once it moves). The consent
   link is Site URL + `/oauth/consent`.
4. Merge the M4.5 pull request so production has `/api/mcp`.
5. **SQL Editor:** run `supabase/migrations/0009_ai_apps.sql` before the version that allows ChatGPT and Codex goes live.

No new keys or Vercel variables are needed.

## Connecting (each user)
The app shows these steps with its own address under Settings → AI apps.

**Claude**
1. Claude → **Settings → Connectors → Add custom connector**.
2. Name: `Fitness Tracker`. URL: `https://<live domain>/api/mcp` (also shown in the app).
3. Claude opens our site: sign in with Google, check the list, tap **Allow**.
4. Try: "I had 2 eggs and toast for breakfast." Then check Food: it shows "via Claude".

Claude Code: `claude mcp add --transport http fitness https://<live domain>/api/mcp`, then `/mcp` to sign in.

**ChatGPT** (add it on the website; needs a plan that offers custom servers)
1. Plugins → **+** → **Add custom MCP server**. Paste the same URL and pick OAuth.
2. Sign in with Google, check the list, tap **Allow**.
3. ChatGPT asks before it logs something, unless you tell it to remember your choice.

**Codex:** `codex mcp add fitness --url https://<live domain>/api/mcp`, then sign in. Already added: `codex mcp login <name>`.

## Troubleshooting
- **It says it can't connect / discovery failed:** check step 2 is on, and that
  `https://<project-ref>.supabase.co/.well-known/oauth-authorization-server/auth/v1` returns JSON.
- **Consent page says "expired or already used":** start the connection again from the AI app (requests last ~10 minutes).
- **"This app isn't allowed" for a real one:** it changed its callback address. Add it in `src/lib/oauth-redirects.ts`.
- **Junk apps in Supabase → OAuth Apps:** harmless (they can't do anything without a user's Allow);
  delete them there.
- **Uninvited people** can't get past Google sign-in, same as the app.
- **Disconnect:** app → Settings → AI apps → Disconnect.

## Tests
- `supabase/tests/migration_checks.sql`: AI-app limits and source stamping (Postgres 17, CI).
- `e2e/m45.spec.ts`: the full OAuth flow against local Supabase (registration → consent → code + PKCE
  → token), every tool, Today matching `get_day`, no duplicate on retry, a second user isolated,
  Disconnect stopping the next call, and app workouts.
