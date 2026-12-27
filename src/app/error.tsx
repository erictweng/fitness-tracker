"use client";

/** Any screen that couldn't load. Says so plainly, so it can't be mistaken for a day with nothing logged. */
export default function LoadError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="page justify-center" role="alert" data-testid="load-error">
      <h1 className="text-3xl">Couldn&apos;t load this</h1>
      <p className="text-muted">This is a loading problem, not an empty day. Nothing you logged was changed.</p>
      <button type="button" className="btn self-start" onClick={() => retry()}>Try again</button>
    </main>
  );
}
