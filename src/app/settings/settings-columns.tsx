"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Slide } from "@/app/slide";

const INDEX = "/settings";

/** Phone: a page comes in from the right, and the one it was opened from comes back from the left. Desktop: the list stays, the page beside it fades. */
function direction(from: string, to: string) {
  if (matchMedia("(min-width: 64rem)").matches) return from === INDEX || to === INDEX ? null : 0;
  return from.startsWith(`${to}/`) ? -1 : 1;
}

/** Phone: the list, or the page opened from it. Desktop: both. At /settings the page is the list itself. */
export function SettingsColumns({ list, children }: { list: ReactNode; children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="columns columns-list">
      {path !== INDEX && <div className="stack max-lg:hidden">{list}</div>}
      <Slide k={path} dir={direction} outer="min-w-0" className="stack">{children}</Slide>
    </div>
  );
}
