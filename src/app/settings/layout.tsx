import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { TabBar } from "@/app/tab-bar";
import { SettingsColumns } from "./settings-columns";
import { SettingsList } from "./settings-list";

export default async function SettingsLayout({ children }: LayoutProps<"/settings">) {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <main className="page">
      <SettingsColumns list={<SettingsList supabase={supabase} profile={profile} />}>{children}</SettingsColumns>
      <TabBar active="settings" />
    </main>
  );
}
