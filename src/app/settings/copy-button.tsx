"use client";

import { useEffect, useState } from "react";

/** Says how it went for a moment, in the same space. If the browser refuses, the text beside it can still be selected. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState<"Copied" | "Can't copy" | null>(null);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2000);
    return () => clearTimeout(t);
  }, [said]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid("Copied");
    } catch {
      setSaid("Can't copy");
    }
  }
  return (
    <button
      type="button"
      className="text-btn w-24 justify-end! pr-0!"
      aria-label={said ?? label}
      onClick={copy}
      data-testid="copy"
    >
      <span aria-live="polite">{said ?? "Copy"}</span>
    </button>
  );
}
