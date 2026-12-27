# Fitness Tracker — DECISIONS

Newest first. Earlier decisions are in SPEC.md.

- **2026-12-26 — UI audit (Eric):** build all 15 items. 9a (bars) and 14a (heat map as the signature) were his picks;
  he gave no letter for 8, so 8a (labeled bottom tab bar with +) was built. Consequences:
  - The mini heat map goes at the top of Today, above the numbers (Eric, after seeing it at the bottom).
  - Blank protein is unknown, never 0. The History protein average skips days with any blank.
  - Beating the protein target is good (green); only calories have an "over" color.
  - Settings is a list of sub-pages. The deficit is typed as a plain number and stored negative for a cut.
- **2026-12-26 — Heat map (Eric):** a GitHub-style calendar grid on the History page, not a muscle map.
  Built as: 13 weeks, Sunday-first, switch between calories / protein / workouts (agent's choices, open to change).
