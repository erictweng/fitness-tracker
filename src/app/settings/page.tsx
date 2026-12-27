import { connection } from "next/server";
import { requireUser } from "@/lib/session";
import { OpenFirst } from "./open-first";
import { SettingsList } from "./settings-list";

/** The list. On a desktop its first page opens beside it. */
export default async function SettingsPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  return (
    <>
      <SettingsList supabase={supabase} profile={profile} />
      <OpenFirst href="/settings/targets" />
    </>
  );
}
