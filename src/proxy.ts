import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

/** Keeps the Supabase session cookie fresh. Proves nothing about who this is: pages do that (lib/session.ts). */
export async function proxy(request: NextRequest) {
  const cfg = getSupabaseConfig();
  let response = NextResponse.next({ request });
  if (!cfg) return response;

  const supabase = createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(toSet) {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  await supabase.auth.getSession(); // refreshes an expiring token; no network trip otherwise
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/mcp|\\.well-known/|.*\\.(?:svg|png|jpg|webp|ico)$).*)"],
};
