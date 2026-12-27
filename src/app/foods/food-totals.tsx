"use client";

import { useEntries } from "@/app/saves";
import { Slide } from "@/app/slide";
import type { EntryRow } from "@/app/today/day-log";
import { kcalText, macroText, totals } from "@/lib/domain/entries";

/** The day's calories and protein, on one line under the date. */
export function FoodTotals({ entries, date, targetKcal }: { entries: EntryRow[]; date: string; targetKcal: number | null }) {
  const t = totals(useEntries(entries, date));
  return (
    <Slide k={date}>
      <p className="day-data text-center text-sm tabular-nums text-muted">
        <span data-testid="kcal-eaten">{kcalText(t.kcal)} eaten{targetKcal === null ? "" : ` / ${kcalText(targetKcal)}`}</span> · protein {macroText(t.protein, t.missingProtein, t.count)}
      </p>
    </Slide>
  );
}
