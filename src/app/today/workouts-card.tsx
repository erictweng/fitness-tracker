"use client";

import { useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { attempt } from "@/app/attempt";
import { Field, TextField } from "@/app/field";
import { Sheet, type SheetHandle } from "@/app/sheet";
import { UndoToast, useUndoDelete } from "@/app/undo";
import { burned, countedOnce, parseWorkout, whoopCopies, WORKOUT_TYPE_MAX } from "@/lib/domain/workouts";
import { NOTES_MAX } from "@/lib/domain/entries";
import { deleteWorkout, restoreWorkout, saveWorkout } from "../workouts/actions";

export type WorkoutRow = { id: string; type: string; minutes: number; kcal: number | null; notes: string | null; source: string };

const OFFLINE = "You're offline. Workouts need a connection.";

/**
 * Phone: one line, with the list in a sheet. Desktop has room for the list itself, under the month.
 * Burned calories are context only: the calorie target never changes.
 */
export function WorkoutsCard({ workouts, date, whoopBurn = null }: { workouts: WorkoutRow[]; date: string; whoopBurn?: number | null }) {
  const [sheet, setSheet] = useState<WorkoutRow | "new" | "list" | null>(null);
  const [fromList, setFromList] = useState(false); // only then is there a list to go back to
  const handle = useRef<SheetHandle>(null);
  const { visible, undo, problem, remove, undoRemove } = useUndoDelete(workouts, { remove: deleteWorkout, restore: restoreWorkout, offline: OFFLINE });
  const counted = countedOnce(visible);
  const open = (what: WorkoutRow | "new" | "list", list = false) => { setFromList(list); setSheet(what); };

  return (
    <section className="day-data" data-testid="workouts">
      <div className="border-t border-border lg:hidden">
        <button type="button" className="row" onClick={() => open(visible.length ? "list" : "new")} data-testid="workouts-line">
          <span>Workouts</span>
          <span className="flex min-w-0 items-center gap-2 text-sm tabular-nums">
            <span className="truncate">{visible.length === 0 ? "Add one" : `${counted.length === 1 ? counted[0].type : counted.length} · ${counted.reduce((n, w) => n + w.minutes, 0)} min`}</span>
            <Arrow />
          </span>
        </button>
      </div>
      <div className="flex flex-col max-lg:hidden" data-testid="workouts-wide">
        <div className="flex items-center justify-between">
          <h2 className="text-xl">Workouts</h2>
          <button type="button" className="text-btn -my-3 -mr-3 text-accent" onClick={() => open("new")}>+ Add</button>
        </div>
        {visible.length === 0 ? <p className="pt-1 text-sm text-muted">None logged.</p> : <WorkoutList workouts={visible} whoopBurn={whoopBurn} onOpen={open} />}
      </div>
      {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
      {sheet && (
        <Sheet
          ref={handle}
          view={sheet === "list" ? "list" : "form"}
          title={sheet === "list" ? "Workouts" : sheet === "new" ? "Add workout" : "Edit workout"}
          onClose={() => setSheet(null)}
          onBack={sheet !== "list" && fromList ? () => setSheet("list") : undefined}
        >
          {sheet === "list" ? (
            <>
              <WorkoutList workouts={visible} whoopBurn={whoopBurn} onOpen={(w) => open(w, true)} testId="workout" />
              <button type="button" className="btn self-end" onClick={() => open("new", true)} data-testid="add-workout">Add a workout <Arrow /></button>
            </>
          ) : (
            <WorkoutForm initial={sheet === "new" ? null : sheet} date={date} onSaved={() => handle.current?.close()} onDelete={sheet === "new" ? undefined : () => { setSheet(null); remove(sheet); }} />
          )}
        </Sheet>
      )}
      {undo && <UndoToast onUndo={undoRemove} testId="workout-undo">Deleted {undo.type}</UndoToast>}
    </section>
  );
}

function WorkoutList({ workouts, whoopBurn, onOpen, testId }: { workouts: WorkoutRow[]; whoopBurn: number | null; onOpen: (w: WorkoutRow) => void; testId?: string }) {
  const b = burned(countedOnce(workouts));
  const copies = whoopCopies(workouts);
  return (
    <>
      <ul className="rows">
        {workouts.map((w) => (
          <li key={w.id}>
            <button type="button" className="row" onClick={() => onOpen(w)} data-testid={testId}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{w.type}</span>
                <span className="text-xs text-muted">
                  {w.minutes} min{w.source === "claude" && " · via Claude"}{w.source === "whoop" && " · via WHOOP"}{copies.has(w) && " · also in WHOOP"}{w.notes && ` · ${w.notes}`}
                </span>
              </span>
              <span className="tabular-nums text-sm">{w.kcal === null ? "—" : `${w.kcal} kcal`}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted" data-testid={testId && "burned"}>
        {whoopBurn !== null
          ? "Burn comes from WHOOP’s day total, which already includes these · not added to your calorie target"
          : <>Burned {b.kcal} kcal{b.unknown > 0 && ` + ${b.unknown} unknown`} · not added to your calorie target</>}
      </p>
    </>
  );
}

function WorkoutForm({ initial, date, onSaved, onDelete }: { initial: WorkoutRow | null; date: string; onSaved: () => void; onDelete?: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const idRef = useRef(initial?.id ?? crypto.randomUUID());

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const local = parseWorkout(fd);
    if (!local.ok) { setErrors(local.errors); return; }
    fd.set("id", idRef.current);
    fd.set("log_date", date);
    fd.set("mode", initial ? "edit" : "new");
    start(async () => {
      const r = await attempt(() => saveWorkout(fd), navigator.onLine ? undefined : OFFLINE);
      if (r.ok) onSaved();
      else { setErrors(r.errors ?? {}); setMessage(r.message ?? null); }
    });
  }

  return (
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        <TextField name="type" label="Type" defaultValue={initial?.type ?? ""} error={errors.type} placeholder="Push day, 5k run…" maxLength={WORKOUT_TYPE_MAX} inputMode="text" autoComplete="on" data-autofocus={initial ? undefined : ""} />
        <div className="grid grid-cols-2 items-end gap-x-8 gap-y-3">
          <TextField name="minutes" label="Minutes" defaultValue={initial?.minutes ?? ""} error={errors.minutes} inputMode="numeric" />
          <TextField name="kcal" label="Calories burned (optional)" defaultValue={initial?.kcal ?? ""} error={errors.kcal} inputMode="numeric" />
        </div>
        <Field label="Notes (optional)" error={errors.notes}>
          <textarea name="notes" className="input min-h-16" maxLength={NOTES_MAX} defaultValue={initial?.notes ?? ""} />
        </Field>
        {message && <p role="alert" className="text-sm text-warn">{message}</p>}
        <div className="flex gap-2">
          {onDelete && <button type="button" className="btn btn-ghost text-danger" onClick={onDelete}>Delete</button>}
          <button type="submit" className="btn flex-1" disabled={pending}>{pending ? "Saving…" : "Save"} <Arrow /></button>
        </div>
      </form>
  );
}
