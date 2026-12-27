"use client";

import { useRouter } from "next/navigation";
import { LoadingPill } from "./signal";
import { createContext, use, useOptimistic, useTransition, type ReactNode } from "react";

type Nav = { base: "/" | "/foods"; date: string; today: string; wanted: string; go: (date: string) => void; href: (date: string) => string };
const DayContext = createContext<Nav | null>(null);

export function useDay(): Nav {
  const nav = use(DayContext);
  if (!nav) throw new Error("useDay needs <DayScreen>");
  return nav;
}

/**
 * A screen about one day. `date` is the day whose data is on screen; `wanted` is the day last asked
 * for. The date and the ring follow `wanted` at once, so taps add up. If the data isn't there yet, the
 * old day's numbers (.day-data) fade so they can't be read as the new day's.
 */
export function DayScreen({ base, date, today, children }: { base: Nav["base"]; date: string; today: string; children: ReactNode }) {
  const router = useRouter();
  const [wanted, setWanted] = useOptimistic(date);
  const [, start] = useTransition();
  const href = (d: string) => (d === today ? base : `${base}?date=${d}`);
  const go = (d: string) => {
    if (d === wanted || d > today) return;
    start(() => {
      setWanted(d);
      router.push(href(d), { scroll: false });
    });
  };
  const moving = wanted !== date;
  return (
    <DayContext value={{ base, date, today, wanted, go, href }}>
      <main className={base === "/" ? "page page-day page-fit" : "page page-day"} data-moving={moving || undefined} aria-busy={moving}>
        {children}
        {moving && <LoadingPill />}
      </main>
    </DayContext>
  );
}
