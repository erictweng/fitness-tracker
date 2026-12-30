"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { NavigationLink } from "@/app/navigation-link";

/** A row of the settings list; the open page's name is underlined, like every other current choice. */
export function SettingsLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname(), open = path === href || path.startsWith(`${href}/`);
  return <NavigationLink href={href} prefetch className="row setting" aria-current={open ? "page" : undefined}>{children}</NavigationLink>;
}
