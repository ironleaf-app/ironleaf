// The small slip of paper that opens at a working number: one at a time, over everything, in the window, shut by Escape or a
// press anywhere else. What is on it is in slips.tsx.

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { menuPlace } from '../../../../shared/menu-place';
import { minPopupTop } from '../../lib/windowButtons';

export interface SlipOf {
  /** The number it is about, or where the caret is. */
  at: HTMLElement | DOMRect;
  name: string;
  /** Whether what is done on it is written, or only tried. */
  writes: boolean;
  /** Its first box has the keys at once. */
  keys?: boolean;
  /** Lies over the number itself. */
  over?: boolean;
  onClose?(): void;
  /** Where the keys go when it is put away, if not to the number. */
  back?(): void;
}

let root: Root | null = null;
let box: HTMLElement | null = null;
let now: SlipOf | null = null;

export const slipOver = (): boolean => !!now;

function Sheet({ of, children }: { of: SlipOf; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slip = el.current!;
    const place = () => {
      const at = of.at instanceof HTMLElement ? of.at.getBoundingClientRect() : of.at;
      const size = { width: slip.offsetWidth, height: slip.offsetHeight };
      const { left, top } = of.over ? { left: at.left, top: at.top } : menuPlace(at, size, { width: window.innerWidth, height: window.innerHeight }, minPopupTop(), 8);
      slip.style.left = `${left}px`;
      slip.style.top = `${top}px`;
    };
    slip.showPopover();
    place();
    const grown = new ResizeObserver(place);
    grown.observe(slip);
    // It goes where its number goes, as a page scrolls or its sheet comes to the front, and closes once that is out of sight.
    const number = of.at instanceof HTMLElement ? of.at : null;
    let was = '';
    let next = 0;
    const follow = () => {
      if (number?.isConnected) {
        const r = number.getBoundingClientRect();
        const page = number.closest('.cm-scroller, .d-sheet')?.getBoundingClientRect();
        if (page && r.height && (r.bottom < page.top || r.top > page.bottom)) return closeSlip();
        const here = `${r.left} ${r.top}`;
        if (here !== was) place();
        was = here;
      }
      next = requestAnimationFrame(follow);
    };
    if (number) follow();
    if (of.keys) (slip.querySelector<HTMLElement>('[data-first]') ?? slip.querySelector<HTMLElement>('input, button'))?.focus({ preventScroll: true });
    return () => {
      grown.disconnect();
      cancelAnimationFrame(next);
    };
  }, [of]);
  return (
    <div
      ref={el}
      popover="manual"
      role="dialog"
      aria-label={of.name}
      className="x-sums-slip"
      data-over={of.over || undefined}
      data-writes={of.writes}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        closeSlip(true);
      }}
    >
      {children}
    </div>
  );
}

function outside(e: PointerEvent): void {
  const t = e.target as Element | null;
  if (t?.closest?.('.x-sums-slip, .d-menu') || (now?.at instanceof HTMLElement && now.at.contains(t))) return;
  closeSlip();
}

export function openSlip(of: SlipOf, children: ReactNode): void {
  if (now) closeSlip();
  box ??= document.body.appendChild(document.createElement('div'));
  root ??= createRoot(box);
  now = of;
  root.render(<Sheet key={performance.now()} of={of}>{children}</Sheet>);
  document.addEventListener('pointerdown', outside, true);
}
/** `back` gives the keys back to where they were. */
export function closeSlip(back = false): void {
  const was = now;
  if (!was) return;
  now = null;
  document.removeEventListener('pointerdown', outside, true);
  root?.render(null);
  was.onClose?.();
  if (!back) return;
  if (was.back) was.back();
  else if (was.at instanceof HTMLElement && was.at.isConnected) was.at.focus({ preventScroll: true });
}
