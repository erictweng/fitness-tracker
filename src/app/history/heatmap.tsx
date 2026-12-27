"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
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
  const [selected, setSelected] = useState(last);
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
    <section className="card flex flex-col gap-3" aria-labelledby="heatmap-title" data-testid="heatmap">
      <h2 id="heatmap-title" className="text-sm font-semibold">Last {weeks.length} weeks</h2>
      <div className="grid grid-cols-3 gap-1 rounded-[var(--radius)] bg-bg p-1" role="group" aria-label="Heat map shows">
        {METRICS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={m.id === metric}
            onClick={() => setMetric(m.id)}
            className={`min-h-11 rounded-[10px] text-sm font-semibold ${m.id === metric ? "bg-border text-text" : "text-muted"}`}
          >
            {m.label}
          </button>
        ))}
      </div>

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
                    className={`flex aspect-square w-full items-center justify-center rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text ${i === selected ? "ring-2 ring-text" : ""}`}
                    style={{ background: heatFill(level) }}
                  >
                    {level === "over" && <OverDot />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" data-testid="heat-legend">
        <span className="flex items-center gap-1">
          {LEGEND[metric][0]}
          {LEVELS.map((l) => <span key={l} className="size-3 rounded-[3px]" style={{ background: heatFill(l) }} />)}
          {LEGEND[metric][1]}
        </span>
        {metric === "kcal" && (
          <span className="flex items-center gap-1"><span className="flex size-3 items-center justify-center rounded-[3px]" style={{ background: heatFill("over") }}><OverDot /></span>Over</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        <div aria-live="polite" data-testid="heat-detail">
          <p className="text-sm font-semibold">{label(selected)}{selected === last ? " (today)" : ""}</p>
          <p className="text-sm tabular-nums text-muted">{heatText(day, metric)}</p>
        </div>
        <NavigationLink className="flex min-h-11 shrink-0 items-center text-sm underline" href={`/?date=${day.date}`} prefetch={false}>
          Open day
        </NavigationLink>
      </div>
    </section>
  );
}
