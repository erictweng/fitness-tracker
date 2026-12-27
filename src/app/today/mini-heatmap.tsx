import type { SupabaseClient } from "@supabase/supabase-js";
import { NavigationLink } from "@/app/navigation-link";
import { heatFill, OverDot } from "@/app/history/heat-square";
import { heatLevel, heatmapDays, heatmapStart, HEATMAP_WEEKS } from "@/lib/domain/heatmap";
import { loadDayEntries } from "@/lib/history-data";

const SHELL = "card flex min-h-[107px] items-center justify-between gap-4 py-4";

export function MiniHeatmapLoading() {
  return <div className={SHELL} aria-hidden />;
}

/** The last 13 weeks of calories at a glance; opens the full heat map on History. */
export async function MiniHeatmap({ supabase, today }: { supabase: SupabaseClient; today: string }) {
  const from = heatmapStart(today);
  const [entries, { data: targets }] = await Promise.all([
    loadDayEntries(supabase, from, today).catch(() => null),
    supabase.from("targets").select("effective_from, kcal, protein_g").lte("effective_from", today).order("effective_from"),
  ]);
  if (!entries) return null; // a glance card must never take Today down
  const days = heatmapDays({ from, to: today, entries, targets: targets ?? [], workouts: [] });
  const logged = days.filter((d) => d.kcal !== null).length;
  return (
    <NavigationLink href="/history" className={SHELL} data-testid="mini-heatmap">
      <span className="flex flex-col">
        <span className="text-sm text-muted">Last {HEATMAP_WEEKS} weeks</span>
        <span className="font-semibold tabular-nums">{logged} {logged === 1 ? "day" : "days"} logged</span>
        <span className="text-sm text-muted">See history ›</span>
      </span>
      <span className="grid shrink-0 grid-flow-col grid-rows-7 gap-[2px]" aria-hidden>
        {days.map((d) => {
          const level = heatLevel(d, "kcal");
          return (
            <span key={d.date} className="flex size-[9px] items-center justify-center rounded-[2px]" style={{ background: heatFill(level) }}>
              {level === "over" && <OverDot />}
            </span>
          );
        })}
      </span>
    </NavigationLink>
  );
}
