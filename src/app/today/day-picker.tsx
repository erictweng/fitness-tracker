"use client";

import { useRouter } from "next/navigation";
import { isIsoDate } from "@/lib/domain/day";

/** Picking a date opens that day. Half-typed years on desktop (0002-…) are ignored. */
export function DayPicker({ date, today }: { date: string; today: string }) {
  const router = useRouter();
  return (
    <input
      key={date}
      type="date"
      name="date"
      max={today}
      defaultValue={date}
      aria-label="Pick a day"
      className="input min-w-0 flex-1 text-center"
      onChange={(e) => {
        const v = e.target.value;
        if (isIsoDate(v) && v >= "2000-01-01" && v <= today && v !== date) router.push(`/?date=${v}`);
      }}
    />
  );
}
