import { connection } from "next/server";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/page-header";
import { pastImports } from "@/lib/import-data";
import { todayFor } from "@/lib/profile";
import { requireUser } from "@/lib/session";
import { ImportExcel } from "./import-excel";
import { PastImports } from "./past-imports";

export default async function ImportPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const at = new Intl.DateTimeFormat("en-US", { timeZone: profile.timezone, dateStyle: "medium", timeStyle: "short" });
  const past = (await pastImports(supabase)).map((p) => ({ ...p, when: at.format(new Date(p.at)) }));
  return (
    <>
      <PageHeader title="Import from Excel" back={{ href: "/settings/data", label: "Your data" }} beside="deeper" />
      <ImportExcel userId={profile.user_id} today={todayFor(profile)} unit={profile.weight_unit}>
        <PastImports rows={past} />
      </ImportExcel>
    </>
  );
}
