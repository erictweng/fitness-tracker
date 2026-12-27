"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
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
  const [undo, setUndo] = useState<{ text: string; logDate: string; previousKg: number | null } | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useRef<string | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const latestAvg = [...points].reverse().find((p) => p.avgKg !== null)?.avgKg ?? null;
  const last = recent[0];

  function toast(text: string, logDate: string, previousKg: number | null) {
    setUndo({ text, logDate, previousKg });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 5000);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    id.current ??= crypto.randomUUID();
    const fd = new FormData();
    fd.set("id", id.current);
    fd.set("log_date", date);
    fd.set("weight", value);
    start(async () => {
      const r = await saveWeighIn(fd);
      id.current = null;
      if (!r.ok) { setErrors(r.errors ?? { weight: r.message ?? "Couldn't save." }); return; }
      setErrors({});
      setValue("");
      toast(r.previousKg === null ? `Saved ${value} ${unit}` : `Replaced ${show(r.previousKg)} ${unit}`, r.logDate, r.previousKg);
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
                  onClick={() => start(async () => {
                    const r = await deleteWeighIn(w.log_date);
                    if (r.ok && r.previousKg !== null) toast(`Deleted ${show(r.previousKg)} ${unit}`, w.log_date, r.previousKg);
                  })}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {undo && (
        <div role="status" className="toast" data-testid="undo-toast">
          <span className="truncate">{undo.text}</span>
          <button
            type="button"
            className="text-btn -mr-3 font-semibold text-accent"
            onClick={() => {
              const u = undo;
              setUndo(null);
              start(async () => { await restoreWeighIn(u.logDate, u.previousKg); });
            }}
          >
            Undo
          </button>
        </div>
      )}
    </>
  );
}
