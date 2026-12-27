"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { LoadingPill } from "./signal";

function NavigationStatus() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <LoadingPill />
  );
}

export function NavigationLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <NavigationStatus />
    </Link>
  );
}
