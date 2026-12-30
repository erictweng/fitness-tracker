"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const AWAY_MS = 30_000;

/**
 * Screens are kept for a minute or so to make moving around instant. Coming back to the app after a
 * while loads them again: an AI app or another device may have logged something, or it's a new day.
 * Checks for signal first, because a refresh without it replaces the app with the browser's error page.
 */
export function FreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let left = 0;
    async function onChange() {
      if (document.visibilityState === "hidden") { left = Date.now(); return; }
      if (!left || Date.now() - left < AWAY_MS || document.querySelector("dialog[open]")) return;
      left = 0;
      try {
        if ((await fetch("/icon-192.png", { method: "HEAD", cache: "no-store" })).ok) router.refresh();
      } catch { /* no signal: keep what's on screen */ }
    }
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [router]);
  return null;
}
