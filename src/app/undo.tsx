"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { attempt } from "./attempt";

const UNDO_MS = 5000;

/** What can be undone right now, or null. It goes away by itself after five seconds. */
export function useUndo<T>() {
  const [undo, setUndo] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function offer(next: T | null) {
    clearTimeout(timer.current);
    setUndo(next);
    if (next !== null) timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  }
  return { undo, offer, withdraw: (item: T) => setUndo((now) => (now === item ? null : now)) };
}

export function UndoToast({ children, onUndo, testId = "undo-toast" }: { children: ReactNode; onUndo: () => void; testId?: string }) {
  return (
    <div role="status" className="toast" data-testid={testId}>
      <span className="truncate">{children}</span>
      <button type="button" className="text-btn -mr-3 text-accent" onClick={onUndo}>Undo</button>
    </div>
  );
}

type Answer = { ok: boolean; message?: string };

/**
 * Deleting a row with a way back. The row leaves the list at once. If the delete fails it returns, with
 * the reason in `problem`: "Deleted" must never be said about something that is still there.
 */
export function useUndoDelete<T extends { id: string }>(rows: T[], act: { remove: (id: string) => Promise<Answer>; restore: (id: string) => Promise<Answer>; offline: string }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const { undo, offer, withdraw } = useUndo<T>();
  const [, start] = useTransition();
  const show = (id: string) => setHidden((h) => new Set([...h].filter((x) => x !== id)));

  function remove(row: T) {
    setProblem(navigator.onLine ? null : act.offline);
    if (!navigator.onLine) return;
    setHidden((h) => new Set(h).add(row.id));
    offer(row);
    start(async () => {
      const r = await attempt(() => act.remove(row.id));
      if (r.ok) return;
      show(row.id);
      withdraw(row);
      setProblem(r.message ?? "Couldn't delete. Try again.");
    });
  }

  function undoRemove() {
    if (!undo) return;
    const row = undo;
    setProblem(null);
    offer(null);
    start(async () => {
      const r = await attempt(() => act.restore(row.id));
      if (r.ok) return show(row.id);
      offer(row);
      setProblem(r.message ?? "Couldn't undo. Try again.");
    });
  }

  return { visible: rows.filter((r) => !hidden.has(r.id)), undo, problem, remove, undoRemove };
}
