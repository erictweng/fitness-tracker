"use client";

import { useLayoutEffect, useRef } from "react";
import { crossFade, ghostOf, justWentBack, reduced } from "./motion";

const TABS = ["/", "/foods", "/history", "/settings"];
type Left = { ghost: HTMLElement; path: string; day: boolean; at: number };
let left: Left | null = null;

/** What to fade in: the largest pieces that don't hold something that must stay put (the menu, an open sheet, a steady date). */
function pieces(box: Element, still: string): Element[] {
  return [...box.children].flatMap((el) => {
    if (el.matches(still)) return [];
    return el.querySelector(still) || getComputedStyle(el).display === "contents" ? pieces(el, still) : [el];
  });
}

/**
 * Cross-fades from one screen to the next; the bottom bar stays put. Going into a sub-page moves it in
 * from the right, back out from the left. Not the browser's view transitions: those ignore taps while they run.
 */
export function PageFade() {
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const main = mark.current?.closest("main");
    if (!main) return;
    const path = location.pathname, day = main.classList.contains("page-day");
    const from = left;
    left = null;
    if (from && from.path !== path && performance.now() - from.at < 1000 && !justWentBack() && !reduced()) {
      const depth = (p: string) => (TABS.includes(p) ? 0 : 1);
      const steady = from.day && day; // Calendar and Food share the date row
      if (steady) from.ghost.querySelector("header")!.style.visibility = "hidden";
      document.body.append(from.ghost);
      crossFade(from.ghost, pieces(main, `nav[data-testid=tab-bar], dialog, .toast, .loading-pill${steady ? ", header" : ""}`), depth(path) - depth(from.path));
    }
    return () => {
      const r = main.getBoundingClientRect(), ghost = ghostOf(main);
      Object.assign(ghost.style, { position: "fixed", top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px`, minHeight: "0", zIndex: "1", opacity: "1" });
      left = { ghost, path, day, at: performance.now() };
    };
  }, []);
  return <span ref={mark} hidden />;
}
