"use client";

import { useRef, useState } from "react";
import { Arrow } from "@/app/arrow";
import { Field, MacroFields, MealSelect, TextField } from "@/app/field";
import type { Failed, Save } from "@/app/saves";
import type { Meal } from "@/lib/domain/day";
import { NOTES_MAX, parseEntry, type EntryRow, type Required } from "@/lib/domain/entries";

type Props = {
  required: Required;
  initial: EntryRow | null;
  /** A save the server refused: same values, same entry id, with the reason. */
  draft?: Failed;
  defaultMeal: Meal;
  logDate: () => string;
  /** Returns why it can't be saved right now, or null once it's on its way. */
  onSave: (s: Save) => string | null;
  onDelete?: () => void;
  allowSaveAsFood?: boolean;
};

/** The numbers for one food: a quick add when `initial` is null, otherwise an edit. */
export function EntryForm({ required, initial, draft, defaultMeal, logDate, onSave, onDelete, allowSaveAsFood }: Props) {
  const [errors, setErrors] = useState<Record<string, string>>(draft?.errors ?? {});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmBig, setConfirmBig] = useState(false);
  const [message, setMessage] = useState<string | null>(draft?.message ?? null);
  const ackWarning = useRef(false);
  const sent = useRef(false);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sent.current) return; // double tap while the sheet closes
    const fd = new FormData(e.currentTarget);
    const local = parseEntry(fd, required);
    if (!local.ok) { setErrors(local.errors); return; }
    if (fd.get("save_food") === "on" && !local.value.name) { setErrors({ name: "Name it to save it as a food." }); return; }
    setErrors({});
    if (local.warnings.length && !ackWarning.current) {
      setWarning(local.warnings[0]);
      ackWarning.current = true;
      return;
    }
    if (local.needsConfirm && !confirmBig) { setConfirmBig(true); return; }
    if (confirmBig) fd.set("confirm", "1");
    // A retry keeps the entry's id, so the server stores it once whatever happened to the first try.
    const keep = (k: string) => (draft ? String(draft.fd.get(k) ?? "") : "");
    const id = initial?.id ?? (keep("id") || crypto.randomUUID());
    const log_date = initial?.log_date ?? (keep("log_date") || logDate());
    fd.set("id", id);
    fd.set("log_date", log_date);
    if (!initial) fd.set("logged_at", keep("logged_at") || new Date().toISOString());
    const row: EntryRow = { source: "app", ...initial, ...local.value, id, log_date, meal: String(fd.get("meal")) as Meal };
    const no = onSave({ kind: initial ? "edit" : "entry", fd, rows: [row], name: local.value.name });
    if (no) setMessage(no);
    else sent.current = true;
  }

  /** What a field starts with: what was typed before a failed save, or the entry being edited. */
  const start = (k: "name" | "kcal" | "protein_g" | "fat_g" | "carbs_g" | "notes" | "meal") => String((draft ? draft.fd.get(k) : initial?.[k]) ?? "");

  return (
      <form
        className="flex flex-col gap-4"
        onSubmit={onSubmit}
        onChange={() => { ackWarning.current = false; setWarning(null); setConfirmBig(false); }}
      >
        <TextField name="name" label="Name (optional)" defaultValue={start("name")} error={errors.name} inputMode="text" />
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <MacroFields values={{ kcal: start("kcal"), protein_g: start("protein_g"), fat_g: start("fat_g"), carbs_g: start("carbs_g") }} required={required} errors={errors} focus={!initial && !draft} />
        </div>
        <Field label="Notes (optional)" error={errors.notes}>
          <textarea
            name="notes"
            className="input min-h-16"
            maxLength={NOTES_MAX}
            defaultValue={start("notes")}
            placeholder="Portion, guesses, source link…"
            aria-invalid={!!errors.notes}
          />
        </Field>
        <MealSelect name="meal" defaultValue={start("meal") || defaultMeal} />
        {allowSaveAsFood && (
          <label className="check text-sm">
            <input type="checkbox" name="save_food" defaultChecked={draft?.fd.get("save_food") === "on"} /> Save as food (needs a name) for 2-tap re-logging
          </label>
        )}
        {errors.log_date && <p className="text-sm text-warn">{errors.log_date}</p>}
        {warning && <p role="alert" className="text-sm text-warn">{warning} Tap Save again to keep it.</p>}
        {confirmBig && <p role="alert" className="text-sm text-warn">That&apos;s over 5,000 kcal in one entry. Sure? Tap Save again.</p>}
        {message && <p role="alert" className="text-sm text-warn">{message}</p>}
        <div className="flex gap-2">
          {onDelete && <button type="button" className="btn btn-ghost text-danger" onClick={onDelete}>Delete</button>}
          <button className="btn flex-1" type="submit">Save <Arrow /></button>
        </div>
      </form>
  );
}
