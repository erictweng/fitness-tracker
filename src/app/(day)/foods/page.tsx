import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DayScreen } from "@/app/day-nav";
import { DayHeader } from "@/app/day-header";
import { DayLog } from "@/app/today/day-log";
import { loadDayRows } from "@/lib/history-data";
import { requiredMacros, targetFor, todayFor } from "@/lib/profile";
import { dayIn } from "@/lib/search-params";
import { requireUser } from "@/lib/session";
import { FoodTotals } from "@/app/foods/food-totals";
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
  const required = requiredMacros(profile);
  return (
    <DayScreen base="/foods" date={date} today={today}>
      <div className="flex flex-col items-stretch lg:w-[21.5rem]">
        <DayHeader />
        <FoodTotals entries={rows} date={date} targetKcal={target?.kcal ?? null} />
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
