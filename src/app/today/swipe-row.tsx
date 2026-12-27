"use client";

import { useRef, useState, type ReactNode } from "react";

const COMMIT_PX = 90;

/** A list row a finger can swipe left on. Never the only way: the same action is inside the row. */
export function SwipeRow({ children, onSwipeLeft }: { children: ReactNode; onSwipeLeft: () => void }) {
  const startX = useRef<number | null>(null);
  const [drag, setDrag] = useState<{ active: boolean; dx: number }>({ active: false, dx: 0 });
  const end = (commit: boolean) => {
    if (commit && drag.dx < -COMMIT_PX) onSwipeLeft();
    startX.current = null;
    setDrag({ active: false, dx: 0 });
  };
  return (
    <li
      className="touch-pan-y"
      style={{ transform: `translateX(${Math.min(0, drag.dx)}px)`, transition: drag.active ? "none" : "transform 150ms" }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        startX.current = e.clientX;
        setDrag({ active: true, dx: 0 });
      }}
      onPointerMove={(e) => { if (startX.current !== null) setDrag({ active: true, dx: e.clientX - startX.current }); }}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
    >
      {children}
    </li>
  );
}
