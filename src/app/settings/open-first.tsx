"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** On a desktop the list has a page beside it, so open the first one instead of leaving that side empty. */
export function OpenFirst({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    const wide = matchMedia("(min-width: 64rem)");
    const open = () => { if (wide.matches) router.replace(href); };
    open();
    wide.addEventListener("change", open); // a tablet turned on its side
    return () => wide.removeEventListener("change", open);
  }, [router, href]);
  return null;
}
