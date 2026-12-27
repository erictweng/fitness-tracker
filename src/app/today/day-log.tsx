"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { logDateFor, mealFor, MEALS, type Meal } from "@/lib/domain/day";
import { macroText, NOTES_MAX, parseEntry, totals, type Required } from "@/lib/domain/entries";
import { deleteEntry, restoreEntry, updateEntry, type EntryResult } from "../entries/actions";
import { Arrow } from "@/app/arrow";
import { useDay } from "@/app/day-nav";
import { useFoodLibrary } from "@/app/food-library";
import { Sheet, type SheetHandle } from "@/app/sheet";
import { TabBar } from "@/app/tab-bar";
import { AddSheet } from "./add-sheet";
import { discardPending, retryPending, submitOrQueue, useOfflineQueue } from "@/lib/offline-queue";

export type EntryRow = {
  id: string;
  name: string;
  meal: Meal;
  kcal: number;
  protein_g: number | null;
  fat_g: number | null;
  carbs_g: number | null;
  source: "app" | "claude";
  log_date: string;
  notes: string | null;
};

type Props = {
  /** Food lists the day's meals. Calendar only adds food and shows what is waiting to sync. */
  tab: "today" | "foods";
  userId: string;
  entries: EntryRow[];
  date: string;
  timezone: string;
  dayEndHour: number;
  required: Required;
};

const MEAL_LABEL: Record<Meal, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snacks" };

const OFFLINE_EDIT = "You're offline. Edits and deletes need a connection; new entries still save.";

export function DayLog({ tab, userId, entries, date, timezone, dayEndHour, required }: Props) {
  const picker = useFoodLibrary();
  const { wanted, today } = useDay();
  const queue = useOfflineQueue(userId);
  const pendingHere = queue.filter((p) => p.preview.log_date === date);
  const [notice, setNotice] = useState<string | null>(null);
  // Another screen's + button opens this one with ?add=1. Read from the address itself, so Back doesn't reopen the sheet.
  const openAdd = useSearchParams().get("add") === "1";
  const [adding, setAdding] = useState<false | "pick" | "quick">(openAdd ? "pick" : false);
  // "Today" is decided on the phone at entry time (spec: day rules). `wanted`: the day in the header, even while it loads.
  const logDate = () => (wanted === today ? logDateFor(new Date(), timezone, dayEndHour) : wanted);
  const [editing, setEditing] = useState<EntryRow | null>(null);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => { if (openAdd) window.history.replaceState(null, "", "/"); }, [openAdd]); // so a reload doesn't reopen it

  const visible = entries.filter((e) => !hidden.has(e.id));

  function remove(e: EntryRow) {
    if (!navigator.onLine) { setEditing(null); setNotice(OFFLINE_EDIT); return; }
    setNotice(null);
    setHidden((h) => new Set(h).add(e.id));
    setEditing(null);
    setUndo({ id: e.id, name: e.name || `${e.kcal} kcal` });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 5000);
    start(async () => {
      try {
        await deleteEntry(e.id);
      } catch {
        setHidden((h) => { const n = new Set(h); n.delete(e.id); return n; });
        setUndo(null);
        setNotice(OFFLINE_EDIT);
      }
    });
  }

  function undoRemove() {
    if (!undo) return;
    const id = undo.id;
    setUndo(null);
    start(async () => {
      try {
        await restoreEntry(id);
        setHidden((h) => { const n = new Set(h); n.delete(id); return n; });
      } catch {
        setNotice("Couldn't undo while offline. Try again when you have signal.");
      }
    });
  }

  return (
    <>
      {queue.length > 0 && (
        <div role="status" className="flex flex-col gap-1 text-sm" data-testid="pending-banner">
          {queue.some((p) => !p.failed) && (
            <span>
              <span className="text-accent">●</span> {queue.filter((p) => !p.failed).length} waiting for signal · saved on this phone, syncs automatically
            </span>
          )}
          {queue.filter((p) => p.failed).map((p) => (
            <span key={p.key} className="flex items-center justify-between gap-2 text-warn">
              <span className="truncate" data-testid="pending-failed">Couldn&apos;t sync {p.preview.name || `${p.preview.kcal} kcal`}: {p.failed}</span>
              <span className="flex shrink-0">
                <button type="button" className="text-btn text-muted underline" onClick={() => retryPending(userId, p.key)}>Retry</button>
                <button type="button" className="text-btn text-muted underline" onClick={() => discardPending(userId, p.key)}>Discard</button>
              </span>
            </span>
          ))}
        </div>
      )}
      {notice && <p role="alert" className="text-sm text-warn" data-testid="offline-notice">{notice}</p>}
      {tab === "foods" && pendingHere.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Waiting to sync" data-testid="pending">
          <h2 className="text-xl">Waiting to sync</h2>
          <ul className="flex flex-col gap-2">
            {pendingHere.map((p) => (
              <li key={p.key} className="row" data-testid="pending-entry">
                <span className="flex flex-col">
                  <span>{p.preview.name || "Quick add"}</span>
                  <span className="text-xs text-muted">{MEAL_LABEL[p.preview.meal as Meal] ?? p.preview.meal} · <span className="text-accent">●</span> not synced yet</span>
                </span>
                <span className="tabular-nums">{Math.round(p.preview.kcal)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === "foods" && visible.length === 0 && pendingHere.length === 0 && (
        <p className="day-data text-muted" data-testid="empty-day">Nothing logged yet. Tap + to add your first food.</p>
      )}
      {tab === "foods" && (
        MEALS.map((m) => {
          const rows = visible.filter((e) => e.meal === m);
          if (!rows.length) return null;
          const sum = totals(rows);
          return (
            <section key={m} className="day-data overflow-x-clip lg:overflow-x-visible" aria-label={MEAL_LABEL[m]} data-testid={`meal-${m}`}>
              <div className="flex items-baseline justify-between gap-3 pb-1">
                <h2 className="text-xl">{MEAL_LABEL[m]}</h2>
                <p className="text-sm tabular-nums text-muted" data-testid="meal-total">{sum.kcal} kcal · protein {macroText(sum.protein, sum.missingProtein, sum.count)}</p>
              </div>
              <ul className="rows">
                {rows.map((e) => (
                  <SwipeRow key={e.id} onSwipeLeft={() => remove(e)}>
                    <button type="button" className="row" onClick={() => setEditing(e)} data-testid="entry">
                      <span className="flex min-w-0 flex-col">
                        <span>{e.name || "Quick add"}</span>
                        <span className="text-xs text-muted">
                          {e.protein_g === null ? "Protein N/A" : `${e.protein_g}g protein`}{e.source === "claude" && " · via Claude"}
                        </span>
                        {e.notes && <span className="line-clamp-1 text-xs text-muted" data-testid="entry-notes">{e.notes}</span>}
                      </span>
                      <span className="tabular-nums">{Math.round(e.kcal)}</span>
                    </button>
                  </SwipeRow>
                ))}
              </ul>
            </section>
          );
        })
      )}

      <TabBar active={tab} date={wanted === today ? undefined : wanted} onAdd={() => setAdding("pick")} />

      {adding === "pick" && (
        <AddSheet
          userId={userId}
          picker={picker}
          defaultMeal={mealFor(new Date(), timezone, dayEndHour)}
          logDate={logDate}
          onClose={() => setAdding(false)}
          onQuickAdd={() => setAdding("quick")}
          manageHref={tab === "foods" ? null : wanted === today ? "/foods" : `/foods?date=${wanted}`}
        />
      )}
      {adding === "quick" && (
        <EntrySheet
          title="Quick add"
          allowSaveAsFood
          required={required}
          initial={null}
          onClose={() => setAdding(false)}
          submit={async (fd) => {
            const out = await submitOrQueue(userId, "entry", fd, {
              name: String(fd.get("name") ?? ""),
              kcal: Number(fd.get("kcal")),
              meal: String(fd.get("meal") ?? ""),
              log_date: String(fd.get("log_date") ?? ""),
            });
            return out.status === "error" ? out.result : { ok: true };
          }}
          prepare={(fd) => {
            fd.set("id", crypto.randomUUID());
            fd.set("logged_at", new Date().toISOString());
            fd.set("log_date", logDate());
          }}
          defaultMeal={mealFor(new Date(), timezone, dayEndHour)}
        />
      )}
      {editing && (
        <EntrySheet
          title="Edit"
          required={required}
          initial={editing}
          onClose={() => setEditing(null)}
          submit={async (fd) => {
            if (!navigator.onLine) return { ok: false, message: OFFLINE_EDIT };
            try {
              return await updateEntry(fd);
            } catch {
              return { ok: false, message: OFFLINE_EDIT };
            }
          }}
          prepare={(fd) => { fd.set("id", editing.id); fd.set("log_date", editing.log_date); }}
          defaultMeal={editing.meal}
          onDelete={() => remove(editing)}
        />
      )}

      {undo && (
        <div role="status" className="toast" data-testid="undo-toast">
          <span className="truncate">Deleted {undo.name}</span>
          <button type="button" className="text-btn -mr-3 text-accent" onClick={undoRemove}>Undo</button>
        </div>
      )}
    </>
  );
}

function SwipeRow({ children, onSwipeLeft }: { children: React.ReactNode; onSwipeLeft: () => void }) {
  const startX = useRef<number | null>(null);
  const [drag, setDrag] = useState<{ active: boolean; dx: number }>({ active: false, dx: 0 });
  const end = (commit: boolean) => {
    if (commit && drag.dx < -90) onSwipeLeft();
    startX.current = null;
    setDrag({ active: false, dx: 0 });
  };
  return (
    <li
      className="touch-pan-y"
      style={{ transform: `translateX(${Math.min(0, drag.dx)}px)`, transition: drag.active ? "none" : "transform 150ms" }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        startX.current = e.clientX;
        setDrag({ active: true, dx: 0 });
      }}
      onPointerMove={(e) => { if (startX.current !== null) setDrag({ active: true, dx: e.clientX - startX.current }); }}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
    >
      {children}
    </li>
  );
}

type SheetProps = {
  title: string;
  required: Required;
  initial: EntryRow | null;
  defaultMeal: Meal;
  onClose: () => void;
  submit: (fd: FormData) => Promise<EntryResult>;
  prepare: (fd: FormData) => void;
  onDelete?: () => void;
  allowSaveAsFood?: boolean;
};

function EntrySheet({ title, required, initial, defaultMeal, onClose, submit, prepare, onDelete, allowSaveAsFood }: SheetProps) {
  const sheet = useRef<SheetHandle>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmBig, setConfirmBig] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ackWarning = useRef(false);
  const idRef = useRef<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const local = parseEntry(fd, required);
    if (!local.ok) { setErrors(local.errors); return; }
    setErrors({});
    if (local.warnings.length && !ackWarning.current) {
      setWarning(local.warnings[0]);
      ackWarning.current = true;
      return;
    }
    if (local.needsConfirm && !confirmBig) { setConfirmBig(true); return; }
    if (confirmBig) fd.set("confirm", "1");
    prepare(fd);
    // Keep the same id across retries/double taps so the server stores one entry.
    if (!initial) {
      if (idRef.current) fd.set("id", idRef.current);
      else idRef.current = String(fd.get("id"));
    }
    start(async () => {
      const r = await submit(fd);
      if (r.ok) sheet.current?.close();
      else if (r.needsConfirm) setConfirmBig(true);
      else { setErrors(r.errors ?? {}); setMessage(r.message ?? null); }
    });
  }

  const v = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  const label = (k: "protein" | "fat" | "carbs", text: string) => `${text}${required[k] ? "" : " (optional)"}`;

  return (
    <Sheet ref={sheet} title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={onSubmit}
        onChange={() => { ackWarning.current = false; setWarning(null); setConfirmBig(false); }}
      >
        <Input name="name" label="Name (optional)" defaultValue={initial?.name ?? ""} error={errors.name} inputMode="text" />
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <Input name="kcal" label="Calories" defaultValue={v(initial?.kcal)} error={errors.kcal} data-autofocus={initial ? undefined : ""} />
          <Input name="protein_g" label={label("protein", "Protein g")} defaultValue={v(initial?.protein_g)} error={errors.protein_g} />
          <Input name="fat_g" label={label("fat", "Fat g")} defaultValue={v(initial?.fat_g)} error={errors.fat_g} />
          <Input name="carbs_g" label={label("carbs", "Carbs g")} defaultValue={v(initial?.carbs_g)} error={errors.carbs_g} />
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">Notes (optional)</span>
          <textarea
            name="notes"
            className="input min-h-16"
            maxLength={NOTES_MAX}
            defaultValue={initial?.notes ?? ""}
            placeholder="Portion, guesses, source link…"
            aria-invalid={!!errors.notes}
          />
          {errors.notes && <span className="text-sm text-warn">{errors.notes}</span>}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">Meal</span>
          <select name="meal" className="input" defaultValue={defaultMeal}>
            {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}
          </select>
        </label>
        {allowSaveAsFood && (
          <label className="check text-sm">
            <input type="checkbox" name="save_food" /> Save as food (needs a name) for 2-tap re-logging
          </label>
        )}
        {errors.log_date && <p className="text-sm text-warn">{errors.log_date}</p>}
        {warning && <p role="alert" className="text-sm text-warn">{warning} Tap Save again to keep it.</p>}
        {confirmBig && <p role="alert" className="text-sm text-warn">That&apos;s over 5,000 kcal in one entry. Sure? Tap Save again.</p>}
        {message && <p role="alert" className="text-sm text-warn">{message}</p>}
        <div className="flex gap-2">
          {onDelete && <button type="button" className="btn btn-ghost text-danger" onClick={onDelete}>Delete</button>}
          <button className="btn flex-1" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"} <Arrow /></button>
        </div>
      </form>
    </Sheet>
  );
}

function Input({ name, label, error, ...rest }: { name: string; label: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <input name={name} className="input" inputMode="decimal" autoComplete="off" aria-invalid={!!error} {...rest} />
      {error && <span className="text-sm text-warn">{error}</span>}
    </label>
  );
}
