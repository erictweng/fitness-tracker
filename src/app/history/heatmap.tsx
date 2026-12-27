"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Arrow } from "@/app/arrow";
import { NavigationLink } from "@/app/navigation-link";
import { heatLevel, heatText, type HeatDay, type HeatLevel, type HeatMetric } from "@/lib/domain/heatmap";
import { heatFill, OverDot } from "./heat-square";

const METRICS: { id: HeatMetric; label: string }[] = [
  { id: "kcal", label: "Calories" },
  { id: "protein", label: "Protein" },
  { id: "workouts", label: "Workouts" },
];
const LEGEND: Record<HeatMetric, [string, string]> = {
  kcal: ["Under", "On target"],
  protein: ["Low", "Target hit"],
  workouts: ["Short", "60+ min"],
};
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LEVELS: HeatLevel[] = [1, 2, 3, 4];

const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];

/** `days` starts on a Sunday and ends today. Columns are weeks, rows are weekdays. */
export function Heatmap({ days }: { days: HeatDay[] }) {
  const last = days.length - 1;
  const [metric, setMetric] = useState<HeatMetric>("kcal");
  // Kept by date: when a new week starts while the page is open, the squares shift.
  const [picked, setPicked] = useState(days[last].date);
  const at = days.findIndex((d) => d.date === picked);
  const selected = at < 0 ? last : at;
  const setSelected = (i: number) => setPicked(days[i].date);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);

  const weeks: HeatDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const label = (i: number) => `${WEEKDAYS[i % 7]}, ${month(days[i].date)} ${Number(days[i].date.slice(8))}`;

  function onKeyDown(e: KeyboardEvent, i: number) {
    const move = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    const next = i + move;
    if (next < 0 || next > last) return;
    setSelected(next);
    cells.current[next]?.focus();
  }

  /** The whole plot is the touch target: pick the square nearest the finger, and keep following it. */
  function scrub(e: PointerEvent<HTMLDivElement>) {
    if (e.type === "pointermove" && e.buttons === 0) return;
    const a = cells.current[0]?.getBoundingClientRect();
    const b = cells.current[7]?.getBoundingClientRect();
    const down = cells.current[1]?.getBoundingClientRect();
    if (!a || !b || !down) return;
    const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
    const col = clamp(Math.round((e.clientX - a.left - a.width / 2) / (b.left - a.left)), weeks.length - 1);
    const row = clamp(Math.round((e.clientY - a.top - a.height / 2) / (down.top - a.top)), 6);
    setSelected(Math.min(col * 7 + row, last));
  }

  const day = days[selected];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="heatmap-title" data-testid="heatmap">
      <h2 id="heatmap-title" className="text-xl">Last {weeks.length} weeks</h2>
      <div className="-mt-2 flex gap-5" role="group" aria-label="Heat map shows">
        {METRICS.map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === metric} onClick={() => setMetric(m.id)} className="choice">{m.label}</button>
        ))}
      </div>

      <div className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-x-12">
        <div className="flex gap-[3px]">
          <div className="flex w-7 shrink-0 flex-col gap-[3px] pt-4 text-[11px] text-muted" aria-hidden>
            {WEEKDAYS.map((w, r) => (
              <span key={w} className="flex flex-1 items-center">{r % 2 === 1 ? w.slice(0, 3) : ""}</span>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 touch-pan-y select-none gap-[3px]" role="group" aria-label="Days, use arrow keys to move" onPointerDown={scrub} onPointerMove={scrub} data-testid="heat-plot">
            {weeks.map((week, c) => (
              <div key={week[0].date} className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="h-[13px] overflow-visible whitespace-nowrap text-[11px] leading-[13px] text-muted" aria-hidden>
                  {/* Skip the first column's label when the next column starts a new month, so they don't collide. */}
                  {(c === 0 ? !weeks[1] || month(weeks[1][0].date) === month(week[0].date) : month(week[0].date) !== month(weeks[c - 1][0].date))
                    ? month(week[0].date)
                    : ""}
                </span>
                {week.map((d, r) => {
                  const i = c * 7 + r;
                  const level = heatLevel(d, metric);
                  return (
                    <button
                      key={d.date}
                      ref={(el) => { cells.current[i] = el; }}
                      type="button"
                      tabIndex={i === selected ? 0 : -1}
                      aria-pressed={i === selected}
                      aria-label={`${label(i)}: ${heatText(d, metric)}`}
                      onClick={() => setSelected(i)}
                      onKeyDown={(e) => onKeyDown(e, i)}
                      data-testid="heat-cell"
                      data-date={d.date}
                      data-level={level}
                      className={`flex aspect-square w-full items-center justify-center rounded-[2px] lg:aspect-auto lg:h-6 ${level === 0 ? "" : "stitch"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text ${i === selected ? "ring-2 ring-text" : ""}`}
                      style={{ backgroundColor: heatFill(level) }}
                    >
                      {level === "over" && <span className="contents lg:flex lg:size-4 lg:items-center lg:justify-center"><OverDot /></span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted lg:pt-3 lg:pl-8" data-testid="heat-legend">
          <span className="flex items-center gap-1">
            {LEGEND[metric][0]}
            {LEVELS.map((l) => <span key={l} className="stitch size-3 rounded-[2px]" style={{ backgroundColor: heatFill(l) }} />)}
            {LEGEND[metric][1]}
          </span>
          {metric === "kcal" && (
            <span className="flex items-center gap-1"><span className="flex stitch size-3 items-center justify-center rounded-[2px]" style={{ backgroundColor: heatFill("over") }}><OverDot /></span>Over</span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 lg:col-start-2 lg:row-start-1 lg:flex-col lg:items-start lg:justify-start lg:pt-3">
          <div aria-live="polite" data-testid="heat-detail">
            <p className="font-serif text-lg lg:text-xl">{label(selected)}{selected === last ? " (today)" : ""}</p>
            <p className="text-sm tabular-nums text-muted">{heatText(day, metric)}</p>
          </div>
          <NavigationLink className="text-btn -mr-3 lg:-ml-3" href={`/?date=${day.date}`} prefetch={false}>
            Open day <Arrow />
          </NavigationLink>
        </div>
      </div>
    </section>
  );
}
