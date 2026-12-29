"use client";

import { useState, useTransition } from "react";
import { attempt } from "@/app/attempt";
import type { PastImport } from "@/lib/import-data";
import { undoImport } from "./actions";
import { howMany, plural } from "./how-many";

type Row = PastImport & { when: string };

/** Earlier imports and the way back from each. What an undo did is said here, because its row is gone by then. */
export function PastImports({ rows }: { rows: Row[] }) {
  const [said, setSaid] = useState<string | null>(null);
  if (!rows.length && !said) return null;
  return (
    <section>
      <h2 className="text-xl">Imports</h2>
      {said && <p role="status" className="py-3 text-sm text-accent" data-testid="undo-outcome">{said}</p>}
      <ul className="rows">{rows.map((r) => <PastRow key={r.id} row={r} done={setSaid} />)}</ul>
    </section>
  );
}

/** Undo asks first: it deletes rows for good. */
function PastRow({ row, done }: { row: Row; done: (said: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const what = howMany(row);
  const undo = () => start(async () => {
    done(null);
    setProblem(null);
    const r = await attempt(() => undoImport(row.id));
    if (!r.ok) return setProblem(r.message);
    done(`Import undone. ${plural(r.removed, "row")} removed${r.kept ? `, and ${r.kept} you changed since ${r.kept === 1 ? "stays" : "stay"}` : ""}.`);
  });
  return (
    <li data-testid="past-import">
      <div className="row">
        <span className="flex min-w-0 flex-col">
          <span>{row.when}</span>
          <span className="text-xs text-muted">{what}</span>
        </span>
        {!open && <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)} aria-label={`Undo import of ${row.when}: ${what}`}>Undo…</button>}
      </div>
      {open && (
        <div className="flex flex-col gap-3 pb-3">
          <p className="text-sm">This removes what the import added. Anything you&apos;ve changed since stays. The file isn&apos;t touched, so you can import it again.</p>
          {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost flex-1" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-solid bg-danger!" disabled={busy} onClick={undo}>{busy ? "Undoing…" : "Undo import"}</button>
          </div>
        </div>
      )}
    </li>
  );
}
