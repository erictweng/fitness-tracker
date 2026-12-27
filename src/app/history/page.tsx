import { NavigationLink } from "@/app/navigation-link";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { must } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { todayFor } from "@/lib/profile";
import { addDays } from "@/lib/domain/day";
import { historyDays } from "@/lib/domain/history";
import { heatmapDays, heatmapStart } from "@/lib/domain/heatmap";
import { loadDayEntries, loadWorkoutMinutes } from "@/lib/history-data";
import { toDisplayWeight } from "@/lib/domain/units";
import { loadWeighIns } from "@/lib/suggest";
import { BarChart, WeightChart } from "./charts";
import { Heatmap } from "./heatmap";

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const sp = await searchParams;
  const range = (Array.isArray(sp.range) ? sp.range[0] : sp.range) === "30" ? 30 : 7;
  const today = todayFor(profile);
  const from = addDays(today, -(range - 1));

  const heatFrom = heatmapStart(today); // always further back than the 30-day range

  const [entries, workouts, targetRows, weighIns] = await Promise.all([
    loadDayEntries(supabase, heatFrom, today),
    loadWorkoutMinutes(supabase, heatFrom, today),
    supabase.from("targets").select("effective_from, kcal, protein_g").lte("effective_from", today).order("effective_from").order("created_at"),
    loadWeighIns(supabase, addDays(from, -6), today),
  ]);
  const targets = must(targetRows, "targets");
  const days = historyDays({ from, to: today, entries, targets: targets ?? [], weighIns });
  const heat = heatmapDays({ from: heatFrom, to: today, entries, targets: targets ?? [], workouts });
  const u = profile.weight_unit;

  return (
    <main className="page">
      <PageHeader title="History" />
      <Heatmap days={heat} />
      <nav className="-mb-4 flex gap-5 lg:-mt-2" aria-label="Range">
        {[7, 30].map((r) => (
          <NavigationLink
            key={r}
            href={`/history?range=${r}`}
            scroll={false}
            prefetch={r !== range}
            className="choice"
            aria-current={r === range ? "page" : undefined}
          >
            {r} days
          </NavigationLink>
        ))}
      </nav>

      <div className="columns lg:grid-cols-3! lg:gap-x-12!">
      <BarChart days={days} value={(d) => d.kcal} target={(d) => d.targetKcal} kind="limit" unit="kcal" label="Calories vs target" testId="history-kcal" />
      <BarChart days={days} value={(d) => d.protein} target={(d) => d.targetProtein} kind="goal" unit="g" label="Protein vs target (g)" testId="history-protein" />
      <WeightChart days={days} toUnit={(kg) => toDisplayWeight(kg, u)} unit={u} testId="history-weight" empty="Not enough weigh-ins in this range for a trend." />
      </div>
      <TabBar active="history" />
    </main>
  );
}
