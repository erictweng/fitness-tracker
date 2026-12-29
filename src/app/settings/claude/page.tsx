import { redirect } from "next/navigation";

/** The old address of this page, for saved links. */
export default function ClaudePage() {
  redirect("/settings/apps");
}
