"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { logDateFor, MEAL_LABEL, mealFor, MEALS, type Meal } from "@/lib/domain/day";
import { macroText, totals, type EntryRow, type Required } from "@/lib/domain/entries";
import { deleteEntry, restoreEntry, updateEntry } from "../entries/actions";
import { attempt } from "@/app/attempt";
import { useDay } from "@/app/day-nav";
import { useFoodLibrary } from "@/app/food-library";
import { TabBar } from "@/app/tab-bar";
import { UndoToast, useUndoDelete } from "@/app/undo";
import { AddSheet } from "./add-sheet";
import { EntrySheet } from "./entry-sheet";
import { SwipeRow } from "./swipe-row";
import { discardPending, retryPending, submitOrQueue, useOfflineQueue } from "@/lib/offline-queue";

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

const OFFLINE_EDIT = "You're offline. Edits and deletes need a connection; new entries still save.";

export function DayLog({ tab, userId, entries, date, timezone, dayEndHour, required }: Props) {
  const picker = useFoodLibrary();
  const { wanted, today } = useDay();
  const queue = useOfflineQueue(userId);
  const pendingHere = queue.filter((p) => p.preview.log_date === date);
  // Another screen's + button opens this one with ?add=1. Read from the address itself, so Back doesn't reopen the sheet.
  const openAdd = useSearchParams().get("add") === "1";
  const [adding, setAdding] = useState<false | "pick" | "quick">(openAdd ? "pick" : false);
  // "Today" is decided on the phone at entry time (spec: day rules). `wanted`: the day in the header, even while it loads.
  const logDate = () => (wanted === today ? logDateFor(new Date(), timezone, dayEndHour) : wanted);
  const [editing, setEditing] = useState<EntryRow | null>(null);
  const { visible, undo, problem, remove, undoRemove } = useUndoDelete(entries, { remove: deleteEntry, restore: restoreEntry, offline: OFFLINE_EDIT });

  useEffect(() => { if (openAdd) window.history.replaceState(null, "", "/"); }, [openAdd]); // so a reload doesn't reopen it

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
      {problem && <p role="alert" className="text-sm text-warn" data-testid="offline-notice">{problem}</p>}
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
            return attempt(() => updateEntry(fd));
          }}
          prepare={(fd) => { fd.set("id", editing.id); fd.set("log_date", editing.log_date); }}
          defaultMeal={editing.meal}
          onDelete={() => { setEditing(null); remove(editing); }}
        />
      )}

      {undo && <UndoToast onUndo={undoRemove}>Deleted {undo.name || `${undo.kcal} kcal`}</UndoToast>}
    </>
  );
}
