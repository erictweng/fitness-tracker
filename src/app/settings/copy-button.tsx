"use client";

import { useEffect, useState } from "react";

/** Says Copied for a moment, in the same space. If the browser refuses, the text beside it can still be selected. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className="text-btn w-20 justify-end! pr-0!"
      aria-label={copied ? "Copied" : label}
      onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}
      data-testid="copy"
    >
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}
