# Fitness Tracker — STATUS

Updated 2026-12-28. Live at https://fitness-tracker-vert-three.vercel.app

- M0–M4, M4.5 (Claude connector + workouts), consent lock-down, audit fixes, privacy page: done and live.
- **History heat map + UI polish (all 15 audit items)** on branch `ui-polish`, one PR, waiting for Eric to merge (merging deploys). No migration. 128 unit tests and 40 e2e pass (3 are screenshot runs). Not tried on a real iPhone yet.
- **Live since 2026-12-27 (PR #14):** Calendar on one screen, steady Day/7/30 switch, motion and instant saves. Not tried on a real iPhone.
- **Desktop layout and Derek's fixes (PR #13), joined with #14:** live since 2026-12-27 (PR #15). No migration. Not tried on a real iPhone, or in desktop Safari or Firefox.
- **Speed fixes (audit items 1-9, 11, 13)** merged in PR #12 and live (2026-12-27). No migration. 134 unit tests and 47 e2e pass. Not tried on a real iPhone or signed in on the live site.
- **Linen look (text and arrows, light + dark)** merged in PR #10 with the heat map and UI polish (2026-12-27). No migration. 132 unit tests and 40 e2e pass (plus 3 opt-in screenshot runs). Not tried on a real iPhone yet.
- **WHOOP fixes (#16), ChatGPT and Codex (#17), Excel import (#18)** joined on `all-three`. Eric said merge; waiting only for 0008-0010 to run in the hosted DB. #17 and #18 were not separately reviewed.
- **M5 WHOOP** live (PR #8), and Eric connected his own on 2026-12-28. Six reliability fixes are on `whoop-reliable`, PR open. **`0008_whoop_updates.sql` must run in the hosted DB before merging.** Burn not yet compared with the WHOOP app.
- Verified: 117 unit tests, migration/RLS checks (incl. WHOOP token lock-down), 31 Playwright e2e on local Supabase + a fake WHOOP, mutation-checked (refresh-token rotation, CSRF state).
- Still open before launch: backups (R2 + 5 GitHub secrets, key into password manager), practice restore.
- Next: launch Nov 20; first real-WHOOP week: compare burn with the WHOOP app; then v2 (order with Derek).
