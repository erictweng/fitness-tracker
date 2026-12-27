import { connection } from "next/server";
import { requireUser } from "@/lib/session";
import { OpenFirst } from "./open-first";

/** The list itself is in the layout, so it can stay on screen beside each page. */
export default async function SettingsPage() {
  await connection();
  await requireUser();
  return <OpenFirst href="/settings/targets" />;
}
