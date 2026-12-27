import { startTransition, type FormEvent } from "react";

/**
 * Submit a form to a server action and leave the fields as they are. With `<form action>`, React resets
 * the form afterwards and dropdowns jump back to the choice they had when the page loaded, even though
 * the new one was saved, so a second Save would store the old choice again.
 * Give the form its `action` too: it takes over if Save is pressed before the page has finished starting up.
 */
export function keepFields(action: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    startTransition(() => action(form));
  };
}
