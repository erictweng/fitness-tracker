import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { Arrow } from "@/app/arrow";
import { NavigationLink } from "@/app/navigation-link";
import { DeleteAccountForm } from "../../account/danger-forms";

export default async function DataPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <>
      <PageHeader title="Your data" back={{ href: "/settings", label: "Settings" }} beside />
      <section className="rows" data-testid="your-data">
        <a className="row" href="/export" download data-testid="export-link">Export all (zip of CSVs) <Arrow className="text-muted" /></a>
        <NavigationLink className="row" href="/settings/data/import" prefetch>Import from Excel <Arrow className="text-muted" /></NavigationLink>
        <DeleteAccountForm />
        <details className="text-sm text-muted" data-testid="privacy-note">
          <summary className="row cursor-pointer text-base text-text">Privacy: what&apos;s stored and who can see it</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            <li>Stored: your email, settings, body stats, food log, saved foods and meals, weigh-ins and targets.</li>
            <li>Only you can read your log. Other users can&apos;t, and the admin page shows emails and dates only.</li>
            <li>The people who run this app don&apos;t look at your logs. The servers it runs on could technically see data passing through.</li>
            <li>No ads, analytics or trackers.</li>
            <li>An encrypted backup is made daily and each copy is deleted after 30 days. Deleting your account removes your data now; it leaves the backups as they age out.</li>
          </ul>
          <NavigationLink className="text-btn -ml-3 underline" href="/privacy" data-testid="privacy-link">Full privacy policy</NavigationLink>
        </details>
      </section>
    </>
  );
}
