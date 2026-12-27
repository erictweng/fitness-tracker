type Result<T> = { data: T; error: { code?: string } | null };

/** The rows, or throw. A failed load must reach the error screen, never pass for an empty day. */
export function must<T>(r: Result<T>, what: string): T {
  if (r.error) throw new Error(`load ${what} failed: ${r.error.code || "no answer"}`);
  return r.data;
}
