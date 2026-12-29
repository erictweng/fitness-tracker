import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Arrow } from "@/app/arrow";
import { NavigationLink } from "@/app/navigation-link";
import { PageHeader } from "@/app/page-header";
import { targetFor, todayFor, type Profile } from "@/lib/profile";
import { whoopStatus } from "@/lib/whoop/sync";
import { SettingsLink } from "./settings-link";
import { SignOutButton } from "./sign-out";

const GOAL: Record<string, string> = { cut: "Cut", maintain: "Maintain", bulk: "Bulk" };

/** Read once per page view: at /settings both the layout and the page have the list. */
const current = cache((supabase: SupabaseClient, profile: Profile) => Promise.all([targetFor(supabase, todayFor(profile)), whoopStatus(supabase)]));

/** Every settings page with its current value. A screen of its own on a phone; beside the open page on a desktop. */
export async function SettingsList({ supabase, profile }: { supabase: SupabaseClient; profile: Profile }) {
  const [target, whoop] = await current(supabase, profile);
  const adjust = Math.abs(profile.goal_adjust_kcal);
  const groups: { href: string; label: string; value: string }[][] = [
    [
      { href: "/settings/targets", label: "Daily targets", value: target ? `${target.kcal.toLocaleString("en-US")} kcal · ${target.protein_g}g` : "Not set" },
      { href: "/settings/goal", label: "Goal & body", value: `${GOAL[profile.goal] ?? ""}${profile.goal === "maintain" ? "" : ` · ${adjust} kcal`}` },
      { href: "/settings/logging", label: "Logging", value: `${profile.weight_unit} · day ends ${profile.day_end_hour === 0 ? "midnight" : `${profile.day_end_hour} AM`}` },
    ],
    [
      { href: "/settings/whoop", label: "WHOOP", value: whoop.failed ? "Couldn't load" : whoop.connected ? (whoop.lastError === "auth" ? "Needs reconnecting" : "Connected") : "Not connected" },
      { href: "/settings/claude", label: "Claude", value: "" },
    ],
    [{ href: "/settings/data", label: "Your data", value: "Export, delete, privacy" }],
  ];

  return (
    <>
      <PageHeader title="Settings" />
      {groups.map((rows) => (
        <ul key={rows[0].href} className="rows">
          {rows.map((r) => (
            <li key={r.href}>
              <SettingsLink href={r.href}>
                <span className="shrink-0">{r.label}</span>
                <span className="flex min-w-0 items-center gap-2 text-sm text-muted"><span className="truncate tabular-nums">{r.value}</span> <Arrow /></span>
              </SettingsLink>
            </li>
          ))}
        </ul>
      ))}
      <section className="rows">
        <p className="row text-sm text-muted"><span className="truncate">Signed in as {profile.email}</span></p>
        {profile.is_admin && <NavigationLink className="row" href="/admin" data-testid="admin-link">Admin <Arrow className="text-muted" /></NavigationLink>}
        <SignOutButton userId={profile.user_id} />
      </section>
    </>
  );
}
