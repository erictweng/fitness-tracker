# Fitness Tracker — DECISIONS

Newest first. Earlier decisions are in SPEC.md.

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
