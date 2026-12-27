import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { ConnectedApps } from "../connected-apps";

export default async function ClaudePage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <>
      <PageHeader title="Claude" back={{ href: "/settings", label: "Settings" }} beside />
      <ConnectedApps supabase={supabase} />
    </>
  );
}
