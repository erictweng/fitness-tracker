"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { autoSyncWhoop } from "../whoop/actions";

let asked = 0;

/** Renders nothing. When Today opens, pulls fresh WHOOP numbers if the last sync is stale (asks at most every 10 minutes). */
export function WhoopAutoSync() {
  const router = useRouter();
  useEffect(() => {
    if (Date.now() - asked < 600_000) return;
    asked = Date.now();
    let live = true;
    autoSyncWhoop()
      .then((r) => { if (live && (r === "synced" || r === "reconnect")) router.refresh(); })
      .catch(() => {});
    return () => { live = false; };
  }, [router]);
  return null;
}
