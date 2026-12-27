import { Arrow } from "@/app/arrow";
import { DayHeader } from "@/app/day-header";
import { NavigationLink } from "@/app/navigation-link";
import { totals } from "@/lib/domain/entries";
import type { Profile, Target } from "@/lib/profile";
import { DayLog, type EntryRow } from "./day-log";
import type { Picker } from "./add-sheet";
import type { Trend } from "@/lib/history-data";
import { DaySummary } from "./day-summary";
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
  latestKg: number | null;
  suggestion: { kcal: number; protein: number; fromKcal: number; fromProtein: number; burnSource: "formula" | "whoop" } | null;
  whoop: { connected: boolean; day: DayRow | null };
  /** Month heat map and averages; streams in after the rest. */
  trend: Promise<Trend | null>;
};

export function TodayView({ profile, date, today, target, entries, workouts, picker, latestKg, suggestion, whoop, trend }: Props) {
  const u = profile.weight_unit;
  const isToday = date === today;

  return (
    <main className="page">
      <DayHeader base="/" date={date} today={today} />

      <DaySummary
        date={date}
        today={today}
        totals={totals(entries)}
        target={target}
        trend={trend}
        more={
          <>
            <div className="rows">
              <NavigationLink href="/weight" className="row" data-testid="weight-line">
                <span>Weight</span>
                <span className="flex items-center gap-2 text-sm tabular-nums">
                  {latestKg === null ? "Log a weigh-in" : `${toDisplayWeight(latestKg, u).toFixed(1)} ${u}`}
                  <Arrow />
                </span>
              </NavigationLink>
              {(whoop.connected || whoop.day) && <EnergyLine eaten={totals(entries).kcal} day={whoop.day} isToday={isToday} />}
            </div>
            {whoop.connected && isToday && <WhoopAutoSync />}
            {suggestion && <SuggestionCard {...suggestion} />}
          </>
        }
      >
        <WorkoutsCard key={date} workouts={workouts} date={date} whoopBurn={whoop.day?.kcal ?? null} />
        <DayLog
          tab="today"
          userId={profile.user_id}
          entries={entries}
          date={date}
          isToday={isToday}
          timezone={profile.timezone}
          dayEndHour={profile.day_end_hour}
          required={{ protein: profile.require_protein, fat: profile.require_fat, carbs: profile.require_carbs }}
          picker={picker}
        />
      </DaySummary>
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
    <section className="row" data-testid="energy" aria-label="WHOOP energy">
      <span className="flex min-w-0 flex-col">
        <span className="text-sm text-muted">WHOOP</span>
        <span className="tabular-nums" data-testid="whoop-burned">{text}</span>
      </span>
      {net !== null && (
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-sm text-muted">Eaten − burned</span>
          <span className={`font-serif text-lg tabular-nums ${net > 0 ? "text-warn" : ""}`} data-testid="net-kcal">
            {net > 0 ? `+${net}` : net}
          </span>
        </span>
      )}
    </section>
  );
}
