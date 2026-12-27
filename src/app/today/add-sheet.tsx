"use client";

import Link from "next/link";
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type { Meal } from "@/lib/domain/day";
import { macroText, totals, type Required } from "@/lib/domain/entries";
import { foodSummary, scaleFood, searchFoods, type Food } from "@/lib/domain/foods";
import type { FoodLibrary, MealWithItems } from "@/lib/foods-data";
import { Arrow } from "@/app/arrow";
import { Field, MealSelect } from "@/app/field";
import type { Failed, Save } from "@/app/saves";
import { Sheet, type SheetHandle } from "@/app/sheet";
import { EntryForm } from "./entry-form";

type Props = {
  ref?: Ref<SheetHandle>;
  picker: FoodLibrary;
  required: Required;
  draft?: Failed;
  defaultMeal: Meal;
  logDate: () => string;
  onSave: (s: Save) => string | null;
  onClose: () => void;
  /** Where saved foods are managed, or null when they are already on this screen. */
  manageHref: string | null;
};

const MANAGE = "text-btn -ml-3 self-start text-sm text-muted";

type View = { kind: "pick" } | { kind: "quick" } | { kind: "food"; food: Food } | { kind: "meal"; meal: MealWithItems };

function viewOf(draft?: Failed): View {
  if (draft?.food) return { kind: "food", food: draft.food };
  if (draft?.meal) return { kind: "meal", meal: draft.meal };
  return { kind: draft ? "quick" : "pick" };
}

/** One sheet; choosing a food, a meal or Quick add changes what's inside it. */
export function AddSheet({ ref, picker, required, draft, defaultMeal, logDate, onSave, onClose, manageHref }: Props) {
  const sheet = useRef<SheetHandle>(null);
  useImperativeHandle(ref, () => ({ close: () => sheet.current?.close() }));
  const toSaved = useRef(false);
  const [view, setView] = useState<View>(() => viewOf(draft));
  const [q, setQ] = useState("");
  // Recents already show at the top, so the full list only repeats them while searching.
  const results = useMemo(() => {
    const recent = new Set(q ? [] : picker.recents.map((f) => f.id));
    return searchFoods(picker.foods, q).filter((f) => !recent.has(f.id));
  }, [picker, q]);

  return (
    <Sheet ref={sheet} view={view.kind} title={view.kind === "quick" ? "Quick add" : "Add food"} onClose={() => { onClose(); if (toSaved.current) document.getElementById("saved-foods")?.scrollIntoView(); }} onBack={view.kind === "pick" ? undefined : () => setView({ kind: "pick" })}>
        {view.kind === "pick" && (
          <>
            <input
              type="search"
              className="input"
              placeholder="Search your foods"
              aria-label="Search your foods"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="button" className="row" onClick={() => setView({ kind: "quick" })} data-testid="quick-add">
              Quick add (type numbers) <Arrow className="text-muted" />
            </button>
            {!q && picker.recents.length > 0 && (
              <List title="Recent" testId="recents">
                {picker.recents.map((f) => <FoodRow key={f.id} food={f} onPick={() => setView({ kind: "food", food: f })} />)}
              </List>
            )}
            {!q && picker.meals.length > 0 && (
              <List title="Meals" testId="meals">
                {picker.meals.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="row" onClick={() => setView({ kind: "meal", meal: m })}>
                      <span>{m.name}</span>
                      <span className="text-sm text-muted">{m.items.length} foods</span>
                    </button>
                  </li>
                ))}
              </List>
            )}
            {(q || results.length > 0 || picker.recents.length === 0) && <List title={q ? "Matches" : picker.recents.length ? "More saved foods" : "Saved foods"} testId="saved-foods">
              {results.length ? (
                results.map((f) => <FoodRow key={f.id} food={f} onPick={() => setView({ kind: "food", food: f })} />)
              ) : (
                <li className="py-2 text-sm text-muted">
                  {picker.foods.length ? "No match." : "No saved foods yet. Use Quick add and tick \u201cSave as food\u201d, or add them under Manage foods."}
                </li>
              )}
            </List>}
            {manageHref ? (
              <Link href={manageHref} className={MANAGE}>Manage foods & meals <Arrow /></Link>
            ) : (
              <button type="button" className={MANAGE} onClick={() => { toSaved.current = true; sheet.current?.close(); }}>Manage foods & meals <Arrow /></button>
            )}
          </>
        )}

        {view.kind === "quick" && <EntryForm required={required} initial={null} draft={draft?.kind === "entry" ? draft : undefined} defaultMeal={defaultMeal} logDate={logDate} onSave={onSave} allowSaveAsFood />}
        {view.kind === "food" && <FoodAmount food={view.food} draft={draft?.food === view.food ? draft : undefined} defaultMeal={defaultMeal} logDate={logDate} onSave={onSave} />}
        {view.kind === "meal" && <MealConfirm meal={view.meal} draft={draft?.meal === view.meal ? draft : undefined} defaultMeal={defaultMeal} logDate={logDate} onSave={onSave} />}
    </Sheet>
  );
}

function List({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section data-testid={testId}>
      <h3 className="text-sm text-muted">{title}</h3>
      <ul className="rows">{children}</ul>
    </section>
  );
}

function FoodRow({ food, onPick }: { food: Food; onPick: () => void }) {
  return (
    <li>
      <button type="button" className="press row-hover flex min-h-11 w-full flex-col justify-center py-2 text-left" onClick={onPick} data-testid="food-option">
        <span>{food.name}</span>
        <span className="text-xs text-muted">{foodSummary(food)}</span>
      </button>
    </li>
  );
}

type StepProps = { draft?: Failed; defaultMeal: Meal; logDate: () => string; onSave: (s: Save) => string | null };
const field = (draft: Failed | undefined, k: string) => (draft ? String(draft.fd.get(k) ?? "") : "");
const reason = (draft?: Failed) => (draft ? draft.message ?? Object.values(draft.errors)[0] ?? null : null);

function FoodAmount({ food, draft, defaultMeal, logDate, onSave }: StepProps & { food: Food }) {
  const [unit, setUnit] = useState<"servings" | "grams">(field(draft, "unit") === "grams" ? "grams" : "servings");
  const [qty, setQty] = useState(field(draft, "qty") || "1");
  const [meal, setMeal] = useState<Meal>((field(draft, "meal") as Meal) || defaultMeal);
  const [err, setErr] = useState<string | null>(reason(draft));
  const sent = useRef(false);
  const preview = scaleFood(food, unit === "grams" ? { grams: Number(qty) } : { servings: Number(qty) });

  function add() {
    if (!preview) { setErr(unit === "grams" ? "Enter grams above 0." : "Enter 0.1–100 servings."); return; }
    if (sent.current) return;
    const id = field(draft, "id") || crypto.randomUUID(), log_date = field(draft, "log_date") || logDate();
    const fd = new FormData();
    for (const [k, v] of Object.entries({ id, food_id: food.id, unit, qty, meal, log_date })) fd.set(k, v);
    const no = onSave({ kind: "food", fd, food, name: food.name, rows: [{ ...preview, id, meal, log_date, name: food.name, source: "app", notes: null }] });
    if (no) setErr(no);
    else sent.current = true;
  }

  return (
    <div className="flex flex-col gap-3" data-testid="food-amount">
      <div>
        <p className="font-serif text-xl">{food.name}</p>
        <p className="text-sm text-muted">{foodSummary(food)}</p>
      </div>
      <div className="flex gap-8">
        <div className="flex-1">
          <Field label={unit === "grams" ? "Grams" : "Servings"}>
          <input className="input" inputMode="decimal" aria-label="Amount" value={qty} onChange={(e) => { setQty(e.target.value); setErr(null); }} />
          </Field>
        </div>
        {food.serving_g && (
          <Field label="Unit">
            <select
              className="input"
              aria-label="Unit"
              value={unit}
              onChange={(e) => {
                const u = e.target.value as "servings" | "grams";
                setUnit(u);
                setQty(u === "grams" ? String(food.serving_g) : "1");
              }}
            >
              <option value="servings">servings</option>
              <option value="grams">grams</option>
            </select>
          </Field>
        )}
      </div>
      <p className="text-sm tabular-nums" data-testid="amount-preview">
        {preview ? `${Math.round(preview.kcal)} kcal · ${preview.protein_g === null ? "protein N/A" : `${preview.protein_g}g protein`}` : "—"}
      </p>
      <MealSelect value={meal} onChange={(e) => setMeal(e.target.value as Meal)} />
      {err && <p role="alert" className="text-sm text-warn">{err}</p>}
      <button type="button" className="btn" onClick={add}>Add <Arrow /></button>
    </div>
  );
}

function MealConfirm({ meal, draft, defaultMeal, logDate, onSave }: StepProps & { meal: MealWithItems }) {
  const [slot, setSlot] = useState<Meal>((field(draft, "meal") as Meal) || defaultMeal);
  const [err, setErr] = useState<string | null>(reason(draft));
  const sent = useRef(false);
  const rows = meal.items.map((i) => ({ ...i, scaled: scaleFood(i.food, { servings: i.servings })! }));
  const kcal = Math.round(rows.reduce((s, r) => s + r.scaled.kcal, 0));
  const t = totals(rows.map((r) => ({ ...r.scaled, kcal: r.scaled.kcal })));

  function log() {
    if (sent.current) return;
    const ids = field(draft, "ids") ? field(draft, "ids").split(",") : meal.items.map(() => crypto.randomUUID());
    const log_date = field(draft, "log_date") || logDate();
    const fd = new FormData();
    for (const [k, v] of Object.entries({ meal_id: meal.id, ids: ids.join(","), meal: slot, log_date })) fd.set(k, v);
    const no = onSave({ kind: "meal", fd, meal, name: meal.name, rows: rows.map((r, i) => ({ ...r.scaled, id: ids[i], meal: slot, log_date, name: r.food.name, source: "app", notes: null })) });
    if (no) setErr(no);
    else sent.current = true;
  }

  return (
    <div className="flex flex-col gap-3" data-testid="meal-confirm">
      <p className="font-serif text-xl">{meal.name}</p>
      <ul className="flex flex-col gap-1 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex justify-between">
            <span>
              {r.food.name} × {r.servings}
              {r.food.archived_at && <span className="text-muted"> (archived)</span>}
            </span>
            <span className="tabular-nums text-muted">{Math.round(r.scaled.kcal)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm tabular-nums">Total {kcal} kcal · protein {macroText(t.protein, t.missingProtein, t.count)}</p>
      <MealSelect value={slot} onChange={(e) => setSlot(e.target.value as Meal)} />
      {err && <p role="alert" className="text-sm text-warn">{err}</p>}
      <button type="button" className="btn" onClick={log}>Log meal <Arrow /></button>
    </div>
  );
}
