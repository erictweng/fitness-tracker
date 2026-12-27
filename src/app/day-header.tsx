"use client";

import Link from "next/link";
import { Arrow } from "./arrow";
import { useDay } from "./day-nav";
import { DayPicker } from "./day-picker";
import { Slide } from "./slide";
import { addDays } from "@/lib/domain/day";

function dayName(iso: string, today: string) {
  if (iso === today) return "Today";
  if (iso === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

/** ← December 26th, 2026 →, centered. Calendar and Food share it. Both neighbours are loaded ahead, so a tap is instant. */
export function DayHeader() {
  const { today, wanted } = useDay();
  return (
    <header className="flex flex-col">
      <p className="sr-only" data-testid="day-title">{dayName(wanted, today)}</p>
      <nav className="-mx-3 flex items-center justify-between" aria-label="Day">
        <Step to={addDays(wanted, -1)} label="Previous day" back />
        <Slide k={wanted}><h1 className="text-[clamp(1.15rem,5.8vw,1.45rem)] whitespace-nowrap"><DayPicker /></h1></Slide>
        {wanted === today ? <span className="w-11" aria-hidden /> : <Step to={addDays(wanted, 1)} label="Next day" />}
      </nav>
    </header>
  );
}

function Step({ to, label, back }: { to: string; label: string; back?: boolean }) {
  const { go, href } = useDay();
  return (
    <Link className="icon-btn" href={href(to)} prefetch scroll={false} aria-label={label} onNavigate={(e) => { e.preventDefault(); go(to); }}>
      <Arrow back={back} />
    </Link>
  );
}
