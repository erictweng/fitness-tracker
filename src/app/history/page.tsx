import { NavigationLink } from "@/app/navigation-link";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { todayFor } from "@/lib/profile";
import { addDays } from "@/lib/domain/day";
import { averages, historyDays } from "@/lib/domain/history";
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

  const [entries, workouts, { data: targets }, weighIns] = await Promise.all([
    loadDayEntries(supabase, heatFrom, today),
    loadWorkoutMinutes(supabase, heatFrom, today),
    supabase.from("targets").select("effective_from, kcal, protein_g").lte("effective_from", today).order("effective_from"),
    loadWeighIns(supabase, addDays(from, -6), today),
  ]);
  const days = historyDays({ from, to: today, entries, targets: targets ?? [], weighIns });
  const heat = heatmapDays({ from: heatFrom, to: today, entries, targets: targets ?? [], workouts });
  const avg = averages(days, today);
  const u = profile.weight_unit;
  const pastDays = range - 1;

  return (
    <main className="page">
      <PageHeader title="History" />
      <Heatmap days={heat} />
      <nav className="grid grid-cols-2 gap-2" aria-label="Range">
        {[7, 30].map((r) => (
          <NavigationLink
            key={r}
            href={`/history?range=${r}`}
            className={`btn ${r === range ? "" : "btn-ghost"}`}
            aria-current={r === range ? "page" : undefined}
          >
            {r} days
          </NavigationLink>
        ))}
      </nav>

      <section className="card grid grid-cols-2 gap-3" data-testid="history-averages">
        <div>
          <p className="text-sm text-muted">Avg calories</p>
          <p className="text-2xl font-bold tabular-nums" data-testid="avg-kcal">{avg.kcal ?? "—"}</p>
          {avg.kcalVsTarget !== null && (
            <p className={`text-xs tabular-nums ${avg.kcalVsTarget > 0 ? "text-warn" : "text-muted"}`} data-testid="avg-vs-target">
              {avg.kcalVsTarget > 0 ? "+" : ""}{avg.kcalVsTarget} vs target
            </p>
          )}
        </div>
        <div>
          <p className="text-sm text-muted">Avg protein</p>
          <p className="text-2xl font-bold tabular-nums" data-testid="avg-protein">{avg.protein === null ? "—" : `${avg.protein}g`}</p>
        </div>
        <p className="col-span-2 text-xs text-muted" data-testid="days-logged">
          {avg.days} of the last {pastDays} days logged · averages skip missed days and today
          {avg.proteinSkipped > 0 && ` · protein also skips ${avg.proteinSkipped} with blanks`}
        </p>
      </section>

      <BarChart days={days} value={(d) => d.kcal} target={(d) => d.targetKcal} kind="limit" unit="kcal" label="Calories vs target" testId="history-kcal" />
      <BarChart days={days} value={(d) => d.protein} target={(d) => d.targetProtein} kind="goal" unit="g" label="Protein vs target (g)" testId="history-protein" />
      <WeightChart days={days} toUnit={(kg) => toDisplayWeight(kg, u)} unit={u} testId="history-weight" empty="Not enough weigh-ins in this range for a trend." />
      <TabBar active="history" />
    </main>
  );
}
