import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { MEAL_LABEL, MEALS } from "@/lib/domain/day";
import type { Macros, Required } from "@/lib/domain/entries";

/** A label over what you fill in, and what's wrong with it underneath. `group`: more than one control, each named by itself. */
export function Field({ label, error, group, children }: { label: string; error?: string; group?: boolean; children: ReactNode }) {
  const Box = group ? "div" : "label";
  return (
    <Box className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      {children}
      {error && <span className="text-sm text-warn">{error}</span>}
    </Box>
  );
}

/** One line to write on. For numbers unless `inputMode` says otherwise. */
export function TextField({ label, error, ...input }: { label: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} error={error}>
      <input className="input" inputMode="decimal" autoComplete="off" aria-invalid={!!error} {...input} />
    </Field>
  );
}

/** Calories, protein, fat and carbs, marked optional where the person's settings say so. The parent lays them out. */
export function MacroFields({ values, required, errors, focus }: { values: { [K in keyof Macros]: Macros[K] | string } | null; required: Required; errors: Record<string, string>; focus?: boolean }) {
  const optional = (needed: boolean) => (needed ? "" : " (optional)");
  return (
    <>
      <TextField name="kcal" label="Calories" defaultValue={values?.kcal ?? ""} error={errors.kcal} data-autofocus={focus ? "" : undefined} />
      <TextField name="protein_g" label={`Protein g${optional(required.protein)}`} defaultValue={values?.protein_g ?? ""} error={errors.protein_g} />
      <TextField name="fat_g" label={`Fat g${optional(required.fat)}`} defaultValue={values?.fat_g ?? ""} error={errors.fat_g} />
      <TextField name="carbs_g" label={`Carbs g${optional(required.carbs)}`} defaultValue={values?.carbs_g ?? ""} error={errors.carbs_g} />
    </>
  );
}

export function MealSelect(select: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label="Meal">
      <select className="input" {...select}>
        {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}
      </select>
    </Field>
  );
}
