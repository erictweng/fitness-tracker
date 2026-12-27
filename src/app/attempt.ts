import { unstable_rethrow } from "next/navigation";

type Refusal = { ok: false; message: string; errors?: Record<string, string> };

const NO_ANSWER = "That didn't go through. Check your connection and try again.";

/**
 * Run a save and always get an answer. With no signal a server action throws, and a throw inside a
 * transition swaps the whole screen for the error page, along with whatever was typed. Redirects
 * (signed out, account deleted) are throws too and still go through.
 */
export async function attempt<T>(save: () => Promise<T>, noAnswer = NO_ANSWER): Promise<T | Refusal> {
  try {
    return await save();
  } catch (e) {
    unstable_rethrow(e);
    return { ok: false, message: noAnswer };
  }
}

/** `attempt` for useActionState. */
export function attemptForm<S>(action: (before: S, form: FormData) => Promise<S>) {
  return (before: S, form: FormData): Promise<S | Refusal> => attempt(() => action(before, form));
}
