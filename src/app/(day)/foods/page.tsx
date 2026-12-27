import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DayScreen } from "@/app/day-nav";
import { DayHeader } from "@/app/day-header";
import { DayLog } from "@/app/today/day-log";
import { macroText, totals } from "@/lib/domain/entries";
import { loadDayRows } from "@/lib/history-data";
import { requiredMacros, targetFor, todayFor } from "@/lib/profile";
import { dayIn } from "@/lib/search-params";
import { requireUser } from "@/lib/session";
import { FoodsManager } from "@/app/foods/foods-manager";

/** Food: what you ate on the day, by meal, then your saved foods and meals. */
export default async function FoodsPage({ searchParams }: PageProps<"/foods">) {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const sp = await searchParams;
  const today = todayFor(profile);
  const date = dayIn(sp.date, today);
  const [rows, target] = await Promise.all([loadDayRows(supabase, date), targetFor(supabase, date)]);
  const t = totals(rows);
  const required = requiredMacros(profile);
  return (
    <DayScreen base="/foods" date={date} today={today}>
      <div className="flex flex-col items-stretch lg:w-[21.5rem]">
        <DayHeader />
        <p className="day-data text-center text-sm tabular-nums text-muted lg:text-left">
          <span data-testid="kcal-eaten">{t.kcal} eaten{target ? ` / ${target.kcal}` : ""}</span> · protein {macroText(t.protein, t.missingProtein, t.count)}
        </p>
      </div>
      <div className="columns">
        <div className="stack">
          <DayLog
            tab="foods"
            userId={profile.user_id}
            entries={rows}
            date={date}
            timezone={profile.timezone}
            dayEndHour={profile.day_end_hour}
            required={required}
          />
        </div>
        <div className="stack lg:-mt-2">
          <FoodsManager required={required} />
        </div>
      </div>
    </DayScreen>
  );
}
