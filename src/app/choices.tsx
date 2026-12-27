"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

/** A row of .choice options with one underline that slides to the current one. Without JavaScript each draws its own. */
export function Choices({ children, className = "", as: Tag = "div", ...rest }: ComponentProps<"div"> & { as?: "div" | "nav" }) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const place = () => {
    const on = box.current?.querySelector<HTMLElement>(".choice:is([aria-pressed=true], [aria-current])");
    if (!on || !line.current) return;
    const s = getComputedStyle(on), l = parseFloat(s.paddingLeft), text = document.createRange();
    text.selectNodeContents(on);
    const width = text.getBoundingClientRect().width;
    line.current.style.transform = `translate(${on.offsetLeft + l}px, ${on.offsetTop + on.offsetHeight / 2 + 13}px) scaleX(${width / 100})`;
    if (!box.current!.dataset.line) {
      void line.current.offsetWidth; // first placement: no slide
      box.current!.dataset.line = "on";
    }
  };
  useLayoutEffect(place);
  useLayoutEffect(() => {
    const o = new ResizeObserver(place);
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  return (
    <Tag ref={box} className={`relative ${className}`} {...rest}>
      {children}
      <span ref={line} className="choice-line" aria-hidden />
    </Tag>
  );
}
