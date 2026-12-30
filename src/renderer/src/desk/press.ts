// A double click is one press. What its first press opens can put something else under the pointer: a list that made room
// for the page it opened, a menu that came up there, a row that closed up. Its second press isn't meant for that.

/** How soon and how near a second press is still part of a double click, as Windows has it. */
const SOON = 500;
const NEAR = 8;
const PRESSED = 'button, a, summary, label, [role="button"], [role="checkbox"], [role="menuitem"], [role="option"], [role="radio"], [role="tab"]';

export interface Press {
  /** What was pressed, or null where it was nothing that does anything. */
  on: unknown;
  /** What that is called, and the row it is in: two rows' "Put back" aren't one thing, and a button drawn again is. */
  said: string;
  x: number;
  y: number;
  when: number;
}

/** Whether `next` is the second press of a double click that began on something else. One on bare paper counts: it would
 *  bring its page in front of the one just opened. */
export const strays = (was: Press | null, next: Press): boolean =>
  !!was?.on && next.on !== was.on && next.said !== was.said && next.when - was.when < SOON && Math.hypot(next.x - was.x, next.y - was.y) < NEAR;

const saidOf = (el: Element): string => {
  const row = el.closest<HTMLElement>('[data-key], [data-id]');
  return `${row?.dataset.key ?? row?.dataset.id ?? ''}|${(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 200)}`;
};

/** Keeps the second press of a double click from whatever the first one put in its way. */
export function onePress(): () => void {
  let was: Press | null = null;
  let stray = false;
  const heard = new AbortController();
  const hear = (e: MouseEvent) => {
    if (e.button !== 0) {
      // A press of another button in between: what comes next is a press of its own.
      if (e.type === 'pointerdown') was = null;
      return;
    }
    if (e.type === 'pointerdown') {
      const on = e.target instanceof Element ? e.target.closest(PRESSED) : null;
      const now = { on, said: on ? saidOf(on) : '', x: e.clientX, y: e.clientY, when: e.timeStamp };
      stray = strays(was, now);
      if (!stray) was = now;
    }
    // A press by the keys comes with no count, and is always meant.
    if (!stray || (e.type === 'click' && !e.detail)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const) window.addEventListener(type, hear, { capture: true, signal: heard.signal });
  return () => heard.abort();
}
