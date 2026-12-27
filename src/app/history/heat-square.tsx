import type { HeatLevel } from "@/lib/domain/heatmap";

export function heatFill(level: HeatLevel): string {
  if (level === "over") return "var(--warn)";
  if (level === "plain") return "var(--muted)";
  if (level === 0) return "var(--border)";
  return `color-mix(in srgb, var(--accent) ${[28, 50, 74, 100][level - 1]}%, var(--surface))`;
}

/** The dot marks "over", so it doesn't depend on telling orange from green. */
export function OverDot() {
  return <span className="block size-[36%] rounded-full bg-bg" aria-hidden />;
}
