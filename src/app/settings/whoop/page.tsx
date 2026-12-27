import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { WhoopSettings } from "../whoop-settings";

export default async function WhoopPage({ searchParams }: PageProps<"/settings/whoop">) {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const sp = await searchParams;
  return (
    <main className="page">
      <PageHeader title="WHOOP" back={{ href: "/settings", label: "Settings" }} />
      <WhoopSettings supabase={supabase} result={typeof sp.whoop === "string" ? sp.whoop : null} />
      <TabBar active="settings" />
    </main>
  );
}
