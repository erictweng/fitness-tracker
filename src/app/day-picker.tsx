"use client";

import { useRouter } from "next/navigation";
import { isIsoDate, longDate } from "@/lib/domain/day";

/**
 * The date as plain text. An invisible native date input lies over it, so tapping the words opens the
 * phone's own picker. Half-typed years on desktop (0002-…) are ignored.
 */
export function DayPicker({ base, date, today }: { base: string; date: string; today: string }) {
  const router = useRouter();
  return (
    <span className="relative flex min-h-11 items-center rounded-[3px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-text">
      <span aria-hidden>{longDate(date)}</span>
      <input
        key={date}
        type="date"
        name="date"
        max={today}
        defaultValue={date}
        aria-label="Pick a day"
        className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the tap itself opens it */ } }}
        onChange={(e) => {
          const v = e.target.value;
          if (isIsoDate(v) && v >= "2000-01-01" && v <= today && v !== date) router.push(`${base}?date=${v}`);
        }}
      />
    </span>
  );
}
