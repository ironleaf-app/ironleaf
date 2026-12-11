// SPDX-License-Identifier: AGPL-3.0-or-later
// Wraps sticky note text cleanly and steps down its display font size when needed so words never
// clip or vanish inside a sticky note.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const START_PX = 15;
const MIN_PX = 10;

export function StickyFit({ text, width, height, children }: { text: string; width: number; height: number; children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fitPx, setFitPx] = useState<number | null>(null);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const availH = outer.clientHeight;
    const availW = outer.clientWidth;
    if (availH <= 8 || availW <= 8) return;
    inner.style.setProperty('--wb-sticky-fs', `${START_PX}px`);
    if (inner.scrollHeight <= availH + 1 && inner.scrollWidth <= availW + 1) {
      setFitPx(null);
      return;
    }
    let next = START_PX;
    while (next > MIN_PX) {
      next = Math.max(MIN_PX, Math.round((next - 1) * 10) / 10);
      inner.style.setProperty('--wb-sticky-fs', `${next}px`);
      if (inner.scrollHeight <= availH + 1 && inner.scrollWidth <= availW + 1) break;
    }
    setFitPx(next < START_PX ? next : null);
  }, [text, width, height]);

  return (
    <div ref={outerRef} className="wb-sticky-fit">
      <div
        ref={innerRef}
        className="wb-sticky-fit-inner"
        style={fitPx !== null ? { ['--wb-sticky-fs' as string]: `${fitPx}px` } : undefined}
      >
        {children}
      </div>
    </div>
  );
}
