"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { EntryRow } from "@/lib/domain/entries";
import type { Food } from "@/lib/domain/foods";
import type { MealWithItems } from "@/lib/foods-data";
import { submitOrQueue, type QueueKind } from "@/lib/offline-queue";
import { updateEntry } from "./entries/actions";

/**
 * Saving without waiting. The sheet closes at once and the new numbers show straight away; the save runs
 * here, outside any screen, so it survives a tab change. If the server refuses it, the numbers go back and
 * the sheet reopens with what was typed (`failed`). No signal: the entry goes to the offline queue as before.
 */
export type Save = {
  kind: QueueKind | "edit";
  fd: FormData;
  /** What the day will look like once saved. */
  rows: EntryRow[];
  name: string;
  food?: Food;
  meal?: MealWithItems;
};
export type Failed = Save & { key: string; errors: Record<string, string>; message: string | null };
type Shown = EntryRow & { settled?: boolean };

export const OFFLINE_EDIT = "You're offline. Edits and deletes need a connection; new entries still save.";

// Both start as the very array the server renders with. A fresh [] would count as a change on load and redraw the page.
const NONE: never[] = [];
let shown: Shown[] = NONE;
let failed: Failed[] = NONE;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function drop(ids: string[]) {
  if (!shown.some((r) => ids.includes(r.id))) return;
  shown = shown.filter((r) => !ids.includes(r.id));
  changed();
}

export async function save(userId: string, s: Save) {
  const ids = s.rows.map((r) => r.id);
  if (navigator.onLine) {
    shown = [...shown.filter((r) => !ids.includes(r.id)), ...s.rows];
    changed();
  }
  let bad: { errors?: Record<string, string>; message?: string; needsConfirm?: boolean } | null = null;
  if (s.kind === "edit") {
    try {
      const r = await updateEntry(s.fd);
      if (!r.ok) bad = r;
    } catch {
      bad = { message: OFFLINE_EDIT };
    }
  } else {
    const first = s.rows[0];
    const out = await submitOrQueue(userId, s.kind, s.fd, { name: s.name, kcal: s.rows.reduce((n, r) => n + r.kcal, 0), meal: first.meal, log_date: first.log_date });
    if (out.status === "error") bad = out.result;
    if (out.status === "queued") return drop(ids);
  }
  if (bad) {
    drop(ids);
    failed = [...failed, { ...s, key: crypto.randomUUID(), errors: bad.errors ?? {}, message: bad.message ?? (Object.keys(bad.errors ?? {}).length ? null : "Couldn't save. Try again.") }];
    changed();
    return;
  }
  // Saved. Keep showing it until the day's own data includes it (below), so the number never dips in between.
  shown = shown.map((r) => (ids.includes(r.id) ? { ...r, settled: true } : r));
  changed();
  setTimeout(() => drop(ids), 5000);
}

export function dismissFailed(key: string) {
  failed = failed.filter((f) => f.key !== key);
  changed();
}

export const useFailed = () => useSyncExternalStore(subscribe, () => failed, () => NONE as Failed[]);

const same = (a: EntryRow, b: EntryRow) => a.kcal === b.kcal && a.protein_g === b.protein_g && a.fat_g === b.fat_g && a.carbs_g === b.carbs_g && a.name === b.name && a.meal === b.meal && a.notes === b.notes;

/** The day's entries plus anything just saved that the server's copy doesn't have yet. */
export function useEntries(entries: EntryRow[], date: string): EntryRow[] {
  const extra = useSyncExternalStore(subscribe, () => shown, () => NONE as Shown[]);
  useEffect(() => {
    const here = new Map(entries.map((e) => [e.id, e]));
    drop(extra.filter((r) => r.settled && here.has(r.id) && same(here.get(r.id)!, r)).map((r) => r.id));
  }, [entries, extra]);
  return useMemo(() => {
    const mine = new Map(extra.filter((r) => r.log_date === date).map((r) => [r.id, r as EntryRow]));
    if (!mine.size) return entries;
    const known = new Set(entries.map((e) => e.id));
    return [...entries.map((e) => mine.get(e.id) ?? e), ...[...mine.values()].filter((r) => !known.has(r.id))];
  }, [entries, extra, date]);
}
