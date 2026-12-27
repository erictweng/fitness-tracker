import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DayScreen } from "@/app/day-nav";
import { DayHeader } from "@/app/day-header";
import { DayLog } from "@/app/today/day-log";
import { isIsoDate } from "@/lib/domain/day";
import { loadDayRows } from "@/lib/history-data";
import { targetFor, todayFor } from "@/lib/profile";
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
  const raw = Array.isArray(sp.date) ? sp.date[0] : sp.date;
  const date = raw && isIsoDate(raw) && raw <= today ? raw : today;
  const [rows, target] = await Promise.all([loadDayRows(supabase, date), targetFor(supabase, date)]);
  const required = { protein: profile.require_protein, fat: profile.require_fat, carbs: profile.require_carbs };
  return (
    <DayScreen base="/foods" date={date} today={today}>
      <div className="flex flex-col items-stretch">
        <DayHeader />
        <FoodTotals entries={rows} date={date} targetKcal={target?.kcal ?? null} />
      </div>
      <DayLog
        tab="foods"
        userId={profile.user_id}
        entries={rows}
        date={date}
        timezone={profile.timezone}
        dayEndHour={profile.day_end_hour}
        required={required}
        openAdd={false}
      />
      <FoodsManager required={required} />
    </DayScreen>
  );
}
