"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Arrow } from "@/app/arrow";
import { attempt } from "@/app/attempt";
import { Field } from "@/app/field";
import { MEAL_LABEL, MEALS, shortDate, type Meal } from "@/lib/domain/day";
import { kcalText } from "@/lib/domain/entries";
import { dayTotals, MAX_ROWS, planImport, readFile, rowId, type Choices, type Existing, type FoodWithId, type Goal, type ParsedFile, type Sheet } from "@/lib/domain/import";
import { toDisplayWeight, type WeightUnit } from "@/lib/domain/units";
import { runImport, whatsThere } from "./actions";
import { howMany } from "./how-many";

type Review = { id: string; parsed: ParsedFile; foods: FoodWithId[]; have: Existing };
const START: Choices = { incomplete: false, appDays: false, meals: {}, goal: "app" };
const MAX_MB = 10;

const goalText = (g: Goal) => `${g.kcal.toLocaleString("en-US")} kcal · ${g.protein_g}g protein`;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Reads the file here in the browser. The rows leave the device only when Import is pressed. */
async function open(file: File, userId: string, today: string, unit: WeightUnit): Promise<Review | string> {
  if (file.size > MAX_MB * 1024 * 1024) return `That file is over ${MAX_MB} MB.`;
  // Loaded only when someone picks a file.
  const reader = await import("read-excel-file/universal-single-thread").catch(() => null);
  if (!reader) return "Couldn't load the file reader. Check your connection and try again.";
  const sheets = await reader.default(file).catch(() => null);
  if (!sheets) return "Couldn't read that file. It has to be an Excel file (.xlsx).";
  const parsed = readFile(sheets as Sheet[], today, unit);
  const dates = [...parsed.foods, ...parsed.weights].map((r) => r.date).sort();
  if (!dates.length) return "Nothing to import in that file. It needs a tab with Date, Food and Calories, or one with Date and Weight.";
  if (parsed.foods.length > MAX_ROWS || parsed.weights.length > MAX_ROWS) return `That's more than ${MAX_ROWS.toLocaleString("en-US")} rows. Split the file and import each part.`;
  const there = await attempt(() => whatsThere(dates[0], dates.at(-1)!));
  if (!there.ok) return there.message;
  const foods = await Promise.all(parsed.foods.map(async (f) => ({ ...f, id: await rowId(userId, f.key) })));
  return { id: crypto.randomUUID(), parsed, foods, have: there.have };
}

/** A line of the review that opens to show what's behind it. */
function Group({ label, value, dim, children }: { label: string; value: string; dim?: boolean; children: ReactNode }) {
  return (
    <details className="group" data-testid="import-group">
      <summary className="row cursor-pointer">
        <span>{label}</span>
        <span className={`flex shrink-0 items-center gap-2 tabular-nums ${dim ? "text-muted" : ""}`}>{value} <Arrow className="text-muted group-open:rotate-90" /></span>
      </summary>
      <div className="flex max-h-72 flex-col gap-1 overflow-y-auto pb-4 text-sm text-muted tabular-nums" tabIndex={0} role="group" aria-label={label}>{children}</div>
    </details>
  );
}

const Line = ({ date, children, value }: { date: string | null; children?: ReactNode; value: string }) => (
  <p className="flex justify-between gap-3">
    <span className="min-w-0 truncate">{date ? shortDate(date) : "No date"}{children && <> · {children}</>}</span>
    <span className="shrink-0">{value}</span>
  </p>
);

const Days = ({ foods, why }: { foods: FoodWithId[]; why?: Record<string, string> }) =>
  dayTotals(foods).map((d) => (
    <Line key={d.date} date={d.date} value={`${howMany(d.count, 0)} · ${kcalText(d.kcal)} kcal`}>{why?.[d.date]}</Line>
  ));

export function ImportExcel({ userId, today, unit, children }: { userId: string; today: string; unit: WeightUnit; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [pick, setPick] = useState(START);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setSaid(null);
    setBusy("reading");
    const r = await open(file, userId, today, unit);
    setBusy(null);
    if (typeof r === "string") return setSaid({ ok: false, text: r });
    setPick(START);
    setReview(r);
    scrollTo(0, 0);
  }

  const outcome = said && <p role={said.ok ? "status" : "alert"} className={`text-sm ${said.ok ? "text-accent" : "text-warn"}`} data-testid="import-outcome">{said.text}</p>;

  if (!review) {
    return (
      <>
        <section className="flex flex-col gap-4">
          <p>Adds foods, weights and your daily goal from an Excel file. You check everything before it&apos;s saved.</p>
          {outcome}
          <input
            ref={input} type="file" className="hidden" accept=".xlsx" aria-label="Excel file" data-testid="import-file"
            onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }}
          />
          <button type="button" className="btn" disabled={busy !== null} onClick={() => input.current?.click()}>{busy ? "Reading…" : "Choose file"} <Arrow /></button>
          <div className="flex flex-col gap-2 text-sm text-muted">
            <p>From Google Sheets: File, Download, Microsoft Excel (.xlsx).</p>
            <p>It needs a tab with Date, Food and Calories. Meal, Portion, Protein, Fat, Carbs, Status and Notes are used if they&apos;re there. Weights come from a tab with Date and Weight.</p>
          </div>
        </section>
        {children}
      </>
    );
  }

  const { parsed, foods, have } = review;
  const plan = planImport(parsed, foods, have, today, pick);
  const count = plan.foods.length + plan.weights.length, shortened = plan.foods.filter((f) => f.shortened);
  const fills = plan.goals.find((g) => g.effective_from !== today), already = plan.already + plan.weighedAlready;
  const leftOut = parsed.leftOut.length + plan.incomplete.length + plan.appDays.length + already > 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaid(null);
    setBusy("saving");
    const r = await attempt(() => runImport(review!.id, {
      foods: plan.foods.map(({ key, date, meal, name, notes, kcal, protein_g, fat_g, carbs_g }) => ({ key, date, meal: meal!, name, notes, kcal, protein_g, fat_g, carbs_g })),
      weights: plan.weights,
      goals: plan.goals,
    }));
    setBusy(null);
    if (!r.ok) return setSaid({ ok: false, text: r.message });
    setReview(null);
    setSaid({ ok: true, text: `Added ${howMany(r.foods, r.weights).replace(/^A/, "a")}.` });
    scrollTo(0, 0);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-8" data-testid="import-review">
      <section className="rows">
        {plan.foods.length > 0 && <Group label="Food" value={`${plan.foods.length} to add`}><Days foods={plan.foods} /></Group>}
        {plan.weights.length > 0 && (
          <Group label="Weight" value={`${plan.weights.length} to add`}>
            {plan.weights.map((w) => <Line key={w.date} date={w.date} value={`${toDisplayWeight(w.kg, unit)} ${unit}`} />)}
          </Group>
        )}
        {fills && (
          <p className="row" data-testid="import-goal">
            <span className="flex flex-col"><span>Daily goal</span><span className="text-xs text-muted">from {shortDate(fills.effective_from)}{have.goalFrom && ` to ${shortDate(have.goalFrom)}`}</span></span>
            <span className="tabular-nums">{goalText(fills)}</span>
          </p>
        )}
        {count === 0 && <p className="row">Nothing new to add.</p>}
      </section>

      {plan.askMeal.map(({ label, count: n }) => (
        <Field key={label} label={`Which meal is “${label}”? ${n} ${n === 1 ? "food only says" : "foods only say"} that.`}>
          <select
            className="input" required value={pick.meals[label] ?? ""} data-testid="import-meal"
            onChange={(e) => setPick({ ...pick, meals: { ...pick.meals, [label]: e.target.value as Meal } })}
          >
            <option value="" disabled>Choose</option>
            {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}
          </select>
        </Field>
      ))}

      {plan.askGoal && (
        <fieldset data-testid="import-ask-goal">
          <legend className="text-sm text-muted">Which daily goal from today on?</legend>
          {(["app", "file"] as const).map((k) => (
            <label key={k} className="check">
              <input type="radio" name="goal" checked={pick.goal === k} onChange={() => setPick({ ...pick, goal: k })} />
              <span className="tabular-nums">{goalText(plan.askGoal![k])} <span className="text-sm text-muted">{k === "app" ? "now in the app" : "in the file"}</span></span>
            </label>
          ))}
        </fieldset>
      )}

      {leftOut && (
        <section>
          <h2 className="text-xl">Left out</h2>
          <div className="rows">
            {plan.incomplete.length > 0 && (
              <Group label={`Food on ${days(dayTotals(plan.incomplete).length)} marked incomplete`} value={pick.incomplete ? "Adding" : String(plan.incomplete.length)} dim>
                <label className="check text-text"><input type="checkbox" checked={pick.incomplete} onChange={(e) => setPick({ ...pick, incomplete: e.target.checked })} /> Add these too</label>
                <Days foods={plan.incomplete} why={parsed.incomplete} />
              </Group>
            )}
            {plan.appDays.length > 0 && (
              <Group label={`Food on ${days(dayTotals(plan.appDays).length)} already logged in the app`} value={pick.appDays ? "Adding" : String(plan.appDays.length)} dim>
                <label className="check text-text"><input type="checkbox" checked={pick.appDays} onChange={(e) => setPick({ ...pick, appDays: e.target.checked })} /> Add these too</label>
                <Days foods={plan.appDays} />
              </Group>
            )}
            {parsed.leftOut.length > 0 && (
              <Group label="Not eaten, or no calories" value={String(parsed.leftOut.length)} dim>
                {parsed.leftOut.map((r, i) => <Line key={i} date={r.date} value={r.why}>{r.name}</Line>)}
              </Group>
            )}
            {already > 0 && <p className="row"><span>Already in the app, or deleted there</span><span className="text-muted tabular-nums">{already}</span></p>}
          </div>
        </section>
      )}

      {shortened.length > 0 && (
        <div className="rows">
          <Group label="Long names or notes, shortened" value={String(shortened.length)} dim>
            {shortened.map((f) => <Line key={f.id} date={f.date} value="">{f.name}</Line>)}
          </Group>
        </div>
      )}

      {outcome}
      <div className="flex items-center justify-between gap-4">
        <button type="button" className="btn btn-ghost" onClick={() => { setReview(null); setSaid(null); }}>Cancel</button>
        {(count > 0 || plan.goals.length > 0) && <button className="btn" disabled={busy !== null}>{busy ? "Importing…" : `Import ${count || "goal"}`} <Arrow /></button>}
      </div>
    </form>
  );
}
