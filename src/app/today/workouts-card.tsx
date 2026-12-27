"use client";

import { useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { Sheet, type SheetHandle } from "@/app/sheet";
import { parseWorkout, burned } from "@/lib/domain/workouts";
import { NOTES_MAX } from "@/lib/domain/entries";
import { deleteWorkout, restoreWorkout, saveWorkout } from "../workouts/actions";

export type WorkoutRow = { id: string; type: string; minutes: number; kcal: number | null; notes: string | null; source: string };

/** One line on the Calendar; the list is in a sheet. Burned calories are context only: the calorie target never changes. */
export function WorkoutsCard({ workouts, date, whoopBurn = null }: { workouts: WorkoutRow[]; date: string; whoopBurn?: number | null }) {
  const [sheet, setSheet] = useState<WorkoutRow | "new" | "list" | null>(null);
  const handle = useRef<SheetHandle>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [undo, setUndo] = useState<WorkoutRow | null>(null);
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visible = workouts.filter((w) => !hidden.has(w.id));
  const b = burned(visible);

  function remove(w: WorkoutRow) {
    setSheet(null);
    setHidden((h) => new Set(h).add(w.id));
    setUndo(w);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 5000);
    start(async () => { await deleteWorkout(w.id); });
  }
  function undoRemove() {
    if (!undo) return;
    const id = undo.id;
    setUndo(null);
    start(async () => {
      await restoreWorkout(id);
      setHidden((h) => { const n = new Set(h); n.delete(id); return n; });
    });
  }

  return (
    <section data-testid="workouts">
      <button type="button" className="row" onClick={() => setSheet(visible.length ? "list" : "new")} data-testid="workouts-line">
        <span>Workouts</span>
        <span className="flex min-w-0 items-center gap-2 text-sm tabular-nums">
          <span className="truncate">{visible.length === 0 ? "Add one" : `${visible.length === 1 ? visible[0].type : visible.length} · ${visible.reduce((n, w) => n + w.minutes, 0)} min`}</span>
          <Arrow />
        </span>
      </button>
      {sheet && (
        <Sheet
          ref={handle}
          view={sheet === "list" ? "list" : "form"}
          title={sheet === "list" ? "Workouts" : sheet === "new" ? "Add workout" : "Edit workout"}
          onClose={() => setSheet(null)}
          onBack={sheet !== "list" && visible.length > 0 ? () => setSheet("list") : undefined}
        >
          {sheet !== "list" ? (
            <WorkoutForm initial={sheet === "new" ? null : sheet} date={date} onSaved={() => handle.current?.close()} onDelete={sheet === "new" ? undefined : () => remove(sheet)} />
          ) : (
          <>
          <ul className="rows">
            {visible.map((w) => (
              <li key={w.id}>
                <button type="button" className="row" onClick={() => setSheet(w)} data-testid="workout">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{w.type}</span>
                    <span className="text-xs text-muted">
                      {w.minutes} min{w.source === "claude" && " · via Claude"}{w.source === "whoop" && " · via WHOOP"}{w.notes && ` · ${w.notes}`}
                    </span>
                  </span>
                  <span className="tabular-nums text-sm">{w.kcal === null ? "—" : `${w.kcal} kcal`}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted" data-testid="burned">
            {whoopBurn !== null
              ? "Burn comes from WHOOP’s day total, which already includes these · not added to your calorie target"
              : <>Burned {b.kcal} kcal{b.unknown > 0 && ` + ${b.unknown} unknown`} · not added to your calorie target</>}
          </p>
          <button type="button" className="btn self-end" onClick={() => setSheet("new")} data-testid="add-workout">Add a workout <Arrow /></button>
          </>
          )}
        </Sheet>
      )}
      {undo && (
        <div role="status" className="toast" data-testid="workout-undo">
          <span className="truncate">Deleted {undo.type}</span>
          <button type="button" className="text-btn -mr-3 text-accent" onClick={undoRemove}>Undo</button>
        </div>
      )}
    </section>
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
      try {
        const r = await saveWorkout(fd);
        if (r.ok) onSaved();
        else { setErrors(r.errors ?? {}); setMessage(r.message ?? null); }
      } catch {
        setMessage("You're offline. Workouts need a connection.");
      }
    });
  }

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <input name={name} className="input" aria-invalid={!!errors[name]} {...props} />
      {errors[name] && <span className="text-sm text-warn">{errors[name]}</span>}
    </label>
  );

  return (
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        {field("type", "Type", { defaultValue: initial?.type ?? "", placeholder: "Push day, 5k run…", maxLength: 60, "data-autofocus": initial ? undefined : "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        <div className="grid grid-cols-2 items-end gap-x-8 gap-y-3">
          {field("minutes", "Minutes", { defaultValue: initial?.minutes ?? "", inputMode: "numeric" })}
          {field("kcal", "Calories burned (optional)", { defaultValue: initial?.kcal ?? "", inputMode: "numeric" })}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">Notes (optional)</span>
          <textarea name="notes" className="input min-h-16" maxLength={NOTES_MAX} defaultValue={initial?.notes ?? ""} />
          {errors.notes && <span className="text-sm text-warn">{errors.notes}</span>}
        </label>
        {message && <p role="alert" className="text-sm text-warn">{message}</p>}
        <div className="flex gap-2">
          {onDelete && <button type="button" className="btn btn-ghost text-danger" onClick={onDelete}>Delete</button>}
          <button type="submit" className="btn flex-1" disabled={pending}>{pending ? "Saving…" : "Save"} <Arrow /></button>
        </div>
      </form>
  );
}
