"use client";

import { useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { attempt } from "@/app/attempt";
import { UndoToast, useUndo } from "@/app/undo";
import { toDisplayWeight, type WeightUnit } from "@/lib/domain/units";
import type { WeighIn } from "@/lib/domain/weight";
import { WeightChart, type WeightPoint } from "../history/charts";
import { deleteWeighIn, restoreWeighIn, saveWeighIn } from "./actions";

const fmtDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};

export function WeightView({ unit, today, points, recent }: { unit: WeightUnit; today: string; points: WeightPoint[]; recent: WeighIn[] }) {
  const show = (kg: number) => toDisplayWeight(kg, unit).toFixed(1);
  const [date, setDate] = useState(today);
  const [value, setValue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const { undo, offer } = useUndo<{ text: string; logDate: string; previousKg: number | null }>();
  const [pending, start] = useTransition();
  const id = useRef<string | null>(null);

  const latestAvg = [...points].reverse().find((p) => p.avgKg !== null)?.avgKg ?? null;
  const last = recent[0];

  function save(e: React.FormEvent) {
    e.preventDefault();
    id.current ??= crypto.randomUUID();
    const fd = new FormData();
    fd.set("id", id.current);
    fd.set("log_date", date);
    fd.set("weight", value);
    start(async () => {
      const r = await attempt(() => saveWeighIn(fd));
      id.current = null;
      if (!r.ok) { setErrors(r.errors ?? { weight: r.message ?? "Couldn't save." }); return; }
      setErrors({});
      setValue("");
      offer({ text: r.previousKg === null ? `Saved ${value} ${unit}` : `Replaced ${show(r.previousKg)} ${unit}`, logDate: r.logDate, previousKg: r.previousKg });
    });
  }

  function remove(logDate: string) {
    setProblem(null);
    start(async () => {
      const r = await attempt(() => deleteWeighIn(logDate));
      if (!r.ok) setProblem(r.message ?? "Couldn't delete. Try again.");
      else if (r.previousKg !== null) offer({ text: `Deleted ${show(r.previousKg)} ${unit}`, logDate, previousKg: r.previousKg });
    });
  }

  function takeBack() {
    if (!undo) return;
    setProblem(null);
    offer(null);
    start(async () => {
      const r = await attempt(() => restoreWeighIn(undo.logDate, undo.previousKg));
      if (r.ok) return;
      offer(undo);
      setProblem(r.message ?? "Couldn't undo. Try again.");
    });
  }

  return (
    <>
      <div className="columns">
        <div className="stack">
          <section className="grid grid-cols-2 gap-8">
            <div>
              <p className="text-sm text-muted">Latest</p>
              <p className="font-serif text-4xl tabular-nums" data-testid="latest-weight">{last ? `${show(last.weight_kg)}` : "—"}</p>
              <p className="text-xs text-muted">{last ? `${unit} · ${fmtDay(last.log_date)}` : unit}</p>
        </div>
        <div>
          <p className="text-sm text-muted">7-day average</p>
          <p className="font-serif text-4xl tabular-nums" data-testid="avg-weight">{latestAvg === null ? "—" : show(latestAvg)}</p>
          <p className="text-xs text-muted">{latestAvg === null ? "Need 3 weigh-ins this week" : unit}</p>
        </div>
      </section>

      <form className="flex flex-col gap-3" onSubmit={save}>
        <div className="grid grid-cols-2 gap-8">
          <label className="flex flex-col gap-1">
            <span className="text-sm text-muted">Weight ({unit})</span>
            <input className="input" inputMode="decimal" aria-label="Weight" value={value} onChange={(e) => setValue(e.target.value)} required />
            {errors.weight && <span className="text-sm text-warn">{errors.weight}</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-muted">Day</span>
            <input className="input" type="date" aria-label="Day" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
            {errors.log_date && <span className="text-sm text-warn">{errors.log_date}</span>}
          </label>
        </div>
        <button className="btn" type="submit" disabled={pending}>Save weigh-in <Arrow /></button>
      </form>

      <WeightChart days={points} toUnit={(kg) => toDisplayWeight(kg, unit)} unit={unit} testId="weight-chart" empty="Log a few weigh-ins to see your trend." />
        </div>

        <section className="flex flex-col gap-2 lg:-mt-1">
          <h2 className="text-xl">Recent</h2>
          {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
          {recent.length === 0 && <p className="text-sm text-muted">No weigh-ins yet.</p>}
          <ul className="rows" data-testid="weigh-ins">
            {recent.map((w) => (
              <li key={w.log_date} className="flex items-center justify-between">
                <button type="button" className="row-hover flex min-h-11 flex-1 items-center justify-between pr-2 text-left" onClick={() => { setDate(w.log_date); setValue(show(w.weight_kg)); }}>
                  <span>{fmtDay(w.log_date)}</span>
                  <span className="tabular-nums">{show(w.weight_kg)} {unit}</span>
                </button>
                <button
                  type="button"
                  className="text-btn -mr-3 text-sm text-danger"
                  aria-label={`Delete ${w.log_date}`}
                  onClick={() => remove(w.log_date)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {undo && <UndoToast onUndo={takeBack}>{undo.text}</UndoToast>}
    </>
  );
}
