import { Arrow } from "./arrow";
import { DayPicker } from "./day-picker";
import { NavigationLink } from "./navigation-link";
import { addDays } from "@/lib/domain/day";

function dayName(iso: string, today: string) {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

/** ← December 26th, 2026 →, centered. Calendar and Food share it; `base` is the screen it moves within. */
export function DayHeader({ base, date, today }: { base: "/" | "/foods"; date: string; today: string }) {
  return (
    <header className="flex flex-col">
      <p className="sr-only" data-testid="day-title">{dayName(date, today)}</p>
      <nav className="-mx-3 flex items-center justify-between lg:w-[23rem]" aria-label="Day">
        <NavigationLink className="icon-btn" href={`${base}?date=${addDays(date, -1)}`} aria-label="Previous day"><Arrow back /></NavigationLink>
        <h1 className="text-[clamp(1.15rem,5.8vw,1.45rem)] whitespace-nowrap lg:text-[1.75rem]"><DayPicker base={base} date={date} today={today} /></h1>
        {date === today ? (
          <span className="w-11" aria-hidden />
        ) : (
          <NavigationLink className="icon-btn" href={`${base}?date=${addDays(date, 1)}`} aria-label="Next day"><Arrow /></NavigationLink>
        )}
      </nav>
    </header>
  );
}
