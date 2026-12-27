"use client";

import { Component, createRef, type ReactNode } from "react";
import { crossFade, ghostOf, reduced } from "./motion";

type Props = { k: string; fade?: boolean; className?: string; outer?: string; children: ReactNode };

/**
 * Slides its content over when `k` (a date) changes: a later day comes from the right, an earlier one
 * from the left. A class, because React only offers "just before the change" (getSnapshotBeforeUpdate) there.
 */
export class Slide extends Component<Props> {
  private el = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(prev: Props): HTMLElement | null {
    return prev.k === this.props.k || !this.el.current || reduced() ? null : ghostOf(this.el.current);
  }

  componentDidUpdate(prev: Props, _: unknown, ghost: HTMLElement | null) {
    const el = this.el.current;
    if (!ghost || !el) return;
    el.parentElement!.querySelectorAll(":scope > [data-ghost]").forEach((g) => g.remove()); // quick taps: only the latest matters
    ghost.style.position = "absolute";
    ghost.style.inset = "0";
    el.after(ghost);
    crossFade(ghost, [el], this.props.fade ? 0 : this.props.k > prev.k ? 1 : -1);
  }

  render() {
    const { className = "", outer = "", children } = this.props;
    return <div className={`relative ${outer}`}><div ref={this.el} className={className}>{children}</div></div>;
  }
}
