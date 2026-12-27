"use client";

import { useState, useTransition } from "react";
import { Arrow } from "@/app/arrow";
import { attempt } from "@/app/attempt";
import { acceptSuggestion, dismissSuggestion } from "../weight/actions";

export function SuggestionCard({ kcal, protein, fromKcal, fromProtein, burnSource }: { kcal: number; protein: number; fromKcal: number; fromProtein: number; burnSource: "formula" | "whoop" }) {
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const answer = (send: () => Promise<{ ok: boolean; message?: string }>) => start(async () => {
    const r = await attempt(send);
    setProblem(r.ok ? null : (r.message ?? "Couldn't save. Try again."));
  });
  return (
    <section className="flex flex-col gap-1" data-testid="suggestion">
      <p className="font-serif text-xl">New suggested targets</p>
      <p className="text-sm tabular-nums">
        {kcal} kcal · {protein} g protein <span className="text-muted">(now {fromKcal} · {fromProtein} g)</span>
      </p>
      <p className="text-xs text-muted">Based on your 7-day average weight{burnSource === "whoop" ? " and WHOOP’s 14-day average burn" : ""}. Applies from today; past days keep their targets.</p>
      {problem && <p role="alert" className="text-sm text-warn">{problem}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => answer(dismissSuggestion)}>Dismiss</button>
        <button type="button" className="btn flex-1" disabled={pending} onClick={() => answer(acceptSuggestion)}>Accept <Arrow /></button>
      </div>
    </section>
  );
}
