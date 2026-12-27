import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { GoalForm } from "../settings-forms";

export default async function GoalPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <>
      <PageHeader title="Goal & body" back={{ href: "/settings", label: "Settings" }} beside />
      <section><GoalForm profile={profile} /></section>
    </>
  );
}
