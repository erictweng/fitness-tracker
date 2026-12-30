# Fitness Tracker — DECISIONS

Newest first. Earlier decisions are in SPEC.md.

- **2026-12-29 — Merge #16, #17 and #18 together, without a separate review of Derek's two (Eric, "Nah, just merge it"):** joined on `all-three`.
  The hosted database gets 0008, 0009 and 0010 first; the new code needs them.

- **2026-12-28 — WHOOP: fix the six gaps, no extra data (Eric, "Fix 1-6 / Then do step 3 / keep it at A"):** Eric's own WHOOP is connected.
  Burn and workouts only; no steps, strain totals, recovery or sleep for now. After the fixes, compare finished days with the WHOOP app.

- **2026-12-29 — Import from Excel (Derek):** foods, weights and the calorie and protein goal, from Settings → Your data. The file is read in
  the browser with `read-excel-file` (SheetJS on npm is outdated, ExcelJS hasn't had a release since 2024). Columns are found by heading
  ([docs/IMPORT.md](docs/IMPORT.md)); no AI and no cost. One review screen, then all rows or none, and an undo that keeps what was changed since.
  The log tables don't change: each import remembers the ids it added (`imports`, migration 0010). A row's id comes from the person and the
  row, so importing again adds only what's new. Days the file calls incomplete and days already logged in the app are left out unless chosen,
  because a half-logged day pulls the averages down and the same meal could count twice. Anything unclear is listed, never guessed, and
  the import saves exactly the rows that were on screen or nothing.

- **2026-12-29 — ChatGPT and Codex can connect (Derek):** same connector and the same limits as Claude. Entries say which app
  logged them. We tell the apps apart by where they send the user back. Claude Code and Codex both go back to your own computer,
  so there we go by the name they give, say so on the consent page, and refuse other names. An app allowed earlier now gets the same
  address check as a new one. "Via" names the app that logged an entry or last corrected it, as before. Settings → Claude is now AI apps.
  The WHOOP pull request (#16) uses migration 0008, so this one is 0009; either can go first.

- **2026-12-27 — #14 first, then Derek's desktop work on top (Eric, "Let's do A"):** joined on `desktop-combined`; Derek's branch is untouched.
  Phone screens are the same as #14, pixel for pixel. Where the two disagreed: the phone keeps one line for workouts and the desktop
  gets Derek's list; the reading floats over the month on both; a new suggested target is one line on both.

- **2026-12-27 — UX/motion audit picks (Eric):** build 1-9, 11 and 12; not 10 (day numbers in the squares). Mockup first, build only on his go.
  Approved as mocked ("go A, I love the after") and built on `calendar-fit`:
  - Saving food closes the sheet at once and shows the new number. If the server refuses, the number goes back and the sheet
    reopens with what was typed and the reason (option A); from another tab, a "Couldn't save … Fix" notice does it.
    Covers quick add, saved foods, meals and editing an entry. Workouts, weight and saved-food edits still wait for the server.
  - A new log is written on the phone before it is sent, so closing the app right after Save doesn't lose it; it goes out on the
    next open, stored once. A page that loaded while a save was landing refreshes itself once, so the food isn't missing.
  - Motion is our own small code (`motion.ts`), not the browser's view transitions, which ignore taps while they run.
  - Over target reads "Calories over 280" / "Protein over 26g" instead of a minus sign. Calories have thousands commas.
  Mockup: `.hsub/mockups/motion/index.html` (not in git), served on the tailnet at port 4710.

- **2026-12-27 — Calendar on one screen, steady switch (Eric):**
  - Everything on Calendar fits without scrolling at iPhone Safari size (390×664) and up. The heat map takes the spare height.
    Very short phones (iPhone SE in Safari) can still scroll a little on a busy day.
  - Agent's choices: workouts and suggested targets are one line each and open a sheet; WHOOP is one line ("net" = eaten − burned).
  - "Day / 7-day avg / 30-day avg" keeps your choice across days and tabs until the app is reopened. Tapping a heat map day no
    longer jumps back to "Day" (this replaces the earlier choice). The day reading floats over the grid; it used to replace the switch.

- **2026-12-27 — Desktop layout (Derek):** the app was drawn for a phone only, so from 1024px wide it uses the space: a menu on the
  left, two columns, settings beside their list. Same screens, same features, same look; below 1024px nothing changes.
  The layout is described in `DESIGN.md`.
- **2026-12-27 — Speed audit, fix items 1-9, then 11 and 13 (Eric):**
  - Server stays in Virginia: the hosted database is there too (us-east-1, checked by its address). SETUP.md wrongly said West US.
  - Sign-in is checked from the token's signature (`getClaims`), not a call to Supabase Auth per page. Admin still asks Auth.
  - Neighbouring days and the other tabs load ahead. Visited screens are kept 60 s, preloaded ones 180 s; any save clears
    them, and so does returning to the app after 30 s away. Cost: more background loads (agent's choice).
  - The date and ring move on tap; old numbers fade until the new day is in. "Loading…" only after half a second.
  - No signal: opening a day or tab waits and opens when signal is back, instead of the browser's error page (`signal.tsx`).
    Next's experimental `useOffline` was rejected: it holds saves too, which would stop food being stored on the phone.
    A full reload without signal still fails; that needs a service worker.
  - Fat and carbs show "N/A" on a day with nothing logged. Protein keeps "0g eaten" because it counts down from a target.
  - Ships as its own PR: PR #10 was already merged (Eric chose A, "into #10").
  - A failed load shows "Couldn't load this", never an empty day. WHOOP reads still fail quietly.

- **2026-12-26 — New look requested (Eric):** white textile background, plus a dark mode with a white textile design; simple and classy.
  Picks: 1a linen, 2a soft charcoal linen for dark, 3a follow the phone's setting.
  Also: fewer boxes, widgets and buttons; text and arrows like Nineteenth; the date is only text ("← December 26th, 2026").
  - This replaces the look from the UI audit: no cards, fields are one underline, actions are words with an arrow.
  - Today: no "Today" label above the date (kept for screen readers only); the date is centered at the very top.
    The heat map has no text beside it and covers the month of the date on screen. Replaces the 13-week mini from 14a.
  - Fat and carbs are big numbers like calories and protein. Nothing entered = "N/A"; some items blank = "≥45g".
    The same notation is used for protein everywhere. Fat and carbs have no targets yet.
  - No 7-day average next to the weight on Today (it stays on the Weight screen).
  - "Day / 7-day avg / 30-day avg" under the heat map switches the four numbers. Averages end yesterday
    on today's page, or on the open day; macros average only fully entered days, else "≥".
    The three options are centered with dots between them; the "≥" is the same size as the digits (Eric).
    Agent's choices: tap or slide the heat map to open a day; History has the bar charts, weight trend and 13-week heat map.
  - Meals (breakfast, lunch, dinner, snacks) live only on Food, above the saved foods. Calendar has the date, heat map,
    numbers, weight and workouts. Agent's choices: Food has the same date row plus one line of totals, and switching
    between Calendar and Food keeps the day you're on.
  - No fat or carb targets for now (Eric). Ships inside PR #10 (Eric).
  - The tab bar has five buttons, no labels (Eric): Calendar, Food, +, History, Settings. Settings is a gear;
    the old slider icon read as filters to Eric. No visible bar behind the icons. This replaces the labels from 8a.
  - Filled buttons only for signing in, granting access and deleting for good.
- **2026-12-26 — UI audit (Eric):** build all 15 items. 9a (bars) and 14a (heat map as the signature) were his picks;
  he gave no letter for 8, so 8a (labeled bottom tab bar with +) was built. Consequences:
  - The mini heat map goes at the top of Today, above the numbers (Eric, after seeing it at the bottom).
  - Blank protein is unknown, never 0. The History protein average skips days with any blank.
  - Beating the protein target is good (green); only calories have an "over" color.
  - Settings is a list of sub-pages. The deficit is typed as a plain number and stored negative for a cut.
- **2026-12-26 — Heat map (Eric):** a GitHub-style calendar grid on the History page, not a muscle map.
  Built as: 13 weeks, Sunday-first, switch between calories / protein / workouts (agent's choices, open to change).
