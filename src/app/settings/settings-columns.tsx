"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Phone: the list, or the page opened from it. Desktop: both. */
export function SettingsColumns({ list, children }: { list: ReactNode; children: ReactNode }) {
  const index = usePathname() === "/settings";
  return (
    <div className="columns columns-list">
      <div className={`stack ${index ? "" : "max-lg:hidden"}`}>{list}</div>
      <div className={`stack ${index ? "max-lg:hidden" : ""}`}>{children}</div>
    </div>
  );
}
