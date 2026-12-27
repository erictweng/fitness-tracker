"use client";

import { useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { Sheet, type SheetHandle } from "@/app/sheet";
import { acceptSuggestion, dismissSuggestion } from "../weight/actions";

type Props = { kcal: number; protein: number; fromKcal: number; fromProtein: number; burnSource: "formula" | "whoop" };

/** One line on the Calendar; the details and the choice are in a sheet. */
export function SuggestionCard({ kcal, protein, fromKcal, fromProtein, burnSource }: Props) {
  const sheet = useRef<SheetHandle>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <section>
      <button type="button" className="row" onClick={() => setOpen(true)} data-testid="suggestion">
        <span className="text-accent">New targets</span>
        <span className="flex items-center gap-2 text-sm tabular-nums">{kcal} kcal · {protein} g <Arrow /></span>
      </button>
      {open && (
        <Sheet ref={sheet} title="New suggested targets" onClose={() => setOpen(false)}>
          <p className="tabular-nums">
            {kcal} kcal · {protein} g protein <span className="text-muted">(now {fromKcal} · {fromProtein} g)</span>
          </p>
          <p className="text-sm text-muted">Based on your 7-day average weight{burnSource === "whoop" ? " and WHOOP’s 14-day average burn" : ""}. Applies from today; past days keep their targets.</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => start(async () => { await dismissSuggestion(); })}>Dismiss</button>
            <button type="button" className="btn flex-1" disabled={pending} onClick={() => start(async () => { await acceptSuggestion(); })}>Accept <Arrow /></button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
