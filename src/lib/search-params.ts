import { isIsoDate } from "./domain/day";

type Param = string | string[] | undefined;

/** An address can repeat a parameter; the first one counts. */
export const one = (p: Param): string | undefined => (Array.isArray(p) ? p[0] : p);

/** The day in ?date=, or today when it's missing, not a date or still to come. */
export function dayIn(p: Param, today: string): string {
  const d = one(p);
  return d && isIsoDate(d) && d <= today ? d : today;
}
