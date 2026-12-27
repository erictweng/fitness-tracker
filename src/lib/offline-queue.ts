"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { addEntry } from "@/app/entries/actions";
import { logFood, logMeal } from "@/app/foods/actions";
import { applyStep, classify, resetItem, type SendResult } from "@/lib/domain/queue";

/**
 * Offline logging (spec: "No signal"). New entries made without a connection are kept
 * on the phone and sent when it's back. Every queued item carries the client-generated
 * entry id(s), and the server upserts by id, so a retry never creates a duplicate.
 *
 * A log is written here before it is sent and removed once the server answers. The sheet closes without
 * waiting, so if the app is closed in between, the entry is still on the phone and goes out next time.
 *
 * Stored in localStorage, keyed by user id, so a queue never syncs into another account.
 * Only *new* logs are queued; edits and deletes need a connection.
 */
export type QueueKind = "entry" | "food" | "meal";
export type Pending = {
  key: string;
  kind: QueueKind;
  fields: Record<string, string>;
  preview: { name: string; kcal: number; meal: string; log_date: string };
  queuedAt: string;
  failed?: string;
  attempts?: number;
};
type Result = SendResult;

const EVENT = "ft-queue";
const FLUSH = "ft-queue-flush";
const PREFIX = "ft-queue-v1:";
const storageKey = (userId: string) => `${PREFIX}${userId}`;
const ACTIONS: Record<QueueKind, (fd: FormData) => Promise<Result>> = { entry: addEntry, food: logFood, meal: logMeal };

function readRaw(userId: string): string {
  try {
    return localStorage.getItem(storageKey(userId)) ?? "[]";
  } catch {
    return "[]";
  }
}

export function readQueue(userId: string): Pending[] {
  try {
    const v = JSON.parse(readRaw(userId));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeQueue(userId: string, q: Pending[]) {
  localStorage.setItem(storageKey(userId), JSON.stringify(q));
  window.dispatchEvent(new Event(EVENT));
}

function toFormData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function enqueue(userId: string, item: Pending) {
  const q = readQueue(userId).filter((p) => p.key !== item.key);
  writeQueue(userId, [...q, item]);
}

/** Being sent by this page right now: not "waiting", and not to be sent twice. Gone if the app is closed, which is the point. */
const inFlight = new Set<string>();

/**
 * A page loaded while the last page's save was landing can miss it: read too early, and the queue is already
 * empty. So each save leaves its time, and a page that started loading before that time refreshes once.
 */
const LAST_SAVE = "ft-last-save";
const now = () => performance.timeOrigin + performance.now();
let checkedLoad = false;

async function send(kind: QueueKind, fd: FormData): Promise<Result> {
  const r = await ACTIONS[kind](fd);
  try { localStorage.setItem(LAST_SAVE, String(now())); } catch {}
  return r;
}

function loadedDuringSave(): boolean {
  if (checkedLoad) return false;
  checkedLoad = true;
  try {
    return Number(localStorage.getItem(LAST_SAVE) ?? 0) > performance.timeOrigin;
  } catch {
    return false;
  }
}

/** What the screen should list as waiting. */
function waitingRaw(userId: string): string {
  const raw = readRaw(userId);
  return inFlight.size === 0 || raw === "[]" ? raw : JSON.stringify(readQueue(userId).filter((p) => !inFlight.has(p.key)));
}

export type SubmitOutcome = { status: "saved" } | { status: "queued" } | { status: "error"; result: Result & { ok: false } };

/** Send a new log now, or keep it on the phone if there's no connection. */
export async function submitOrQueue(
  userId: string,
  kind: QueueKind,
  fd: FormData,
  preview: Pending["preview"],
): Promise<SubmitOutcome> {
  const fields: Record<string, string> = {};
  fd.forEach((v, k) => { fields[k] = String(v); });
  const item: Pending = { key: fields.id || fields.ids, kind, fields, preview, queuedAt: new Date().toISOString() };
  if (!navigator.onLine) {
    enqueue(userId, item);
    return { status: "queued" };
  }
  inFlight.add(item.key);
  try {
    enqueue(userId, item);
  } catch { /* storage full or blocked: still send it */ }
  try {
    const r = await send(kind, fd);
    inFlight.delete(item.key);
    discardPending(userId, item.key);
    return r.ok ? { status: "saved" } : { status: "error", result: r };
  } catch {
    // The request never got an answer (dropped signal): keep it and retry later.
    inFlight.delete(item.key);
    enqueue(userId, item);
    return { status: "queued" };
  }
}

let flushing = false;

/**
 * Send queued items in order. Returns how many were saved. Stops at the first network
 * failure; an item the server keeps refusing is skipped (and shown as failed after
 * MAX_ATTEMPTS) so it can never hold up the ones behind it.
 */
export async function flushQueue(userId: string): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let saved = 0;
  try {
    for (const item of readQueue(userId)) {
      if (item.failed || inFlight.has(item.key)) continue;
      let r: Result;
      try {
        r = await send(item.kind, toFormData(item.fields));
      } catch {
        break; // still offline (or the session needs a fresh sign-in): keep everything
      }
      const step = classify(r);
      if (step.kind === "saved") saved += 1;
      writeQueue(userId, applyStep(readQueue(userId), item.key, step));
    }
  } finally {
    flushing = false;
  }
  return saved;
}

/** Retry button: put the item back in line and try right away. */
export function retryPending(userId: string, key: string) {
  writeQueue(userId, resetItem(readQueue(userId), key));
  window.dispatchEvent(new Event(FLUSH));
}

/** Forget this user's unsent entries on this phone (sign-out). */
export function clearQueue(userId: string) {
  try {
    localStorage.removeItem(storageKey(userId));
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

/** Forget every account's unsent entries on this phone (after an account is deleted). */
export function clearAllQueues() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

export function discardPending(userId: string, key: string) {
  const q = readQueue(userId);
  if (q.some((p) => p.key === key)) writeQueue(userId, q.filter((p) => p.key !== key));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Live view of this user's queue; syncs on load, when the phone comes back online, and every 30 s. */
export function useOfflineQueue(userId: string): Pending[] {
  const raw = useSyncExternalStore(subscribe, () => waitingRaw(userId), () => "[]");
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const missed = loadedDuringSave();
      const n = await flushQueue(userId);
      if ((n > 0 || missed) && alive) router.refresh();
    };
    void run();
    window.addEventListener("online", run);
    window.addEventListener(FLUSH, run);
    const t = setInterval(run, 30_000);
    return () => {
      alive = false;
      window.removeEventListener("online", run);
      window.removeEventListener(FLUSH, run);
      clearInterval(t);
    };
  }, [userId, router]);
  return useMemo(() => {
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? (v as Pending[]) : [];
    } catch {
      return [];
    }
  }, [raw]);
}
