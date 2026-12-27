import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { LoggingForm } from "../settings-forms";

export default async function LoggingPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <>
      <PageHeader title="Logging" back={{ href: "/settings", label: "Settings" }} beside />
      <section><LoggingForm profile={profile} /></section>
    </>
  );
}
