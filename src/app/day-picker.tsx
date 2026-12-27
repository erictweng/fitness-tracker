"use client";

import { useDay } from "./day-nav";
import { isIsoDate, longDate } from "@/lib/domain/day";

/**
 * The date as plain text. An invisible native date input lies over it, so tapping the words opens the
 * phone's own picker. Half-typed years on desktop (0002-…) are ignored.
 */
export function DayPicker() {
  const { wanted, today, go } = useDay();
  return (
    <span className="relative flex min-h-11 items-center rounded-[3px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-text">
      <span aria-hidden>{longDate(wanted)}</span>
      <input
        key={wanted}
        type="date"
        name="date"
        max={today}
        defaultValue={wanted}
        aria-label="Pick a day"
        className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the tap itself opens it */ } }}
        onChange={(e) => {
          const v = e.target.value;
          if (isIsoDate(v) && v >= "2000-01-01" && v <= today) go(v);
        }}
      />
    </span>
  );
}
