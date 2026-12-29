"use client";

import { useState, useTransition } from "react";
import { attempt } from "@/app/attempt";
import { shortDate } from "@/lib/domain/day";
import { undoImport } from "./actions";
import { howMany } from "./how-many";

/** One earlier import and the way back from it. Undo asks first: it deletes rows for good. */
export function PastImport({ id, day, foods, weights }: { id: string; day: string; foods: number; weights: number }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const name = `${shortDate(day)}, ${day.slice(0, 4)}`;
  const undo = () => start(async () => {
    const r = await attempt(() => undoImport(id));
    if (!r.ok) setProblem(r.message);
  });
  return (
    <li data-testid="past-import">
      <div className="row">
        <span className="flex min-w-0 flex-col">
          <span>{name}</span>
          <span className="text-xs text-muted">{howMany(foods, weights)}</span>
        </span>
        {!open && <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)} aria-label={`Undo import of ${name}`}>Undo…</button>}
      </div>
      {open && (
        <div className="flex flex-col gap-3 pb-3">
          <p className="text-sm">This removes what the import added. Anything you&apos;ve changed since stays. The file isn&apos;t touched, so you can import it again.</p>
          {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost flex-1" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-solid bg-danger!" disabled={busy} onClick={undo}>{busy ? "Undoing…" : "Undo import"}</button>
          </div>
        </div>
      )}
    </li>
  );
}
