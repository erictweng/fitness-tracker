import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { LoggingForm } from "../settings-forms";

export default async function LoggingPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <main className="page">
      <PageHeader title="Logging" back={{ href: "/settings", label: "Settings" }} />
      <section className="card"><LoggingForm profile={profile} /></section>
      <TabBar active="settings" />
    </main>
  );
}
