# Import from Excel

Settings → Your data → Import from Excel. Reads an `.xlsx` file in the browser, shows what it would add, and saves
all of it or none. From Google Sheets: File → Download → Microsoft Excel.

## What the file needs
Tables are found by their headings, in any tab, starting in the first 15 rows. Capitals don't matter. A unit in brackets has to be
the one we use (kcal, g, lb, kg): `Energy (kJ)` or `Protein (%)` is ignored. Only the first tab with foods and the first with weights are read; others are listed.

| Table | Must have | Also used |
|---|---|---|
| Food | Date (or Log date, Date eaten), Food (or Name, Item), Calories (or kcal, Energy (kcal)) | Meal, Portion, Status, Protein, Fat, Carbs, Entry ID, Notes |
| Weight | Date (or Date reported, measured, weighed), Weight | `(lb)` or `(kg)` in the heading; otherwise the person's own unit |
| Days | Date, Status | Days marked partial, cheat, untracked, incomplete, missing or excluded are left out unless chosen |
| Goal | Metric, Target (or Target low), with rows Calories and Protein (units as above) | |

## Rules (`src/lib/domain/import.ts`)
- **Dates** can be real dates, Excel day numbers, `2026-09-08` or `9/8/2026` (month first), from the year 2000. Workbooks set to the
  1904 date system (old Mac Excel) aren't supported: their dates would be four years off.
- **Numbers** are kept to one decimal. `1,520` is a thousand; `75,5` or "about 300" isn't clear, so the row is left out and listed.
- **Blank is unknown, never 0.** A food without calories is left out; blank protein, fat or carbs stay blank.
- **Status:** blank, Consumed, Eaten, Logged, Done and Yes count as eaten. Anything else is left out and listed.
- **Meals:** found from the words used ("Late lunch", "Evening snack"). A word that doesn't say ("Meal") is asked once.
- **Portion** goes in front of the note. Names over 80 and notes over 280 characters are shortened and listed.
- **Importing again** adds only new rows. A row is known by its Entry ID, or else by everything in it, wherever it sits in the file.
  It's also known after it was moved to another day in the app. A row with an Entry ID that was edited in the file is not updated; one
  without counts as new. Rows that share an Entry ID are left out and listed.
- **What's in the app wins:** an existing weight is never replaced, a deleted row stays deleted, and days with food logged in the
  app are left out unless chosen. A day that's also marked incomplete needs both choices. Weighed twice in a day in the file: the later
  row counts and the other is listed.
- **What you saw is what's saved:** if any food, weight or goal changed after the file was opened, nothing is saved and the file has to
  be chosen again. `import_seen()` gives a stamp of the log and `import_log()` compares it.
- **Goal:** fills the days before the app's first goal. If today's goal differs, the screen asks which one to use from today.
- **Undo** deletes what the import added. Rows changed since then stay.

## Database (`supabase/migrations/0010_excel_import.sql`)
`import_seen()`, `import_log()` and `undo_import()` run as the signed-in user, each in one transaction. `imports` remembers the ids each import added.
A connected AI app can't import, undo or see that table. Limits: 5,000 foods and 5,000 weights a file, 10 MB,
and 3.5 MB of rows in one import.
