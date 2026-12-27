"use client";

import { Component, createRef, type ReactNode } from "react";
import { crossFade, ghostOf, justWentBack, reduced } from "./motion";

type Dir = (from: string, to: string) => 1 | -1 | 0 | null;
const byOrder: Dir = (from, to) => (to > from ? 1 : -1);

type Props = { k: string; dir?: Dir; className?: string; outer?: string; children: ReactNode };

/**
 * Slides its content over when `k` (a date, or a page) changes: a later day comes from the right, an earlier
 * one from the left. `dir` decides otherwise: 0 only fades, null changes at once. A class, because React only offers "just before the change" (getSnapshotBeforeUpdate) there.
 */
export class Slide extends Component<Props> {
  private el = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(prev: Props): HTMLElement | null {
    return prev.k === this.props.k || !this.el.current || reduced() || justWentBack() ? null : ghostOf(this.el.current);
  }

  componentDidUpdate(prev: Props, _: unknown, ghost: HTMLElement | null) {
    const el = this.el.current;
    const dir = (this.props.dir ?? byOrder)(prev.k, this.props.k);
    if (!ghost || !el || dir === null) return;
    el.parentElement!.querySelectorAll(":scope > [data-ghost]").forEach((g) => g.remove()); // quick taps: only the latest matters
    ghost.style.position = "absolute";
    ghost.style.inset = "0";
    el.after(ghost);
    crossFade(ghost, [el], dir);
  }

  render() {
    const { className = "", outer = "", children } = this.props;
    return <div className={`relative ${outer}`}><div ref={this.el} className={className}>{children}</div></div>;
  }
}
