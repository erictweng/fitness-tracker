import { connection } from "next/server";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/page-header";
import { logDateFor } from "@/lib/domain/day";
import { pastImports } from "@/lib/import-data";
import { todayFor } from "@/lib/profile";
import { requireUser } from "@/lib/session";
import { ImportExcel } from "./import-excel";
import { PastImport } from "./past-import";

export default async function ImportPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const past = await pastImports(supabase);
  return (
    <>
      <PageHeader title="Import from Excel" back={{ href: "/settings/data", label: "Your data" }} beside="deeper" />
      <ImportExcel userId={profile.user_id} today={todayFor(profile)} unit={profile.weight_unit}>
        {past.length > 0 && (
          <section>
            <h2 className="text-xl">Imports</h2>
            <ul className="rows">
              {past.map((p) => <PastImport key={p.id} {...p} day={logDateFor(new Date(p.at), profile.timezone, 0)} />)}
            </ul>
          </section>
        )}
      </ImportExcel>
    </>
  );
}
