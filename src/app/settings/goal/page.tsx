import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { GoalForm } from "../settings-forms";

export default async function GoalPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <main className="page">
      <PageHeader title="Goal & body" back={{ href: "/settings", label: "Settings" }} />
      <section className="card"><GoalForm profile={profile} /></section>
      <TabBar active="settings" />
    </main>
  );
}
