import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DayHeader } from "@/app/day-header";
import { DayLog } from "@/app/today/day-log";
import { isIsoDate } from "@/lib/domain/day";
import { macroText, totals } from "@/lib/domain/entries";
import { loadAllFoods, loadPicker } from "@/lib/foods-data";
import { loadDayRows } from "@/lib/history-data";
import { targetFor, todayFor } from "@/lib/profile";
import { requireUser } from "@/lib/session";
import { FoodsManager } from "./foods-manager";

/** Food: what you ate on the day, by meal, then your saved foods and meals. */
export default async function FoodsPage({ searchParams }: PageProps<"/foods">) {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const sp = await searchParams;
  const today = todayFor(profile);
  const raw = Array.isArray(sp.date) ? sp.date[0] : sp.date;
  const date = raw && isIsoDate(raw) && raw <= today ? raw : today;
  const [all, picker, rows, target] = await Promise.all([
    loadAllFoods(supabase), loadPicker(supabase), loadDayRows(supabase, date), targetFor(supabase, date),
  ]);
  const t = totals(rows);
  const required = { protein: profile.require_protein, fat: profile.require_fat, carbs: profile.require_carbs };
  return (
    <main className="page">
      <div className="flex flex-col items-stretch lg:w-[21.5rem]">
        <DayHeader base="/foods" date={date} today={today} />
        <p className="text-center text-sm tabular-nums text-muted lg:text-left">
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
            isToday={date === today}
            timezone={profile.timezone}
            dayEndHour={profile.day_end_hour}
            required={required}
            picker={picker}
          />
        </div>
        <div className="stack lg:-mt-2">
          <FoodsManager foods={all} meals={picker.meals} required={required} />
        </div>
      </div>
    </main>
  );
}
