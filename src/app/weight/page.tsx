import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { todayFor } from "@/lib/profile";
import { addDays } from "@/lib/domain/day";
import { series } from "@/lib/domain/weight";
import { loadWeighIns } from "@/lib/suggest";
import { WeightView } from "./weight-view";

export default async function WeightPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const today = todayFor(profile);
  const from = addDays(today, -29);
  // Load 6 extra days so the first chart days still get a 7-day average.
  const weighIns = await loadWeighIns(supabase, addDays(from, -6), today);
  // Start the chart at the first weigh-in (at least a week, at most 30 days) so a new user's dots aren't squeezed to one edge.
  const first = weighIns.find((w) => w.log_date >= from)?.log_date ?? today;
  const start = [first, addDays(today, -6)].sort()[0];
  const points = series(weighIns, start, today).map((p) => ({ date: p.date, weightKg: p.kg, avgKg: p.avgKg }));
  const recent = [...weighIns].reverse().slice(0, 30);
  return (
    <main className="page">
      <PageHeader title="Weight" back={{ href: "/", label: "Calendar" }} />
      <WeightView unit={profile.weight_unit} today={today} points={points} recent={recent} />
      <TabBar active="today" />
    </main>
  );
}
