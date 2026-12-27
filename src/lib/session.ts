import "server-only";
import { cache } from "react";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { getProfile } from "./profile";

export type Me = {
  id: string;
  email: string;
  isAdmin: boolean;
  onboarded: boolean;
};

/**
 * For admin screens and actions: asks Supabase Auth on every call, never the raw cookie session.
 */
export async function getMe(): Promise<Me | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, is_admin, onboarded_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!profile) return null;
  return {
    id: data.user.id,
    email: profile.email,
    isAdmin: profile.is_admin,
    onboarded: profile.onboarded_at !== null,
  };
}

/**
 * The signed-in user's client and profile, once per request (the day layout and its page share it).
 * getClaims() checks the token's signature here instead of asking Supabase Auth on every page. The
 * database checks the same token on every query, so this grants nothing the database wouldn't.
 */
export const getUserContext = cache(async () => {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getClaims();
  if (error && isAuthRetryableFetchError(error)) throw new Error("sign-in service unreachable"); // not the same as signed out
  if (error || !data) return null;
  const profile = await getProfile(supabase, data.claims.sub);
  return profile && { supabase, profile };
});

/** For pages and actions that require a signed-in user with a profile. */
export async function requireUser() {
  const context = await getUserContext();
  if (!context) redirect("/");
  return context;
}
