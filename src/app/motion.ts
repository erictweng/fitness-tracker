/** House motion values. Everything here is skipped when the phone asks for reduced motion. */
export const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
export const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";

export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let swiped = -Infinity;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { swiped = performance.now(); });
/** iOS animates its own swipe back, so a second animation on top would play the change twice. */
export const justWentBack = () => performance.now() - swiped < 500;

/** A lifeless copy of what is on screen, to fade out while its replacement comes in. */
export function ghostOf(el: HTMLElement): HTMLElement {
  const g = el.cloneNode(true) as HTMLElement;
  g.querySelectorAll("dialog, nav[data-testid=tab-bar], .toast, .loading-pill, [data-ghost]").forEach((x) => x.remove());
  for (const x of [g, ...g.querySelectorAll<HTMLElement>("*")]) for (const a of ["id", "data-testid", "role", "name", "aria-label", "aria-live"]) x.removeAttribute(a);
  g.dataset.ghost = "";
  g.inert = true;
  g.setAttribute("aria-hidden", "true");
  g.style.opacity = getComputedStyle(el.querySelector(".day-data") ?? el).opacity; // may already be faded while loading
  g.style.pointerEvents = "none";
  g.style.margin = "0";
  return g;
}

/** Old out, new in, overlapping. `dir` 1 moves left (forward), -1 right (back), 0 only fades. The caller places the ghost. */
export function crossFade(ghost: HTMLElement, fresh: Element[], dir: number) {
  const x = (px: number) => (dir ? `translateX(${px * dir}px)` : "none");
  const out = ghost.animate([{ opacity: ghost.style.opacity, transform: "none" }, { opacity: 0, transform: x(-18) }], { duration: 100, easing: EASE_OUT, fill: "forwards" });
  out.finished.then(() => ghost.remove(), () => ghost.remove());
  for (const el of fresh) el.animate([{ opacity: 0, transform: x(22) }, { opacity: 1, transform: "none" }], { duration: dir ? 220 : 180, delay: 40, easing: EASE_OUT, fill: "backwards" });
}

/** Digits that changed roll to their new value; the rest hold still. `host` wraps the real text and is the overlay's box. */
export function rollDigits(host: HTMLElement, from: string, to: string, up: boolean, wait: number) {
  host.querySelector("[data-ghost]")?.remove();
  const text = host.firstElementChild!;
  const old = from.padStart(to.length, " ").slice(-to.length);
  const layer = document.createElement("span");
  layer.dataset.ghost = "";
  layer.setAttribute("aria-hidden", "true");
  layer.className = "roll";
  const moving: [HTMLElement, HTMLElement][] = [];
  [...to].forEach((c, i) => {
    const cell = document.createElement("span");
    if (c === "≥") cell.className = "mr-[0.06em] font-extrabold";
    if (c === old[i] || c === "≥") cell.textContent = c;
    else {
      const a = document.createElement("span"), b = document.createElement("span");
      cell.className = "roll-cell";
      a.textContent = c;
      b.textContent = old[i];
      cell.append(a, b);
      moving.push([a, b]);
    }
    layer.append(cell);
  });
  host.append(layer);
  const sign = up ? 1 : -1, total = wait + 260 + (moving.length - 1) * 30;
  moving.forEach(([a, b], i) => {
    const o: KeyframeAnimationOptions = { duration: 260, delay: wait + (moving.length - 1 - i) * 30, easing: EASE_OUT, fill: "both" };
    a.animate([{ transform: `translateY(${100 * sign}%)` }, { transform: "none" }], o);
    b.animate([{ transform: "none" }, { transform: `translateY(${-100 * sign}%)` }], o);
  });
  const hide = text.animate([{ opacity: 0 }, { opacity: 0 }], { duration: total });
  hide.finished.then(() => layer.remove(), () => layer.remove());
}
