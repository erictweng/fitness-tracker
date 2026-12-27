"use client";

import type { ReactNode } from "react";
import { NavigationLink } from "./navigation-link";

export type Tab = "today" | "history" | "foods" | "settings";

const ICONS: Record<Tab, ReactNode> = {
  today: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  history: <path d="M5 20v-7M12 20V4M19 20v-11" />,
  foods: <><path d="M7 3v6a2.5 2.5 0 0 0 5 0V3M9.500 11.500V21M9.500 3v5" /><path d="M17.500 21v-7H15c0-6 1-9.500 2.500-11z" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
};

function Item({ tab, href, label, active }: { tab: Tab; href: string; label: string; active: Tab }) {
  const on = tab === active;
  return (
    <NavigationLink href={href} aria-current={on ? "page" : undefined} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${on ? "font-bold text-accent" : "font-medium text-muted"}`}>
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={on ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[tab]}</svg>
      {label}
    </NavigationLink>
  );
}

const ADD = "flex size-12 items-center justify-center rounded-2xl bg-accent text-[#06210f] press";
const PLUS = <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;

/** Bottom navigation. Today passes `onAdd` to open its sheet in place; other screens go to Today with it open. */
export function TabBar({ active, onAdd }: { active: Tab; onAdd?: () => void }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]" data-testid="tab-bar">
      <div className="mx-auto flex max-w-md items-center px-2">
        <Item tab="today" href="/" label="Today" active={active} />
        <Item tab="history" href="/history" label="History" active={active} />
        <span className="flex flex-1 justify-center">
          {onAdd ? (
            <button type="button" className={ADD} aria-label="Add food" onClick={onAdd} data-testid="add-food">{PLUS}</button>
          ) : (
            <NavigationLink className={ADD} aria-label="Add food" href="/?add=1" prefetch={false} data-testid="add-food">{PLUS}</NavigationLink>
          )}
        </span>
        <Item tab="foods" href="/foods" label="Foods" active={active} />
        <Item tab="settings" href="/settings" label="Settings" active={active} />
      </div>
    </nav>
  );
}
