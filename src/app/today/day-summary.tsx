"use client";

import { Fragment, Suspense, use, useState, type ReactNode } from "react";
import type { MacroAverage } from "@/lib/domain/averages";
import { macroText, type Totals } from "@/lib/domain/entries";
import type { Trend } from "@/lib/history-data";
import { MonthGrid, MonthGridLoading } from "./month-grid";

type Mode = "day" | 7 | 30;
type Target = { kcal: number; protein_g: number } | null;
type Props = { date: string; totals: Totals; target: Target; trend: Promise<Trend | null>; more: ReactNode; children: ReactNode };

const MODES: { id: Mode; label: string }[] = [{ id: "day", label: "Day" }, { id: 7, label: "7-day avg" }, { id: 30, label: "30-day avg" }];

/**
 * The month at a glance, then four numbers: for the open day, or averaged over the days before it.
 * On a desktop the month stands on the left; the numbers and `more` on the right, `children` under the month.
 */
export function DaySummary({ date, totals, target, trend, more, children }: Props) {
  const [mode, setMode] = useState<Mode>("day");
  const [reading, setReading] = useState<string | null>(null);
  return (
    <div className="columns columns-day">
      <section className="relative" aria-label="Month">
        <Suspense fallback={<MonthGridLoading date={date} />}>
          <MonthGrid date={date} trend={trend} onRead={setReading} onOpen={() => setMode("day")} />
        </Suspense>
        {/* Under the month. On a phone it stands in for the choices below while a finger is down. */}
        {reading && (
          <p className="absolute inset-x-0 top-full flex h-11 items-center justify-center text-sm tabular-nums text-muted lg:h-8 lg:justify-start" data-testid="month-reading">
            <span className="truncate">{reading}</span>
          </p>
        )}
      </section>
      <div className="stack">
        <div className={`-mt-8 flex h-11 items-center justify-center text-sm lg:-mx-2.5 lg:-mt-3 lg:-mb-4 lg:justify-start ${reading ? "max-lg:invisible" : ""}`} role="group" aria-label="Numbers show">
          {MODES.map((m, i) => (
            <Fragment key={m.id}>
              {i > 0 && <span className="text-muted" aria-hidden>·</span>}
              <button type="button" className="choice justify-center px-2.5" aria-pressed={m.id === mode} onClick={() => setMode(m.id)}>{m.label}</button>
            </Fragment>
          ))}
        </div>
        {mode === "day" ? (
          <DayNumbers t={totals} target={target} />
        ) : (
          <Suspense fallback={<div className="min-h-[232px]" aria-hidden />}>
            <AverageNumbers trend={trend} span={mode} />
          </Suspense>
        )}
        {more}
      </div>
      {children}
    </div>
  );
}

const NUMBERS = "day-data grid grid-cols-2 gap-x-8 gap-y-6";

function DayNumbers({ t, target }: { t: Totals; target: Target }) {
  // No target to count down from, so "0g" on a day with nothing logged would be a made-up number.
  const eaten = (known: number, missing: number) => (t.count === 0 ? "N/A" : macroText(Math.round(known), missing, t.count));
  const kcalLeft = target ? target.kcal - t.kcal : null;
  const proteinLeft = target ? Math.round((target.protein_g - t.protein) * 10) / 10 : null;
  return (
    <section className={NUMBERS} aria-label="Totals">
      <Stat
        label="Calories left"
        big={kcalLeft === null ? "—" : String(kcalLeft)}
        small={`${t.kcal} eaten${target ? ` / ${target.kcal}` : ""}`}
        share={target ? t.kcal / target.kcal : null}
        over={kcalLeft !== null && kcalLeft < 0}
        testId="kcal"
      />
      <Stat
        label="Protein left"
        big={proteinLeft === null ? "—" : `${proteinLeft}g`}
        small={`${macroText(t.protein, t.missingProtein, t.count)} eaten${target ? ` / ${target.protein_g}g` : ""}`}
        share={target && target.protein_g > 0 ? t.protein / target.protein_g : null}
        testId="protein"
      />
      <Stat label="Fat" big={eaten(t.fat, t.missingFat)} small="eaten" testId="fat" />
      <Stat label="Carbs" big={eaten(t.carbs, t.missingCarbs)} small="eaten" testId="carbs" />
    </section>
  );
}

const grams = (a: MacroAverage) => (a ? `${a.atLeast ? "≥" : ""}${a.value}g` : "N/A");

function AverageNumbers({ trend, span }: { trend: Promise<Trend | null>; span: 7 | 30 }) {
  const a = use(trend)?.averages[span];
  if (!a) return <p className="text-sm text-warn" role="alert">Couldn&apos;t load averages. Try again when you have signal.</p>;
  const vs = a.kcalVsTarget;
  return (
    <section className="flex flex-col gap-2" aria-label={`${span}-day averages`} data-testid="averages">
      <div className={NUMBERS}>
        <Stat label="Avg calories" big={a.kcal === null ? "N/A" : String(a.kcal)} small={vs === null ? "a day" : vs === 0 ? "on target" : `${Math.abs(vs)} ${vs > 0 ? "over" : "under"} target`} over={vs !== null && vs > 0} testId="avg-kcal" />
        <Stat label="Avg protein" big={grams(a.protein)} small="a day" testId="avg-protein" />
        <Stat label="Avg fat" big={grams(a.fat)} small="a day" testId="avg-fat" />
        <Stat label="Avg carbs" big={grams(a.carbs)} small="a day" testId="avg-carbs" />
      </div>
      <p className="text-sm text-muted" data-testid="days-logged">{a.logged} of {span} days logged</p>
    </section>
  );
}

function Stat({ label, big, small, share = null, over = false, testId }: { label: string; big: string; small: string; share?: number | null; over?: boolean; testId: string }) {
  return (
    <div className="flex min-w-0 flex-col" data-testid={`stat-${testId}`}>
      <span className="text-sm text-muted">{label}</span>
      <span className={`pb-1.5 font-serif text-[clamp(2.1rem,11.5vw,3rem)] leading-[1.15] font-medium tracking-tight whitespace-nowrap tabular-nums ${over ? "text-warn" : ""}`} data-testid={`${testId}-left`}>
        {big.startsWith("≥") ? <><span className="mr-[0.06em] font-extrabold">≥</span>{big.slice(1)}</> : big}
      </span>
      <span className="text-sm text-muted tabular-nums" data-testid={`${testId}-eaten`}>{small}</span>
      {share !== null && (
        <span className="mt-2 block h-[3px] overflow-hidden rounded-full bg-border" aria-hidden>
          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, share * 100))}%`, background: over ? "var(--warn)" : "var(--accent)" }} data-testid={`${testId}-bar`} />
        </span>
      )}
    </div>
  );
}
