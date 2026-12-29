import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { decide } from "./actions";
import { AI_APP_NAME, aiAppFor, isKnownReturn, isOnThisComputer } from "@/lib/oauth-redirects";
import { one } from "@/lib/search-params";

const CAN = [
  "Log food you tell it about (it estimates the numbers)",
  "Log your weight and workouts",
  "Read your log, targets, saved foods and settings",
  "See your name, email and picture",
  "Correct an entry",
];
const ALLOWED = "Claude, ChatGPT and Codex";
const CANT = ["Delete anything", "Change your targets or settings", "See anyone else's data"];

function host(uri: string) {
  try {
    return new URL(uri).host;
  } catch {
    return uri;
  }
}

export default async function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  await connection();
  const sp = await searchParams;
  const id = one(sp.authorization_id);
  const shell = (body: React.ReactNode) => (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 p-6">{body}</main>
  );
  if (!id) return shell(<p className="text-warn">This link is missing its request. Start again from the app you&apos;re connecting.</p>);

  const supabase = await createClient();
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !auth.user) {
    const next = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`;
    return shell(
      <>
        <h1 className="text-3xl">Connect to Fitness Tracker</h1>
        <p className="text-muted">Sign in first, then you&apos;ll choose whether to allow access.</p>
        <a className="btn btn-solid" href={`/auth/google?next=${encodeURIComponent(next)}`} data-testid="consent-sign-in">Sign in with Google</a>
      </>,
    );
  }

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  // Allowed before: Supabase doesn't ask again and hands us the answer to pass on. An app can register several
  // addresses, so this one gets the same check as a first request.
  const answered = data && !("authorization_id" in data) ? data.redirect_url : null;
  if ((sp.blocked === "1" && (error || !data || answered)) || (answered && !isKnownReturn(answered))) {
    // Nothing to show about it: a blocked request is denied server-side, and an answer has no app details.
    return shell(
      <>
        <h1 className="text-3xl" data-testid="consent-blocked">This app isn&apos;t allowed</h1>
        <p className="text-sm">Only {ALLOWED} can connect to Fitness Tracker. Nothing was shared.</p>
        <Link className="btn btn-ghost" href="/">Back to Fitness Tracker</Link>
      </>,
    );
  }
  if (error || !data) {
    return shell(
      <p className="text-warn" data-testid="consent-error">
        This request has expired or was already used. Go back to the app and connect again.
      </p>,
    );
  }
  if (!("authorization_id" in data)) redirect(data.redirect_url);

  // Only the apps in oauth-redirects.ts may connect. Never offer Allow to anything else,
  // and never send the browser to an unknown address (not even to report the refusal).
  const app = aiAppFor(data.redirect_uri, data.client.name);
  if (sp.blocked === "1" || !app) {
    return shell(
      <>
        <h1 className="text-3xl" data-testid="consent-blocked">This app isn&apos;t allowed</h1>
        <p className="text-sm">
          &ldquo;{data.client.name || "An app"}&rdquo; wants to send you to <span className="font-semibold">{host(data.redirect_uri)}</span>.
          Only {ALLOWED} can connect to Fitness Tracker. If you didn&apos;t start this yourself,
          someone may be trying to get access to your log: close this page.
        </p>
        <Link className="btn btn-ghost" href="/">Back to Fitness Tracker</Link>
      </>,
    );
  }

  const name = app === "claude" ? data.client.name || AI_APP_NAME.claude : AI_APP_NAME[app];
  return shell(
    <>
      <h1 className="text-3xl" data-testid="consent-title">Allow {name}?</h1>
      <p className="text-sm text-muted">
        It will act as <span className="text-text">{auth.user.email}</span>
        {isOnThisComputer(data.redirect_uri) ? <>. It runs on this computer and calls itself {data.client.name}. </> : <> and send you back to {host(data.redirect_uri)}. </>}
        Only allow this if you just started it.
      </p>
      {sp.failed === "1" && <p role="alert" className="text-warn">That didn&apos;t go through. Try again.</p>}
      <section className="flex flex-col gap-2 text-sm">
        <p className="font-semibold">It can</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">{CAN.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-2 font-semibold">It can&apos;t</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">{CANT.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-2 text-muted">Food and workouts it logs or corrects are marked &ldquo;via {AI_APP_NAME[app]}&rdquo;. Disconnect any time in Settings.</p>
      </section>
      <form action={decide} className="grid grid-cols-2 gap-2">
        <input type="hidden" name="authorization_id" value={data.authorization_id} />
        <button className="btn btn-ghost" name="decision" value="deny">Deny</button>
        <button className="btn btn-solid" name="decision" value="approve">Allow</button>
      </form>
    </>,
  );
}
