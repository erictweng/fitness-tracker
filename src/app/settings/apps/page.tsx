import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { AI_APP_NAME, type AiApp } from "@/lib/oauth-redirects";
import { one } from "@/lib/search-params";
import { PageHeader } from "@/app/page-header";
import { ConnectedApps } from "../connected-apps";

export default async function AiAppsPage({ searchParams }: PageProps<"/settings/apps">) {
  await connection();
  const [{ supabase, profile }, sp] = await Promise.all([requireUser(), searchParams]);
  if (!profile.onboarded_at) redirect("/onboarding");
  const wanted = one(sp.app) ?? "";
  return (
    <>
      <PageHeader title="AI apps" back={{ href: "/settings", label: "Settings" }} beside />
      <ConnectedApps supabase={supabase} app={Object.hasOwn(AI_APP_NAME, wanted) ? (wanted as AiApp) : "claude"} />
    </>
  );
}
