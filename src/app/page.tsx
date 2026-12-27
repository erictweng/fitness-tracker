import { loadDayRows, loadTrend } from "@/lib/history-data";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getUserContext } from "@/lib/session";
import { targetFor, todayFor } from "@/lib/profile";
import { isIsoDate } from "@/lib/domain/day";
import { shouldSuggest } from "@/lib/domain/weight";
import { latestWeighIn, loadWhoopDays, suggestionFor } from "@/lib/suggest";
import { whoopStatus } from "@/lib/whoop/sync";
import { TodayView } from "./today/today-view";
import { ClearQueues } from "./clear-queues";
import { loadPicker } from "@/lib/foods-data";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { AUTH_ERROR_COPY, isAuthErrorCode } from "@/lib/auth-errors";

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection();
  const sp = await searchParams;
  const rawError = Array.isArray(sp.auth_error) ? sp.auth_error[0] : sp.auth_error;
  const authError = isAuthErrorCode(rawError) ? AUTH_ERROR_COPY[rawError] : null;
  const configured = getSupabaseConfig() !== null;
  const context = configured ? await getUserContext() : null;

  if (!context) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 p-6">
        <h1 className="text-4xl">Fitness Tracker</h1>
        <p className="text-muted">Log food fast. Hit your calorie and protein targets.</p>
        {sp.deleted === "1" && (
          <p role="status" data-testid="account-deleted">
            Your account and everything you logged were deleted.
            <ClearQueues />
          </p>
        )}
        {authError && (
          <p role="alert" className="text-warn" data-testid="auth-error">
            {authError}
          </p>
        )}
        {configured ? (
          <a className="btn btn-solid" href="/auth/google" data-testid="google-sign-in">
            Sign in with Google
          </a>
        ) : (
          <p className="text-muted" data-testid="not-configured">
            Sign-in isn&apos;t set up on this deployment yet. See docs/SETUP.md.
          </p>
        )}
        <p className="text-sm text-muted">
          Invite-only. Your log is private to you. <Link className="underline" href="/privacy">Privacy policy</Link>
        </p>
      </main>
    );
  }

  const { supabase, profile } = context;
  if (profile.onboarded_at === null) redirect("/onboarding");

  const today = todayFor(profile);
  const rawDate = Array.isArray(sp.date) ? sp.date[0] : sp.date;
  const date = rawDate && isIsoDate(rawDate) && rawDate <= today ? rawDate : today;

  const trend = loadTrend(supabase, date, today); // not awaited: streams in behind the day's log
  const [target, picker, lastWeighIn, sugg, rows, { data: workouts }, whoopDays, whoop] = await Promise.all([
    targetFor(supabase, date),
    loadPicker(supabase),
    latestWeighIn(supabase, today),
    date === today ? suggestionFor(supabase, profile, today) : null,
    loadDayRows(supabase, date),
    supabase
      .from("workouts")
      .select("id, type, minutes, kcal, notes, source")
      .eq("log_date", date)
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    loadWhoopDays(supabase, date, date),
    whoopStatus(supabase),
    supabase.rpc("touch_last_active"),
  ]);

  const suggestion =
    date === today &&
    sugg &&
    target &&
    shouldSuggest({ today, current: target, suggestion: sugg.suggestion, dismissedWeek: profile.suggestion_dismissed_week })
      ? { kcal: sugg.suggestion.kcal, protein: sugg.suggestion.proteinG, fromKcal: target.kcal, fromProtein: target.protein_g, burnSource: sugg.suggestion.burnSource }
      : null;

  return (
    <TodayView profile={profile} date={date} today={today} target={target} entries={rows} workouts={workouts ?? []} picker={picker} latestKg={lastWeighIn?.weight_kg ?? null} suggestion={suggestion} whoop={{ connected: whoop.connected, day: whoopDays[0] ?? null }} openAdd={sp.add === "1"} trend={trend} />
  );
}
