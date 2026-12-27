"use client";

import type { ReactNode } from "react";
import { Arrow } from "./arrow";
import { FreshOnReturn } from "./fresh-on-return";
import { NavigationLink } from "./navigation-link";
import { PageFade } from "./page-fade";
import { useFailed } from "./saves";

export type Tab = "today" | "foods" | "history" | "settings";

const ICONS: Record<Tab, ReactNode> = {
  today: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  foods: <><path d="M7 3v6a2.5 2.5 0 0 0 5 0V3M9.500 11.500V21M9.500 3v5" /><path d="M17.500 21v-7H15c0-6 1-9.500 2.500-11z" /></>,
  history: <path d="M5 20v-7M12 20V4M19 20v-11" />,
  settings: <><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-2.88 1.2V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-2.91-1.2l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 3.09 14H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.2-2.91l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 2.91 1.2l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" /></>,
};

const ICON = "menu-item flex h-14 flex-1 items-center justify-center press";
const LABEL = "hidden lg:inline";

function Item({ tab, href, label, active }: { tab: Tab; href: string; label: string; active: Tab }) {
  const on = tab === active;
  return (
    <NavigationLink href={href} prefetch={!on} aria-label={label} aria-current={on ? "page" : undefined} className={`${ICON} ${on ? "text-text" : "text-muted"}`}>
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={on ? 2.2 : 1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[tab]}</svg>
      <span className={LABEL}>{label}</span>
    </NavigationLink>
  );
}

const PLUS = <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden><path d="M12 4v16M4 12h16" /></svg>;

/**
 * Bottom navigation: bare icons on the cloth. The strip is the same linen, so text scrolls under it without a visible bar.
 * On a desktop the same links stand on the left with their names, adding food first (globals.css, .menu).
 * Calendar and Food pass `onAdd` to open the sheet in place; other screens go to Calendar with it open.
 */
export function TabBar({ active, date, onAdd }: { active: Tab; date?: string; onAdd?: () => void }) {
  // Calendar and Food keep the past day you're on when you switch; tapping the one you're in returns to today.
  const day = (tab: Tab, path: string) => (date && tab !== active ? `${path}?date=${date}` : path);
  return (
    <nav aria-label="Main" className="menu linen fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)]" data-testid="tab-bar">
      <FreshOnReturn />
      <PageFade />
      {!onAdd && <SaveFailed />}
      <div className="menu-items mx-auto flex max-w-md items-center px-3">
        <Item tab="today" href={day("today", "/")} label="Calendar" active={active} />
        <Item tab="foods" href={day("foods", "/foods")} label="Food" active={active} />
        {onAdd ? (
          <button type="button" className={`${ICON} menu-add`} aria-label="Add food" onClick={onAdd} data-testid="add-food">{PLUS}<span className={LABEL}>Add food</span></button>
        ) : (
          <NavigationLink className={`${ICON} menu-add`} aria-label="Add food" href="/?add=1" prefetch={false} data-testid="add-food">{PLUS}<span className={LABEL}>Add food</span></NavigationLink>
        )}
        <Item tab="history" href="/history" label="History" active={active} />
        <Item tab="settings" href="/settings" label="Settings" active={active} />
      </div>
    </nav>
  );
}

/** A save failed after you moved on: Calendar reopens it with what you typed. */
function SaveFailed() {
  const [first] = useFailed();
  if (!first) return null;
  return (
    <div role="alert" className="toast" data-testid="save-failed">
      <span className="truncate text-warn">Couldn&apos;t save {first.name || "your entry"}</span>
      <NavigationLink className="text-btn -mr-3 text-accent" href="/">Fix <Arrow /></NavigationLink>
    </div>
  );
}
