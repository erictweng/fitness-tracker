const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids are made on the phone (so a retry never saves twice) and checked on the server. */
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** A form field as text; a missing one is "". */
const text = (form: FormData, name: string): string => String(form.get(name) ?? "").trim();

/** A form field as a number. Blank is NaN, not 0, so every range check refuses it. */
export function number(form: FormData, name: string): number {
  const s = text(form, name);
  return s === "" ? NaN : Number(s);
}
