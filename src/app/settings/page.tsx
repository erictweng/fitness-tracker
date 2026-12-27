import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { NavigationLink } from "@/app/navigation-link";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { targetFor, todayFor } from "@/lib/profile";
import { whoopStatus } from "@/lib/whoop/sync";
import { SignOutButton } from "./sign-out";

const GOAL: Record<string, string> = { cut: "Cut", maintain: "Maintain", bulk: "Bulk" };

export default async function SettingsPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const [target, whoop] = await Promise.all([targetFor(supabase, todayFor(profile)), whoopStatus(supabase)]);
  const adjust = Math.abs(profile.goal_adjust_kcal);
  const groups: { href: string; label: string; value: string }[][] = [
    [
      { href: "/settings/targets", label: "Daily targets", value: target ? `${target.kcal.toLocaleString("en-US")} kcal · ${target.protein_g}g` : "Not set" },
      { href: "/settings/goal", label: "Goal & body", value: `${GOAL[profile.goal] ?? ""}${profile.goal === "maintain" ? "" : ` · ${adjust} kcal`}` },
      { href: "/settings/logging", label: "Logging", value: `${profile.weight_unit} · day ends ${profile.day_end_hour === 0 ? "midnight" : `${profile.day_end_hour} AM`}` },
    ],
    [
      { href: "/settings/whoop", label: "WHOOP", value: whoop.connected ? (whoop.lastError === "auth" ? "Needs reconnecting" : "Connected") : "Not connected" },
      { href: "/settings/claude", label: "Claude", value: "" },
    ],
    [{ href: "/settings/data", label: "Your data", value: "Export, delete, privacy" }],
  ];

  return (
    <main className="page">
      <PageHeader title="Settings" />
      {groups.map((rows) => (
        <ul key={rows[0].href} className="card divide-y divide-border p-0!">
          {rows.map((r) => (
            <li key={r.href}>
              <NavigationLink href={r.href} className="flex min-h-14 items-center justify-between gap-3 px-5 py-2">
                <span className="shrink-0 font-medium">{r.label}</span>
                <span className="truncate text-sm tabular-nums text-muted">{r.value} <span aria-hidden>›</span></span>
              </NavigationLink>
            </li>
          ))}
        </ul>
      ))}
      <section className="card flex flex-col gap-3">
        <p className="text-sm text-muted">Signed in as {profile.email}</p>
        {profile.is_admin && <NavigationLink className="btn btn-ghost" href="/admin" data-testid="admin-link">Admin</NavigationLink>}
        <SignOutButton userId={profile.user_id} />
      </section>
      <TabBar active="settings" />
    </main>
  );
}
