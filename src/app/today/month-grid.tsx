"use client";

import { use, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useDay } from "@/app/day-nav";
import { heatFill, OverDot } from "@/app/history/heat-square";
import { addDays, longDate, monthOf } from "@/lib/domain/day";
import { heatLevel, heatText, weekday } from "@/lib/domain/heatmap";
import type { Trend } from "@/lib/history-data";

const GRID = "grid grid-cols-7 gap-1 lg:gap-x-1.5";
const CELL = "day-cell flex h-5 items-center justify-center rounded-[2px]";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Calendar cells for the month: null pads the first week so columns are weekdays, Sunday first. */
function cellsOf(date: string): (string | null)[] {
  const { first, last } = monthOf(date);
  const out: (string | null)[] = Array(weekday(first)).fill(null);
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Desktop only: a phone's grid is too small to letter. */
function Weekdays() {
  return WEEKDAYS.map((w) => <span key={w} className="hidden text-xs text-muted lg:block" aria-hidden>{w}</span>);
}

/** Same height as the real thing, so nothing jumps when it arrives. */
export function MonthGridLoading({ date }: { date: string }) {
  return <div className={GRID} aria-hidden><Weekdays />{cellsOf(date).map((_, i) => <span key={i} className={CELL} />)}</div>;
}

/**
 * Calories for the month on screen, the open day ringed. Tap a day to open it, or slide to read days
 * and let go on the one you want. Scrolling the page over it does nothing. A mouse reads days as it passes.
 */
export function MonthGrid({ date, trend, onRead, onOpen }: { date: string; trend: Promise<Trend | null>; onRead: (text: string | null) => void; onOpen: () => void }) {
  const data = use(trend);
  const { wanted, go } = useDay();
  const [held, setHeld] = useState<string | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  if (!data) return <p className="text-sm text-warn" role="alert">Couldn&apos;t load the month. Your log is safe.</p>;
  const days = new Map(data.month.map((d) => [d.date, d]));

  function open(d: string) {
    onOpen();
    go(d);
  }

  /** The whole plot is the target: the day nearest the finger, or null when that day hasn't come yet. */
  function nearest(e: PointerEvent): string | null {
    let best: string | null = null, min = Infinity;
    for (const el of plot.current!.querySelectorAll<HTMLElement>("[data-date]")) {
      const r = el.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - r.left - r.width / 2, (e.clientY - r.top - r.height / 2) * 1.8);
      if (dist < min) { min = dist; best = el.dataset.date!; }
    }
    return best && days.has(best) ? best : null;
  }
  const words = (d: string) => `${longDate(d).split(",")[0]} · ${heatText(days.get(d)!, "kcal")}`;
  function read(e: PointerEvent) {
    const d = nearest(e);
    if (!d || d === held) return;
    setHeld(d);
    onRead(words(d));
  }
  /** Only where the reading has its own line (desktop), so it never covers the choices under the grid. */
  function hover(e: PointerEvent) {
    if (e.pointerType !== "mouse" || !matchMedia("(min-width: 64rem)").matches) return;
    const d = nearest(e);
    onRead(d ? words(d) : null);
  }
  /** With a mouse, letting go away from the grid means never mind. A finger may drift off it. */
  function away(e: PointerEvent) {
    const r = plot.current!.getBoundingClientRect();
    return e.pointerType === "mouse" && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  }
  function release(go: boolean) {
    if (go && held) open(held);
    setHeld(null);
    onRead(null);
  }

  function onKeyDown(e: KeyboardEvent, d: string) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    plot.current!.querySelector<HTMLElement>(`button[data-date="${addDays(d, move)}"]`)?.focus();
  }

  const ringed = held ?? wanted;
  return (
    <div
      ref={plot}
      role="group"
      aria-label={`${monthOf(date).name}, calories by day`}
      className={`${GRID} touch-pan-y select-none ${monthOf(wanted).first === monthOf(date).first ? "" : "day-data"}`}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); read(e); } }}
      onPointerMove={(e) => { if (held) read(e); else hover(e); }}
      onPointerLeave={() => { if (!held) onRead(null); }}
      onPointerUp={(e) => release(!away(e))}
      onPointerCancel={() => release(false)}
      data-testid="month-heatmap"
    >
      <Weekdays />
      {cellsOf(date).map((d, i) => {
        if (!d) return <span key={i} className={CELL} />;
        const day = days.get(d);
        if (!day) return <span key={i} className={`${CELL} border border-border`} data-date={d} data-day={Number(d.slice(8))} data-level="future" />;
        const level = heatLevel(day, "kcal");
        return (
          <button
            key={i}
            type="button"
            tabIndex={d === date ? 0 : -1}
            aria-current={d === date ? "date" : undefined}
            aria-label={`${longDate(d)}: ${heatText(day, "kcal")}`}
            onClick={(e) => { if (e.detail === 0) open(d); }} // keyboard and screen readers; touch goes through release()
            onKeyDown={(e) => onKeyDown(e, d)}
            className={`${CELL} ${level === 0 ? "" : "stitch"} ${d === ringed ? "ring-2 ring-text" : ""}`}
            style={{ backgroundColor: heatFill(level) }}
            data-date={d}
            data-day={Number(d.slice(8))}
            data-level={level}
          >
            {level === "over" && <span className="flex size-3.5 items-center justify-center"><OverDot /></span>}
          </button>
        );
      })}
    </div>
  );
}
