"use client";

import { useSyncExternalStore } from "react";

/**
 * Opening a screen without signal. Next.js answers a failed screen load by sending the browser to the
 * URL, which offline means the browser's error page. Here the load waits for signal and tries again.
 *
 * Only screen loads (GET, `_rsc`). Saves must keep failing right away so lib/offline-queue.ts can store
 * them on the phone; that is why Next's experimental `useOffline`, which holds saves too, is not used.
 */
let waiting = false;
const listeners = new Set<() => void>();
function setWaiting(v: boolean) {
  if (v === waiting) return;
  waiting = v;
  listeners.forEach((l) => l());
}

let back: Promise<void> | null = null;
/** Resolves when the server answers again. One check at a time, however many loads are waiting. */
function signalBack(real: typeof fetch): Promise<void> {
  back ??= (async () => {
    for (let wait = 500; ; wait = Math.min(wait * 2, 4000)) {
      await new Promise<void>((ok) => {
        const done = () => { clearTimeout(t); window.removeEventListener("online", done); ok(); };
        const t = setTimeout(done, wait);
        window.addEventListener("online", done);
      });
      try {
        await real("/icon-192.png", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) });
        break;
      } catch { /* still nothing */ }
    }
    back = null;
    setWaiting(false);
  })();
  return back;
}

function isScreenLoad(input: RequestInfo | URL, init?: RequestInit) {
  if ((init?.method ?? "GET") !== "GET" || input instanceof Request) return false;
  const url = new URL(String(input), location.href);
  return url.origin === location.origin && url.searchParams.has("_rsc");
}

const w = typeof window === "undefined" ? null : (window as Window & { ftSignal?: true });
if (w && !w.ftSignal) {
  w.ftSignal = true;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!isScreenLoad(input, init)) return real(input, init);
    for (;;) {
      try {
        return await real(input, init);
      } catch (e) {
        if (init?.signal?.aborted) throw e;
        setWaiting(true);
        await signalBack(real);
      }
    }
  };
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Shown while a screen or day is on its way (after half a second, see .loading-pill). */
export function LoadingPill() {
  const noSignal = useSyncExternalStore(subscribe, () => waiting, () => false);
  return <span role="status" className="loading-pill">{noSignal ? "No signal. Opens when you’re back online." : "Loading…"}</span>;
}
