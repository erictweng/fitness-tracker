"use client";

/** Desktop keyboards: the menu is first on screen but last in the page, so the first Tab offers a way there. */
export function SkipToMenu() {
  return <button type="button" className="skip" onClick={() => document.querySelector<HTMLElement>(".menu-add")?.focus()}>Go to menu</button>;
}
