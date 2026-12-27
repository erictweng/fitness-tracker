"use client";

import { use, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useDay } from "@/app/day-nav";
import { Slide } from "@/app/slide";
import { heatFill, OverDot } from "@/app/history/heat-square";
import { addDays, longDate, monthOf } from "@/lib/domain/day";
import { heatLevel, heatText, weekday } from "@/lib/domain/heatmap";
import type { Trend } from "@/lib/history-data";

const GRID = "month-grid";
const CELL = "flex items-center justify-center rounded-[2px]";

/** Calendar cells for the month: null pads the first week so columns are weekdays, Sunday first. */
function cellsOf(date: string): (string | null)[] {
  const { first, last } = monthOf(date);
  const out: (string | null)[] = Array(weekday(first)).fill(null);
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}

export const weeksOf = (date: string) => Math.ceil(cellsOf(date).length / 7);

/** The last month shown, so coming back to the Calendar draws it at once while a fresh copy loads. */
let last: { date: string; trend: Trend } | null = null;
export const lastTrend = (date: string) => (last?.date === date ? last.trend : null);

/** The month as last seen, or empty space of the same size, so nothing jumps when the data arrives. */
export function MonthGridLoading({ date }: { date: string }) {
  if (last && monthOf(last.date).first === monthOf(date).first) return <Plot date={date} data={last.trend} />;
  return <div className={GRID} aria-hidden>{cellsOf(date).map((_, i) => <span key={i} className={CELL} />)}</div>;
}

export function MonthGrid({ date, trend }: { date: string; trend: Promise<Trend | null> }) {
  const data = use(trend);
  useEffect(() => { if (data) last = { date, trend: data }; }, [date, data]);
  if (!data) return <p className="flex-1 text-sm text-warn" role="alert">Couldn&apos;t load the month. Your log is safe.</p>;
  return (
    <Slide k={date.slice(0, 7)} fade outer="flex flex-1 flex-col" className="flex flex-1 flex-col">
      <Plot date={date} data={data} />
    </Slide>
  );
}

const HOLD_MS = 200;

/**
 * Calories for the month on screen, the open day ringed. Tap a day to open it, or slide to read days
 * and let go on the one you want. The reading floats over the squares; a plain tap never shows it.
 */
function Plot({ date, data }: { date: string; data: Trend }) {
  const { wanted, go } = useDay();
  const [held, setHeld] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const plot = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const days = new Map(data.month.map((d) => [d.date, d]));

  /** The whole plot is the target: the past day nearest the finger. */
  function nearest(e: PointerEvent): string | null {
    let best: string | null = null, min = Infinity;
    for (const el of plot.current!.querySelectorAll<HTMLElement>("button")) {
      const r = el.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - r.left - r.width / 2, (e.clientY - r.top - r.height / 2) * (r.width / r.height));
      if (dist < min) { min = dist; best = el.dataset.date!; }
    }
    return best;
  }
  function press(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setHeld(nearest(e));
    timer.current = setTimeout(() => setReading(true), HOLD_MS);
  }
  function slide(e: PointerEvent) {
    const d = held && nearest(e);
    if (!d || d === held) return;
    setHeld(d);
    setReading(true);
  }
  function release(open: boolean) {
    if (timer.current) clearTimeout(timer.current);
    if (open && held) go(held);
    setHeld(null);
    setReading(false);
  }

  function onKeyDown(e: KeyboardEvent, d: string) {
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    plot.current!.querySelector<HTMLElement>(`button[data-date="${addDays(d, move)}"]`)?.focus();
  }

  const cells = cellsOf(date), weeks = weeksOf(date);
  const ringed = reading && held ? held : wanted;
  const at = cells.indexOf(ringed);
  return (
    <div
      ref={plot}
      role="group"
      aria-label={`${monthOf(date).name}, calories by day`}
      className={`${GRID} touch-pan-y select-none ${monthOf(wanted).first === monthOf(date).first ? "" : "day-data"}`}
      onPointerDown={press}
      onPointerMove={slide}
      onPointerUp={() => release(true)}
      onPointerCancel={() => release(false)}
      data-testid="month-heatmap"
    >
      {cells.map((d, i) => {
        if (!d) return <span key={i} className={CELL} />;
        const day = days.get(d);
        if (!day) return <span key={i} className={`${CELL} border border-border`} data-date={d} data-level="future" />;
        const level = heatLevel(day, "kcal");
        return (
          <button
            key={i}
            type="button"
            tabIndex={d === date ? 0 : -1}
            aria-current={d === date ? "date" : undefined}
            aria-label={`${longDate(d)}: ${heatText(day, "kcal")}`}
            onClick={(e) => { if (e.detail === 0) go(d); }} // keyboard and screen readers; touch goes through release()
            onKeyDown={(e) => onKeyDown(e, d)}
            className={`${CELL} ${level === 0 ? "" : "stitch"}`}
            style={{ backgroundColor: heatFill(level) }}
            data-date={d}
            data-level={level}
          >
            {level === "over" && <span className="flex size-3.5 items-center justify-center"><OverDot /></span>}
          </button>
        );
      })}
      {/* One outline for the whole month: it glides to a new day, and follows a sliding finger exactly. */}
      {at >= 0 && (
        <span
          key={monthOf(date).first}
          className="day-ring"
          style={{ "--weeks": weeks, transform: `translate(calc(${at % 7} * (100% + 4px)), calc(${Math.floor(at / 7)} * (100% + 4px)))`, transition: reading ? "none" : undefined } as CSSProperties}
          data-testid="day-ring"
          data-day={ringed}
          aria-hidden
        />
      )}
      {reading && held && <Reading at={cells.indexOf(held)} weeks={weeks} text={`${longDate(held).split(",")[0]} · ${heatText(days.get(held)!, "kcal")}`} />}
    </div>
  );
}

/** Sits just above the finger, kept inside the grid's width. */
function Reading({ at, weeks, text }: { at: number; weeks: number; text: string }) {
  const col = at % 7;
  const x = col < 3 ? "left-0" : col > 3 ? "right-0" : "left-1/2 -translate-x-1/2";
  return <p className={`reading ${x}`} style={{ bottom: `${100 - (Math.floor(at / 7) / weeks) * 100}%` }} data-testid="month-reading">{text}</p>;
}
