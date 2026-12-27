"use client";

import { useRef, useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { Field, MacroFields, MealSelect, TextField } from "@/app/field";
import { Sheet, type SheetHandle } from "@/app/sheet";
import type { Meal } from "@/lib/domain/day";
import { NOTES_MAX, parseEntry, type EntryRow, type Required } from "@/lib/domain/entries";
import type { EntryResult } from "../entries/actions";

type SheetProps = {
  title: string;
  required: Required;
  initial: EntryRow | null;
  defaultMeal: Meal;
  onClose: () => void;
  submit: (fd: FormData) => Promise<EntryResult>;
  prepare: (fd: FormData) => void;
  onDelete?: () => void;
  allowSaveAsFood?: boolean;
};

/** The numbers for one food: a quick add when `initial` is null, otherwise an edit. */
export function EntrySheet({ title, required, initial, defaultMeal, onClose, submit, prepare, onDelete, allowSaveAsFood }: SheetProps) {
  const sheet = useRef<SheetHandle>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmBig, setConfirmBig] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ackWarning = useRef(false);
  const idRef = useRef<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const local = parseEntry(fd, required);
    if (!local.ok) { setErrors(local.errors); return; }
    setErrors({});
    if (local.warnings.length && !ackWarning.current) {
      setWarning(local.warnings[0]);
      ackWarning.current = true;
      return;
    }
    if (local.needsConfirm && !confirmBig) { setConfirmBig(true); return; }
    if (confirmBig) fd.set("confirm", "1");
    prepare(fd);
    // Keep the same id across retries/double taps so the server stores one entry.
    if (!initial) {
      if (idRef.current) fd.set("id", idRef.current);
      else idRef.current = String(fd.get("id"));
    }
    start(async () => {
      const r = await submit(fd);
      if (r.ok) sheet.current?.close();
      else if (r.needsConfirm) setConfirmBig(true);
      else { setErrors(r.errors ?? {}); setMessage(r.message ?? null); }
    });
  }

  return (
    <Sheet ref={sheet} title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={onSubmit}
        onChange={() => { ackWarning.current = false; setWarning(null); setConfirmBig(false); }}
      >
        <TextField name="name" label="Name (optional)" defaultValue={initial?.name ?? ""} error={errors.name} inputMode="text" />
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <MacroFields values={initial} required={required} errors={errors} focus={!initial} />
        </div>
        <Field label="Notes (optional)" error={errors.notes}>
          <textarea
            name="notes"
            className="input min-h-16"
            maxLength={NOTES_MAX}
            defaultValue={initial?.notes ?? ""}
            placeholder="Portion, guesses, source link…"
            aria-invalid={!!errors.notes}
          />
        </Field>
        <MealSelect name="meal" defaultValue={defaultMeal} />
        {allowSaveAsFood && (
          <label className="check text-sm">
            <input type="checkbox" name="save_food" /> Save as food (needs a name) for 2-tap re-logging
          </label>
        )}
        {errors.log_date && <p className="text-sm text-warn">{errors.log_date}</p>}
        {warning && <p role="alert" className="text-sm text-warn">{warning} Tap Save again to keep it.</p>}
        {confirmBig && <p role="alert" className="text-sm text-warn">That&apos;s over 5,000 kcal in one entry. Sure? Tap Save again.</p>}
        {message && <p role="alert" className="text-sm text-warn">{message}</p>}
        <div className="flex gap-2">
          {onDelete && <button type="button" className="btn btn-ghost text-danger" onClick={onDelete}>Delete</button>}
          <button className="btn flex-1" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"} <Arrow /></button>
        </div>
      </form>
    </Sheet>
  );
}
