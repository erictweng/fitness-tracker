"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Arrow } from "@/app/arrow";
import { attempt } from "@/app/attempt";
import { Field } from "@/app/field";
import { MEAL_LABEL, MEALS, shortDate, type Meal } from "@/lib/domain/day";
import { kcalText } from "@/lib/domain/entries";
import { dayTotals, MAX_ROWS, planImport, readFile, rowId, type Choices, type Existing, type FoodWithId, type Goal, type ParsedFile, type Sheet, type WeightWithId } from "@/lib/domain/import";
import { toDisplayWeight, type WeightUnit } from "@/lib/domain/units";
import { runImport, whatsThere, type ImportRows, type MadeFor } from "./actions";
import { howMany, plural } from "./how-many";

type Review = { madeFor: MadeFor; parsed: ParsedFile; foods: FoodWithId[]; weights: WeightWithId[]; have: Existing };
const START: Choices = { incomplete: false, appDays: false, meals: {}, goal: "app" };
const EMPTY: Existing = { stamp: "", entries: [], weighIns: [], goal: null, goalFrom: null };
const MAX_MB = 10;
const MAX_SENT = 3_500_000; // bytes; next.config.ts takes 4 MB a request, and the hosting a little more
const TOO_MUCH = "That's too much for one import. Split the file and import each part.";

const goalText = (g: Goal) => `${g.kcal.toLocaleString("en-US")} kcal · ${g.protein_g}g protein`;

/** Reads the file here in the browser. The rows leave the device only when Import is pressed. */
async function open(file: File, madeFor: MadeFor, unit: WeightUnit): Promise<Review | string> {
  if (file.size > MAX_MB * 1024 * 1024) return `That file is over ${MAX_MB} MB.`;
  // Loaded only when someone picks a file.
  const reader = await import("read-excel-file/universal-single-thread").catch(() => null);
  if (!reader) return "Couldn't load the file reader. Check your connection and try again.";
  const sheets = await reader.default(file).catch(() => null);
  if (!sheets) return "Couldn't read that file. It has to be an Excel file (.xlsx).";
  const parsed = readFile(sheets as Sheet[], madeFor.today, unit);
  if (parsed.foods.length > MAX_ROWS || parsed.weights.length > MAX_ROWS) return TOO_MUCH;
  const dates = [...parsed.foods, ...parsed.weights].map((r) => r.date).sort();
  if (!dates.length) {
    // Rows were found but none can be added: the review says why for each.
    if (parsed.leftOut.length) return { madeFor, parsed, foods: [], weights: [], have: EMPTY };
    return "Nothing to import in that file. It needs a tab with Date, Food and Calories, or one with Date and Weight.";
  }
  const withIds = <T extends { key: string }>(rows: T[]) => Promise.all(rows.map(async (r) => ({ ...r, id: await rowId(madeFor.userId, r.key) })));
  const foods = await withIds(parsed.foods), weights = await withIds(parsed.weights);
  const there = await attempt(() => whatsThere(madeFor, { from: dates[0], to: dates.at(-1)!, ids: [...foods, ...weights].map((r) => r.id) }));
  return there.ok ? { madeFor, parsed, foods, weights, have: there.have } : there.message;
}

/** Moves the reader's place to what just appeared: the button they pressed is gone. */
const land = (el: HTMLElement | null) => {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" });
};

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

const Line = ({ children, value }: { children: ReactNode; value: string }) => (
  <p className="flex justify-between gap-3">
    <span className="min-w-0 wrap-break-word">{children}</span>
    <span className="shrink-0">{value}</span>
  </p>
);

export function ImportExcel({ userId, today, unit, children }: { userId: string; today: string; unit: WeightUnit; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef({ id: "", rows: "" });
  const [review, setReview] = useState<Review | null>(null);
  const [pick, setPick] = useState(START);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setSaid(null);
    setBusy("reading");
    const r = await open(file, { userId, today }, unit).catch(() => "Couldn't read that file. Nothing was imported.");
    setBusy(null);
    if (typeof r === "string") return setSaid({ ok: false, text: r });
    setPick(START);
    setReview(r);
  }

  const outcome = said && <p ref={land} tabIndex={-1} role={said.ok ? "status" : "alert"} className={`text-sm outline-none ${said.ok ? "text-accent" : "text-warn"}`} data-testid="import-outcome">{said.text}</p>;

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

  const { madeFor, parsed, foods, weights, have } = review;
  const plan = planImport(parsed, foods, weights, have, madeFor.today, pick);
  const count = plan.foods.length + plan.weights.length, shortened = plan.foods.filter((f) => f.shortened), adding = new Set(plan.foods.map((f) => f.id));
  const fills = plan.goals.find((g) => g.effective_from !== madeFor.today), already = plan.already + plan.weighedAlready;
  const leftOut = parsed.leftOut.length + parsed.otherTabs.length + plan.incomplete.length + plan.appDays.length + already > 0;
  const when = (date: string | null) => (date ? `${shortDate(date)}${date.slice(0, 4) === madeFor.today.slice(0, 4) ? "" : `, ${date.slice(0, 4)}`}` : "No date");

  /** Each day with its total, to check against the file, and the foods under it. */
  const days = (list: FoodWithId[], why?: Record<string, string>) => dayTotals(list).map((d) => (
    <div key={d.date} className="flex flex-col pb-2">
      <div className="text-text"><Line value={`${kcalText(d.kcal)} kcal`}>{when(d.date)} · {plural(d.foods.length, "food")}{why && ` · ${why[d.date]}`}</Line></div>
      {d.foods.map((f) => <Line key={f.id} value={kcalText(f.kcal)}>{f.name || "Quick add"} · {f.meal ? MEAL_LABEL[f.meal] : f.label}</Line>)}
    </div>
  ));

  /** Foods held back for one reason, and the choice to add them anyway. */
  const held = (k: "incomplete" | "appDays", label: string, why?: Record<string, string>) => {
    if (!plan[k].length) return null;
    const still = plan[k].filter((f) => !adding.has(f.id)).length;
    return (
      <Group label={`Food on ${plural(dayTotals(plan[k]).length, "day")} ${label}`} value={still ? String(still) : "Adding"} dim>
        <label className="check text-text"><input type="checkbox" checked={pick[k]} onChange={(e) => setPick({ ...pick, [k]: e.target.checked })} /> Add these too</label>
        {pick[k] && still > 0 && <p className="pb-2 text-text">{still} still left out: {still === 1 ? "it's" : "they're"} in the other group too.</p>}
        {days(plan[k], why)}
      </Group>
    );
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaid(null);
    const rows: ImportRows = {
      foods: plan.foods.map(({ id, date, meal, name, notes, kcal, protein_g, fat_g, carbs_g }) => ({ id, date, meal: meal!, name, notes, kcal, protein_g, fat_g, carbs_g })),
      weights: plan.weights.map(({ id, date, kg }) => ({ id, date, kg })),
      goals: plan.goals,
    };
    const text = JSON.stringify(rows);
    if (new TextEncoder().encode(text).length > MAX_SENT) return setSaid({ ok: false, text: TOO_MUCH });
    // The same rows sent again are the same import, in case the first answer got lost. Other rows are another import.
    if (sent.current.rows !== text) sent.current = { id: crypto.randomUUID(), rows: text };
    setBusy("saving");
    const r = await attempt(() => runImport(sent.current.id, madeFor, have.stamp, rows));
    setBusy(null);
    if (!r.ok) {
      if ("again" in r) setReview(null);
      return setSaid({ ok: false, text: r.message });
    }
    sent.current = { id: "", rows: "" };
    setReview(null);
    setSaid({ ok: true, text: `Added ${howMany(r)}.` });
  }

  return (
    <form ref={land} tabIndex={-1} onSubmit={save} aria-label="Check the import" className="scroll-mt-40 outline-none" data-testid="import-review">
      <fieldset disabled={busy !== null} className="flex min-w-0 flex-col gap-8">
        <section className="rows">
          {plan.foods.length > 0 && <Group label="Food" value={`${plan.foods.length} to add`}>{days(plan.foods)}</Group>}
          {plan.weights.length > 0 && (
            <Group label="Weight" value={`${plan.weights.length} to add`}>
              {plan.weights.map((w) => <Line key={w.id} value={`${toDisplayWeight(w.kg, unit)} ${unit}`}>{when(w.date)}</Line>)}
            </Group>
          )}
          {fills && (
            <p className="row" data-testid="import-goal">
              <span className="flex flex-col"><span>Daily goal</span><span className="text-xs text-muted">from {when(fills.effective_from)}{have.goalFrom && ` to ${when(have.goalFrom)}`}</span></span>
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
              {held("incomplete", "marked incomplete", parsed.incomplete)}
              {held("appDays", "already logged in the app")}
              {parsed.leftOut.length > 0 && (
                <Group label="Not eaten, unclear or repeated" value={String(parsed.leftOut.length)} dim>
                  {parsed.leftOut.map((r, i) => <Line key={i} value={r.why}>{when(r.date)} · {r.name}</Line>)}
                </Group>
              )}
              {parsed.otherTabs.length > 0 && (
                <Group label="Other tabs with foods or weights, not read" value={String(parsed.otherTabs.length)} dim>
                  {parsed.otherTabs.map((t) => <p key={t}>{t}</p>)}
                </Group>
              )}
              {already > 0 && <p className="row"><span>Already in the app, or deleted there</span><span className="text-muted tabular-nums">{already}</span></p>}
            </div>
          </section>
        )}

        {shortened.length > 0 && (
          <div className="rows">
            <Group label="Long names or notes, shortened" value={String(shortened.length)} dim>
              {shortened.map((f) => <Line key={f.id} value="">{when(f.date)} · {f.name || "Quick add"}</Line>)}
            </Group>
          </div>
        )}

        {outcome}
        <div className="flex items-center justify-between gap-4">
          <button type="button" className="btn btn-ghost" onClick={() => { setReview(null); setSaid(null); }}>Cancel</button>
          {(count > 0 || plan.goals.length > 0) && <button className="btn">{busy ? "Importing…" : `Import ${count || "goal"}`} <Arrow /></button>}
        </div>
      </fieldset>
    </form>
  );
}
