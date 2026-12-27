/** The app's one affordance for "this goes somewhere". Decorative: the text beside it is the label. */
export function Arrow({ back = false, className = "" }: { back?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 20 12" className={`inline-block h-[0.62em] w-[1.05em] shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={back ? "M19 6H1M6 1 1 6l5 5" : "M1 6h18M14 1l5 5-5 5"} />
    </svg>
  );
}
