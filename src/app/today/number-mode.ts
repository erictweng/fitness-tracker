"use client";

import { useSyncExternalStore } from "react";

/** Which numbers the Calendar shows. Kept outside the page so changing day or tab doesn't reset it; a fresh open starts on Day. */
export type Mode = "day" | 7 | 30;

let mode: Mode = "day";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function setMode(m: Mode) {
  mode = m;
  listeners.forEach((l) => l());
}

export function useMode(): Mode {
  return useSyncExternalStore(subscribe, () => mode, () => "day");
}
