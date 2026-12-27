import type { ReactNode } from "react";
import { niceTicks } from "@/lib/domain/ticks";
import type { HistoryDay } from "@/lib/domain/history";

const W = 340, H = 160, PL = 40, PR = 10, PT = 10, PB = 22;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A week reads as weekdays; longer ranges as dates, at most five, counted back from the last day. */
function dayLabels(dates: string[]): { i: number; text: string }[] {
  const n = dates.length;
  const every = n <= 7 ? 1 : Math.ceil(n / 5);
  return dates.flatMap((iso, i) => {
    if ((n - 1 - i) % every !== 0) return [];
    const [y, m, d] = iso.split("-").map(Number);
    return [{ i, text: n <= 7 ? WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] : `${MONTHS[m - 1]} ${d}` }];
  });
}

/** Axis text is HTML over the SVG, so it stays 11px when the chart shrinks to fit a phone. */
function Plot({ label, dates, x, y, ticks, children }: { label: string; dates: string[]; x: (i: number) => number; y: (v: number) => number; ticks: number[]; children: ReactNode }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={label}>
        {ticks.map((t) => <line key={t} x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} stroke="var(--border)" />)}
        {children}
      </svg>
      <div className="pointer-events-none absolute inset-0 text-[11px] leading-none tabular-nums text-muted" aria-hidden>
        {ticks.map((t) => (
          <span key={t} className="absolute left-0 -translate-y-1/2" style={{ top: `${(y(t) / H) * 100}%` }}>{t.toLocaleString("en-US")}</span>
        ))}
        {dayLabels(dates).map(({ i, text }) => (
          <span key={i} className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${(x(i) / W) * 100}%` }}>{text}</span>
        ))}
      </div>
    </div>
  );
}

const Swatch = ({ fill }: { fill: string }) => <span className="mr-1 inline-block size-2.5 rounded-[2px]" style={{ background: fill }} />;
const MET = "var(--accent)";
const BELOW = "color-mix(in srgb, var(--accent) 45%, var(--surface))";

/**
 * Bars per day with the target as a step line. Missing days are gaps, never zero bars.
 * `limit` (calories): above it is orange. `goal` (protein): reaching it is full green.
 */
export function BarChart({
  days,
  value,
  target,
  kind,
  unit,
  label,
  testId,
}: {
  days: HistoryDay[];
  value: (d: HistoryDay) => number | null;
  target: (d: HistoryDay) => number | null;
  kind: "limit" | "goal";
  unit: string;
  label: string;
  testId: string;
}) {
  const vals = days.flatMap((d) => [value(d), target(d)]).filter((v): v is number => v !== null);
  const ticks = niceTicks(0, Math.max(1, ...vals));
  const max = ticks[ticks.length - 1];
  const slot = (W - PL - PR) / days.length;
  const x = (i: number) => PL + i * slot;
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max);
  const step = days
    .map((d, i) => {
      const t = target(d);
      return t === null ? null : `M ${x(i)} ${y(t)} H ${x(i + 1)}`;
    })
    .filter(Boolean)
    .join(" ");
  const state = (v: number, t: number | null) => (kind === "limit" ? (t !== null && v > t ? "over" : "ok") : t !== null && v < t ? "below" : "met");
  const fill = { over: "var(--warn)", ok: MET, met: MET, below: BELOW };
  return (
    <figure className="card flex flex-col gap-2" data-testid={testId}>
      <figcaption className="text-sm font-semibold">{label}</figcaption>
      <Plot label={`${label}, daily ${unit} with target line`} dates={days.map((d) => d.date)} x={(i) => x(i) + slot / 2} y={y} ticks={ticks}>
        {days.map((d, i) => {
          const v = value(d);
          if (v === null) return null;
          const t = target(d);
          const s = state(v, t);
          return (
            <rect
              key={d.date}
              x={x(i) + slot * 0.15}
              y={y(v)}
              width={slot * 0.7}
              height={Math.max(0, H - PB - y(v))}
              rx={Math.min(3, slot * 0.2)}
              fill={fill[s]}
              data-state={s}
              data-testid={`${testId}-bar`}
            >
              <title>{`${d.date}: ${v} ${unit}${t !== null ? ` (target ${t})` : ""}`}</title>
            </rect>
          );
        })}
        {step && <path d={step} stroke="var(--text)" strokeWidth={1.5} strokeDasharray="4 3" fill="none" opacity={0.8} />}
      </Plot>
      <span className="flex flex-wrap gap-x-4 text-xs text-muted">
        {kind === "limit" ? (
          <><span><Swatch fill={MET} />at or under target</span><span><Swatch fill="var(--warn)" />over</span></>
        ) : (
          <><span><Swatch fill={MET} />target hit</span><span><Swatch fill={BELOW} />below</span></>
        )}
        <span>- - target</span>
      </span>
    </figure>
  );
}

export type WeightPoint = { date: string; weightKg: number | null; avgKg: number | null };

export function WeightChart({ days, toUnit, unit, testId, empty }: { days: WeightPoint[]; toUnit: (kg: number) => number; unit: string; testId: string; empty: string }) {
  const vals = days.flatMap((d) => [d.weightKg, d.avgKg]).filter((v): v is number => v !== null).map(toUnit);
  if (vals.length < 2) return <p className="card text-sm text-muted" data-testid={`${testId}-empty`}>{empty}</p>;
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
  const min = ticks[0], max = ticks[ticks.length - 1];
  const x = (i: number) => PL + 6 + (i * (W - PL - PR - 12)) / Math.max(1, days.length - 1);
  const y = (v: number) => PT + (H - PT - PB) * (1 - (v - min) / (max - min));
  const avg = days
    .map((d, i) => (d.avgKg === null ? null : `${x(i)},${y(toUnit(d.avgKg))}`))
    .filter(Boolean)
    .join(" L ");
  return (
    <figure className="card flex flex-col gap-2" data-testid={testId}>
      <figcaption className="text-sm font-semibold">Weight ({unit})</figcaption>
      <Plot label={`Weight in ${unit}, daily points and 7-day average`} dates={days.map((d) => d.date)} x={x} y={y} ticks={ticks}>
        {avg && <path d={`M ${avg}`} fill="none" stroke="var(--accent)" strokeWidth={2.5} />}
        {days.map((d, i) => (d.weightKg === null ? null : (
          <circle key={d.date} cx={x(i)} cy={y(toUnit(d.weightKg))} r={3} fill="var(--text)" opacity={0.7} />
        )))}
      </Plot>
      <span className="flex gap-4 text-xs text-muted"><span>● daily</span><span className="text-accent">— 7-day average</span></span>
    </figure>
  );
}
