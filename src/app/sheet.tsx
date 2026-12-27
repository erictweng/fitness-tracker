"use client";

import { Arrow } from "./arrow";
import { Component, createRef, useImperativeHandle, useLayoutEffect, useRef, type PointerEvent, type ReactNode, type Ref } from "react";
import { crossFade, EASE_IN_OUT, ghostOf, reduced } from "./motion";

export type SheetHandle = { close: () => void };

const EXIT_MS = 200;
const DISMISS_PX = 90;

/**
 * Bottom sheet on a native modal <dialog>: focus stays inside, the page behind is inert, and focus
 * returns to the trigger. Closes with ✕, Escape, a tap outside or a swipe down on the header.
 * On a desktop it opens in the middle of the window and there is nothing to swipe.
 * `ref.current.close()` plays the same exit after a save. Put `data-autofocus` on the first field to focus.
 * When one step leads to another, keep the same Sheet and change `view`: the contents swap in place.
 */
export function Sheet({ title, view = "", onClose, onBack, children, ref }: { title: string; view?: string; onClose: () => void; onBack?: () => void; children: ReactNode; ref?: Ref<SheetHandle> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const outside = useRef(false);

  useLayoutEffect(() => {
    const d = dialog.current!;
    if (!d.open) d.showModal();
    (d.querySelector<HTMLElement>("[data-autofocus]") ?? d).focus();
    return () => d.close(); // gives focus back to whatever opened the sheet
  }, []);

  const opened = useRef(view);
  useLayoutEffect(() => {
    if (opened.current === view) return;
    opened.current = view;
    const d = dialog.current!;
    (d.querySelector<HTMLElement>("[data-autofocus]") ?? d).focus({ preventScroll: true });
  }, [view]);

  function close() {
    if (closing.current) return;
    closing.current = true;
    const d = dialog.current;
    if (!d) return onClose();
    d.dataset.closing = "";
    d.style.transition = `transform ${EXIT_MS}ms var(--ease-in), opacity ${EXIT_MS}ms var(--ease-in)`;
    d.style.transform = "var(--sheet-away)";
    setTimeout(onClose, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : EXIT_MS);
  }
  useImperativeHandle(ref, () => ({ close }));

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if ((e.target as Element).closest("button") || matchMedia("(min-width: 64rem)").matches) return;
    drag.current = { y: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent) {
    if (!drag.current || closing.current) return;
    const raw = e.clientY - drag.current.y;
    drag.current.dy = raw;
    dialog.current!.style.transition = "none";
    dialog.current!.style.transform = `translateY(${raw < 0 ? raw * 0.2 : raw}px)`;
  }
  function endDrag(commit: boolean) {
    const dy = drag.current?.dy ?? 0;
    drag.current = null;
    if (closing.current || dy === 0) return;
    if (commit && dy > DISMISS_PX) return close();
    dialog.current!.style.transition = "transform 200ms var(--ease-out)";
    dialog.current!.style.transform = "";
  }

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      tabIndex={-1}
      className="sheet"
      onCancel={(e) => { e.preventDefault(); close(); }}
      // Only a press that starts and ends outside closes it: selecting text and letting go past the edge must not lose what was typed.
      onPointerDown={(e) => { outside.current = e.target === e.currentTarget; }}
      onPointerUp={(e) => { if (e.target !== e.currentTarget) outside.current = false; }}
      onClick={(e) => { if (outside.current && e.target === e.currentTarget) close(); }}
    >
      <Step view={view} back={!!onBack}>
      <header
        className="shrink-0 cursor-grab touch-none px-5 pt-2 active:cursor-grabbing lg:cursor-auto lg:pt-3"
        data-testid="sheet-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => endDrag(true)}
        onPointerCancel={() => endDrag(false)}
      >
        <span className="mx-auto block h-1 w-9 rounded-full bg-muted/50 lg:hidden" aria-hidden />
        <div className="flex min-h-12 items-center justify-between">
          <div className="flex min-w-0 items-center">
            {onBack && <button type="button" className="icon-btn -ml-3 text-lg text-muted" onClick={onBack} aria-label="Back"><Arrow back /></button>}
            <h2 className="truncate text-2xl">{title}</h2>
          </div>
          <button type="button" className="icon-btn -mr-3 text-muted" onClick={close} aria-label="Close">✕</button>
        </div>
      </header>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </Step>
    </dialog>
  );
}

type StepProps = { view: string; back: boolean; children: ReactNode };

/** Old contents out, new contents in, while the sheet grows or shrinks to fit. */
class Step extends Component<StepProps> {
  private el = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(prev: StepProps) {
    const el = this.el.current;
    if (prev.view === this.props.view || !el || reduced()) return null;
    return { ghost: ghostOf(el), height: el.parentElement!.offsetHeight, inner: el.offsetHeight };
  }

  componentDidUpdate(_: StepProps, __: unknown, was: { ghost: HTMLElement; height: number; inner: number } | null) {
    const el = this.el.current;
    if (!was || !el) return;
    const dialog = el.parentElement!;
    dialog.querySelectorAll(":scope > [data-ghost]").forEach((g) => g.remove());
    Object.assign(was.ghost.style, { position: "absolute", inset: "0 0 auto", height: `${was.inner}px` });
    dialog.append(was.ghost);
    crossFade(was.ghost, [el], this.props.back ? 1 : -1);
    dialog.animate([{ height: `${was.height}px` }, { height: `${dialog.offsetHeight}px` }], { duration: 240, easing: EASE_IN_OUT });
  }

  render() {
    return <div ref={this.el} className="flex min-h-0 flex-1 flex-col">{this.props.children}</div>;
  }
}
