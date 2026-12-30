import { Fragment, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { Choices } from "@/app/choices";
import { NavigationLink } from "@/app/navigation-link";
import { AI_APP_NAME, type AiApp } from "@/lib/oauth-redirects";
import { siteUrl } from "@/lib/supabase/config";
import { disconnectApp } from "./connected-actions";
import { CopyButton } from "./copy-button";

const STEPS: Record<AiApp, { steps: ReactNode[]; copy: (url: string) => string }> = {
  claude: {
    steps: ["In Claude, open Settings, then Connectors.", "Choose Add custom connector and paste this address.", "Sign in and allow."],
    copy: (url) => url,
  },
  chatgpt: {
    steps: ["On a computer, open ChatGPT and go to Plugins.", "Choose +, then Add custom MCP server, and paste this address.", "Sign in and allow."],
    copy: (url) => url,
  },
  codex: {
    steps: ["On your computer, run this once.", "Sign in and allow."],
    copy: (url) => `codex mcp add fitness --url ${url}`,
  },
};

/** Settings → AI apps: how to connect each one, and which are connected (with Disconnect). */
export async function ConnectedApps({ supabase, app }: { supabase: SupabaseClient; app: AiApp }) {
  const h = await headers();
  const text = STEPS[app].copy(`${siteUrl({ headers: h })}/api/mcp`);
  const { data: grants, error } = await supabase.auth.oauth.listGrants();
  return (
    <section className="flex flex-col gap-6" data-testid="connected-apps">
      <div className="flex flex-col gap-3">
        <Choices as="nav" className="-mt-4 flex gap-5" aria-label="App">
          {(Object.keys(STEPS) as AiApp[]).map((a) => (
            <NavigationLink key={a} href={`/settings/apps?app=${a}`} replace scroll={false} prefetch={a !== app} className="choice" aria-current={a === app ? "page" : undefined}>
              {AI_APP_NAME[a]}
            </NavigationLink>
          ))}
        </Choices>
        <ol className="flex list-decimal flex-col gap-1 pl-5">{STEPS[app].steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <div className="flex items-center gap-3 border-b border-muted">
          <code className="min-w-0 flex-1 py-3 text-sm wrap-anywhere select-all" data-testid="mcp-url">
            {/* Break between words first, inside the address only when it has to. */}
            {text.split(" ").map((w, i) => <Fragment key={i}>{i > 0 && " "}<span className="inline-block max-w-full">{w}</span></Fragment>)}
          </code>
          <CopyButton text={text} label={app === "codex" ? "Copy command" : "Copy address"} />
        </div>
      </div>
      {error ? (
        <p className="text-sm text-muted">Connections aren&apos;t switched on for this app yet.</p>
      ) : (grants ?? []).length === 0 ? (
        <p className="text-sm text-muted" data-testid="no-connected-apps">Nothing connected yet.</p>
      ) : (
        <div>
          <h2 className="text-xl">Connected</h2>
          <ul className="rows">
            {(grants ?? []).map((g) => (
              <li key={g.client.id} className="row" data-testid="connected-app">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{g.client.name || "Connected app"}</span>
                  <span className="text-xs text-muted">since {new Date(g.granted_at).toLocaleDateString("en-US")}</span>
                </span>
                <form action={disconnectApp}>
                  <input type="hidden" name="client_id" value={g.client.id} />
                  <button className="btn btn-ghost text-danger" aria-label={`Disconnect ${g.client.name || "app"}`}>Disconnect</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-muted">They can log, read and correct your entries. They can&apos;t delete anything or change your targets.</p>
    </section>
  );
}
