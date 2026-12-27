import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { NavigationLink } from "@/app/navigation-link";
import { DeleteAccountForm } from "../../account/danger-forms";

export default async function DataPage() {
  await connection();
  const { profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <main className="page">
      <PageHeader title="Your data" back={{ href: "/settings", label: "Settings" }} />
      <section className="card flex flex-col gap-3" data-testid="your-data">
        <a className="btn btn-ghost w-full" href="/export" download data-testid="export-link">Export all (zip of CSVs)</a>
        <DeleteAccountForm />
        <details className="text-sm text-muted" data-testid="privacy-note">
          <summary className="flex min-h-11 cursor-pointer items-center">Privacy: what&apos;s stored and who can see it</summary>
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
      <TabBar active="settings" />
    </main>
  );
}
