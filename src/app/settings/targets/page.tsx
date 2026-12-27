import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { targetFor, todayFor } from "@/lib/profile";
import { suggestionFor } from "@/lib/suggest";
import { TargetsForm } from "../settings-forms";

export default async function TargetsPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const today = todayFor(profile);
  const [target, sugg] = await Promise.all([targetFor(supabase, today), suggestionFor(supabase, profile, today)]);
  return (
    <main className="page">
      <PageHeader title="Daily targets" back={{ href: "/settings", label: "Settings" }} />
      <section className="card"><TargetsForm current={target} suggestion={sugg?.suggestion ?? null} /></section>
      <TabBar active="settings" />
    </main>
  );
}
