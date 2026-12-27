"use client";

import { Fragment, Suspense, use, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Choices } from "@/app/choices";
import { EASE_OUT, reduced, rollDigits } from "@/app/motion";
import { useEntries } from "@/app/saves";
import { Slide } from "@/app/slide";
import type { MacroAverage } from "@/lib/domain/averages";
import { kcalText, macroText, totals, type EntryRow, type Totals } from "@/lib/domain/entries";
import type { Trend } from "@/lib/history-data";
import { lastTrend, MonthGrid, MonthGridLoading, weeksOf } from "./month-grid";
import { setMode, useMode, type Mode } from "./number-mode";

type Target = { kcal: number; protein_g: number } | null;
type Props = { date: string; entries: EntryRow[]; target: Target; trend: Promise<Trend | null>; more: ReactNode; children: ReactNode };

const MODES: { id: Mode; label: string }[] = [{ id: "day", label: "Day" }, { id: 7, label: "7-day avg" }, { id: 30, label: "30-day avg" }];

/**
 * The month at a glance, then four numbers: for the open day, or averaged over the days before it.
 * On a phone these are the lines of one screen. On a desktop the month stands on the left with `children`
 * under it, and the numbers and `more` on the right (globals.css, .day-columns).
 */
export function DaySummary({ date, entries, target, trend, more, children }: Props) {
  const mode = useMode();
  const t = totals(useEntries(entries, date));
  return (
    <div className="day-columns">
      <section className="month fit-gap" style={{ "--weeks": weeksOf(date) } as CSSProperties} aria-label="Month">
        <Suspense fallback={<MonthGridLoading date={date} />}>
          <MonthGrid date={date} trend={trend} />
        </Suspense>
      </section>
      <div className="day-side">
        <Choices className="flex h-11 shrink-0 items-center justify-center text-sm lg:-mx-2.5 lg:-mt-3 lg:-mb-4 lg:justify-start" role="group" aria-label="Numbers show">
          {MODES.map((m, i) => (
            <Fragment key={m.id}>
              {i > 0 && <span className="text-muted" aria-hidden>·</span>}
              <button type="button" className="choice justify-center px-2.5" aria-pressed={m.id === mode} onClick={() => setMode(m.id)}>{m.label}</button>
            </Fragment>
          ))}
        </Choices>
        {/* Both views are the same height and the same four numbers, so switching rolls the digits and moves nothing below. */}
        <Slide k={date} outer="fit-gap shrink-0" className="pb-6">
          <Suspense fallback={<Numbers k={date} mode={mode} stats={averages(lastTrend(date), mode)} />}>
            <LoadedNumbers date={date} mode={mode} t={t} target={target} trend={trend} />
          </Suspense>
        </Slide>
        {more}
      </div>
      <div className="day-rest">{children}</div>
    </div>
  );
}

const NUMBERS = "day-data grid grid-cols-2 gap-x-8 gap-y-[clamp(0.5rem,calc((100dvh-37rem)*0.13),2rem)]";

type StatView = { id: string; label: string; big: string; small: string; share?: number | null; tone?: "warn" | "good"; eaten?: number };
type Stats = { list: StatView[]; note?: string };

function LoadedNumbers({ date, mode, t, target, trend }: { date: string; mode: Mode; t: Totals; target: Target; trend: Promise<Trend | null> }) {
  if (mode === "day") return <Numbers k={date} mode={mode} stats={dayStats(t, target)} />;
  const loaded = use(trend);
  if (!loaded) return <p className="text-sm text-warn" role="alert">Couldn&apos;t load averages. Try again when you have signal.</p>;
  return <Numbers k={date} mode={mode} stats={averages(loaded, mode)} />;
}

function dayStats(t: Totals, target: Target): Stats {
  // No target to count down from, so "0g" on a day with nothing logged would be a made-up number.
  const eaten = (known: number, missing: number) => (t.count === 0 ? "N/A" : macroText(Math.round(known), missing, t.count));
  const kcal = target ? target.kcal - t.kcal : null;
  const protein = target ? Math.round((target.protein_g - t.protein) * 10) / 10 : null;
  const overKcal = kcal !== null && kcal < 0, overProtein = protein !== null && protein < 0;
  return {
    list: [
      { id: "kcal", label: overKcal ? "Calories over" : "Calories left", big: kcal === null ? "—" : kcalText(Math.abs(kcal)), small: `${kcalText(t.kcal)} eaten${target ? ` / ${kcalText(target.kcal)}` : ""}`, share: target ? t.kcal / target.kcal : null, tone: overKcal ? "warn" : undefined, eaten: t.kcal },
      { id: "protein", label: overProtein ? "Protein over" : "Protein left", big: protein === null ? "—" : `${Math.abs(protein)}g`, small: `${macroText(t.protein, t.missingProtein, t.count)} eaten${target ? ` / ${target.protein_g}g` : ""}`, share: target && target.protein_g > 0 ? t.protein / target.protein_g : null, tone: overProtein ? "good" : undefined },
      { id: "fat", label: "Fat", big: eaten(t.fat, t.missingFat), small: "eaten" },
      { id: "carbs", label: "Carbs", big: eaten(t.carbs, t.missingCarbs), small: "eaten" },
    ],
  };
}

/** Without a trend yet: same shape, blank numbers. */
function averages(trend: Trend | null, mode: Mode): Stats {
  const a = mode === "day" ? undefined : trend?.averages[mode];
  const vs = a?.kcalVsTarget ?? null;
  const macro = (m: MacroAverage | undefined) => (!a ? "\u00a0" : m ? `${m.atLeast ? "≥" : ""}${m.value}g` : "N/A");
  return {
    list: [
      { id: "avg-kcal", label: "Avg calories", big: !a ? "\u00a0" : a.kcal === null ? "N/A" : kcalText(a.kcal), small: vs === null ? "a day" : vs === 0 ? "on target" : `${kcalText(Math.abs(vs))} ${vs > 0 ? "over" : "under"} target`, tone: vs !== null && vs > 0 ? "warn" : undefined },
      { id: "avg-protein", label: "Avg protein", big: macro(a?.protein), small: "a day" },
      { id: "avg-fat", label: "Avg fat", big: macro(a?.fat), small: "a day" },
      { id: "avg-carbs", label: "Avg carbs", big: macro(a?.carbs), small: "a day" },
    ],
    note: a && `${a.logged} of ${mode} days logged`,
  };
}

function Numbers({ k, mode, stats }: { k: string; mode: Mode; stats: Stats }) {
  const avg = mode !== "day";
  return (
    <section aria-label={avg ? `${mode}-day averages` : "Totals"} data-testid={avg ? "averages" : "totals"}>
      <div className={NUMBERS}>
        {stats.list.map((s, i) => <Stat key={i} k={k} mode={mode} bar={i < 2} {...s} />)}
      </div>
      {stats.note && <p className="absolute inset-x-0 bottom-1 text-center text-xs text-muted" data-testid="days-logged">{stats.note}</p>}
    </section>
  );
}

const TONE = { warn: "text-warn", good: "text-accent" };

/** `bar` keeps the bar's space when there is no share to draw, so rows line up in both views. */
function Stat({ id, k, mode, label, big, small, share = null, bar, tone, eaten }: StatView & { k: string; mode: Mode; bar: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const was = useRef({ k, mode, big, eaten });
  // A new day slides in whole (Slide). On the same day, only the digits that changed roll.
  useLayoutEffect(() => {
    const p = was.current;
    was.current = { k, mode, big, eaten };
    if (p.k !== k || p.big === big || !big.trim() || !p.big.trim() || !host.current || reduced()) return;
    const wait = document.querySelector("dialog[open]") ? 160 : 0; // let a closing sheet get out of the way
    rollDigits(host.current, p.big, big, p.mode !== mode, wait);
    if (p.mode === mode && eaten !== undefined && eaten > (p.eaten ?? eaten)) {
      host.current.animate([{ transform: "scale(1)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], { duration: 320, delay: wait + 220, easing: EASE_OUT });
    }
  }, [k, mode, big, eaten]);
  return (
    <div className="flex min-w-0 flex-col" data-testid={`stat-${id}`}>
      <span className="text-sm leading-[1.15rem] text-muted" data-testid={`${id}-label`}>{label}</span>
      <span ref={host} className={`relative w-fit origin-left font-serif text-[clamp(2rem,min(11.5vw,6.2dvh),3rem)] leading-[1.1] font-medium tracking-tight whitespace-nowrap tabular-nums ${tone ? TONE[tone] : ""}`}>
        <span className="block pb-0.5" data-testid={`${id}-left`}>
          {big.startsWith("≥") ? <><span className="mr-[0.06em] font-extrabold">≥</span>{big.slice(1)}</> : big}
        </span>
      </span>
      <span className="text-sm leading-[1.15rem] text-muted tabular-nums" data-testid={`${id}-eaten`}>{small}</span>
      {bar && (
        <span className={`mt-1.5 block h-[3px] overflow-hidden rounded-full ${share === null ? "" : "bg-border"}`} aria-hidden>
          {/* Keyed by day: it grows when you add food, and just arrives with a new day. */}
          <span key={k} className="stat-bar" style={{ transform: `scaleX(${Math.min(1, Math.max(0, share ?? 0))})`, background: tone === "warn" ? "var(--warn)" : "var(--accent)" }} data-testid={`${id}-bar`} />
        </span>
      )}
    </div>
  );
}
