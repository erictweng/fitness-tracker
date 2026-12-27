"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Phone: the list, or the page opened from it. Desktop: both. At /settings the page is the list itself. */
export function SettingsColumns({ list, children }: { list: ReactNode; children: ReactNode }) {
  const index = usePathname() === "/settings";
  return (
    <div className="columns columns-list">
      {!index && <div className="stack max-lg:hidden">{list}</div>}
      <div className="stack">{children}</div>
    </div>
  );
}
