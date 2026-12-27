import type { ReactNode } from "react";
import { NavigationLink } from "@/app/navigation-link";
import { addDays } from "@/lib/domain/day";
import { macroText, totals } from "@/lib/domain/entries";
import type { Profile, Target } from "@/lib/profile";
import { DayLog, type EntryRow } from "./day-log";
import type { Picker } from "./add-sheet";
import { DayPicker } from "./day-picker";
import { SuggestionCard } from "./suggestion-card";
import { toDisplayWeight } from "@/lib/domain/units";
import { WorkoutsCard, type WorkoutRow } from "./workouts-card";
import { WhoopAutoSync } from "./whoop-auto-sync";
import { netKcal, type DayRow } from "@/lib/domain/whoop";

type Props = {
  profile: Profile;
  date: string;
  today: string;
  target: Target | null;
  entries: EntryRow[];
  workouts: WorkoutRow[];
  picker: Picker;
  weight: { latestKg: number | null; avgKg: number | null };
  suggestion: { kcal: number; protein: number; fromKcal: number; fromProtein: number; burnSource: "formula" | "whoop" } | null;
  whoop: { connected: boolean; day: DayRow | null };
  openAdd: boolean;
  /** Mini heat map, streamed in after the rest. */
  heat: ReactNode;
};

function fmtDate(iso: string, today: string) {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function TodayView({ profile, date, today, target, entries, workouts, picker, weight, suggestion, whoop, openAdd, heat }: Props) {
  const u = profile.weight_unit;
  const t = totals(entries);
  const kcalLeft = target ? target.kcal - t.kcal : null;
  const proteinLeft = target ? Math.round((target.protein_g - t.protein) * 10) / 10 : null;
  const isToday = date === today;

  return (
    <main className="page">
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold" data-testid="day-title">{fmtDate(date, today)}</h1>
        <nav className="flex items-center gap-2" aria-label="Day">
          <NavigationLink className="btn btn-ghost w-12! px-0!" href={`/?date=${addDays(date, -1)}`} aria-label="Previous day">‹</NavigationLink>
          <DayPicker date={date} today={today} />
          {!isToday && <NavigationLink className="btn btn-ghost w-12! px-0!" href={`/?date=${addDays(date, 1)}`} aria-label="Next day">›</NavigationLink>}
        </nav>
      </header>

      {heat}

      <section className="grid grid-cols-2 gap-3" aria-label="Totals">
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
          small={`${macroText(t.protein, t.missingProtein, t.count)}${t.missingProtein > 0 && t.missingProtein === t.count ? "" : " eaten"}${target ? ` / ${target.protein_g}g` : ""}`}
          share={target && target.protein_g > 0 ? t.protein / target.protein_g : null}
          over={false}
          testId="protein"
        />
      </section>
      <p className="text-sm text-muted" data-testid="fat-carbs">
        Fat {macroText(t.fat, t.missingFat, t.count)} · Carbs {macroText(t.carbs, t.missingCarbs, t.count)}
      </p>
      <NavigationLink href="/weight" className="card flex items-center justify-between py-3" data-testid="weight-line">
        <span className="text-sm text-muted">Weight</span>
        <span className="tabular-nums">
          {weight.latestKg === null ? "Log a weigh-in" : `${toDisplayWeight(weight.latestKg, u).toFixed(1)} ${u}`}
          {weight.avgKg !== null && <span className="text-muted"> · 7-day avg {toDisplayWeight(weight.avgKg, u).toFixed(1)}</span>}
          <span className="text-muted"> ›</span>
        </span>
      </NavigationLink>
      {(whoop.connected || whoop.day) && <EnergyLine eaten={t.kcal} day={whoop.day} isToday={isToday} />}
      {whoop.connected && isToday && <WhoopAutoSync />}
      {suggestion && <SuggestionCard {...suggestion} />}

      <DayLog
        userId={profile.user_id}
        entries={entries}
        date={date}
        isToday={isToday}
        timezone={profile.timezone}
        dayEndHour={profile.day_end_hour}
        required={{ protein: profile.require_protein, fat: profile.require_fat, carbs: profile.require_carbs }}
        picker={picker}
        openAdd={openAdd}
      />
      <WorkoutsCard key={date} workouts={workouts} date={date} whoopBurn={whoop.day?.kcal ?? null} />
    </main>
  );
}

/** WHOOP's burn for the day and eaten − burned. Context only: the calorie target never changes. */
function EnergyLine({ eaten, day, isToday }: { eaten: number; day: DayRow | null; isToday: boolean }) {
  const burned = day?.kcal ?? null;
  const net = netKcal(eaten, burned);
  let text: string;
  if (!day) text = isToday ? "Waiting on WHOOP…" : "No WHOOP data for this day";
  else if (burned === null) text = "Waiting on WHOOP to score this day";
  else text = `Burned ${burned.toLocaleString("en-US")} kcal${day.in_progress ? " so far" : ""}`;
  return (
    <section className="card flex items-center justify-between gap-2 py-3" data-testid="energy" aria-label="WHOOP energy">
      <span className="flex min-w-0 flex-col">
        <span className="text-sm text-muted">WHOOP</span>
        <span className="tabular-nums" data-testid="whoop-burned">{text}</span>
      </span>
      {net !== null && (
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-sm text-muted">Eaten − burned</span>
          <span className={`text-lg font-semibold tabular-nums ${net > 0 ? "text-warn" : ""}`} data-testid="net-kcal">
            {net > 0 ? `+${net}` : net}
          </span>
        </span>
      )}
    </section>
  );
}

function Stat({ label, big, small, share, over, testId }: { label: string; big: string; small: string; share: number | null; over: boolean; testId: string }) {
  return (
    <div className="card flex flex-col gap-1" data-testid={`stat-${testId}`}>
      <span className="text-sm text-muted">{label}</span>
      <span className={`text-4xl font-bold tabular-nums ${over ? "text-warn" : ""}`} data-testid={`${testId}-left`}>{big}</span>
      <span className="text-sm text-muted tabular-nums" data-testid={`${testId}-eaten`}>{small}</span>
      {share !== null && (
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, share * 100))}%`, background: over ? "var(--warn)" : "var(--accent)" }} data-testid={`${testId}-bar`} />
        </span>
      )}
    </div>
  );
}
