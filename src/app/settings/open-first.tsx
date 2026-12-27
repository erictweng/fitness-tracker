"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** On a desktop the list has a page beside it, so open the first one instead of leaving that side empty. */
export function OpenFirst({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    if (matchMedia("(min-width: 64rem)").matches) router.replace(href);
  }, [router, href]);
  return null;
}
