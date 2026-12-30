import { Arrow } from "@/app/arrow";
import { DayScreen } from "@/app/day-nav";
import { DayHeader } from "@/app/day-header";
import { NavigationLink } from "@/app/navigation-link";
import { totals, type EntryRow } from "@/lib/domain/entries";
import { requiredMacros, type Profile, type Target } from "@/lib/profile";
import { DayLog } from "./day-log";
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
  latestKg: number | null;
  suggestion: { kcal: number; protein: number; fromKcal: number; fromProtein: number; burnSource: "formula" | "whoop" } | null;
  whoop: { connected: boolean; revoked: boolean; failed: boolean; day: DayRow | null };
  /** Month heat map and averages; streams in after the rest. */
  trend: Promise<Trend | null>;
};

export function TodayView({ profile, date, today, target, entries, workouts, latestKg, suggestion, whoop, trend }: Props) {
  const u = profile.weight_unit;
  const isToday = date === today;

  return (
    <DayScreen base="/" date={date} today={today}>
      <DayHeader />

      <DaySummary
        date={date}
        entries={entries}
        target={target}
        trend={trend}
        more={
          <div className="rows day-data fit-gap shrink-0">
            {suggestion && <SuggestionCard {...suggestion} />}
            <NavigationLink href="/weight" prefetch className="row" data-testid="weight-line">
              <span>Weight</span>
              <span className="flex items-center gap-2 text-sm tabular-nums">
                {latestKg === null ? "Log a weigh-in" : `${toDisplayWeight(latestKg, u).toFixed(1)} ${u}`}
                <Arrow />
              </span>
            </NavigationLink>
            {(whoop.connected || whoop.day) && <EnergyLine eaten={totals(entries).kcal} day={whoop.day} failed={whoop.failed} revoked={whoop.revoked && isToday} isToday={isToday} />}
          </div>
        }
      >
        <WorkoutsCard key={date} workouts={workouts} date={date} whoopBurn={whoop.day?.kcal ?? null} />
        {whoop.connected && isToday && <WhoopAutoSync />}
        <DayLog
          tab="today"
          userId={profile.user_id}
          entries={entries}
          date={date}
          timezone={profile.timezone}
          dayEndHour={profile.day_end_hour}
          required={requiredMacros(profile)}
        />
      </DaySummary>
    </DayScreen>
  );
}

/** WHOOP's burn for the day and eaten − burned. Context only: the calorie target never changes. */
function EnergyLine({ eaten, day, failed, revoked, isToday }: { eaten: number; day: DayRow | null; failed: boolean; revoked: boolean; isToday: boolean }) {
  if (revoked) {
    return (
      <NavigationLink href="/settings/whoop" className="row" data-testid="energy">
        <span>WHOOP</span>
        <span className="flex items-center gap-2 text-sm text-warn">Reconnect WHOOP <Arrow /></span>
      </NavigationLink>
    );
  }
  const burned = day?.kcal ?? null;
  const net = netKcal(eaten, burned);
  let text: string;
  if (failed) text = "Couldn't load WHOOP";
  else if (!day) text = isToday ? "Waiting on WHOOP…" : "No WHOOP data for this day";
  else if (burned === null) text = "Waiting on WHOOP to score this day";
  else text = `Burned ${burned.toLocaleString("en-US")} kcal${day.in_progress ? " so far" : ""}`;
  return (
    <section className="row" data-testid="energy" aria-label="WHOOP energy">
      <span>WHOOP</span>
      <span className="text-right text-sm tabular-nums">
        <span data-testid="whoop-burned">{text}</span>
        {net !== null && <> · net <span className={net > 0 ? "text-warn" : ""} aria-label={`${net}, eaten minus burned`} data-testid="net-kcal">{net > 0 ? `+${net}` : net}</span></>}
      </span>
    </section>
  );
}
