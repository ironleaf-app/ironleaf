// Words are never cut off with dots. Where only so many lines have room, the rest shows when the pointer rests on them.

/** What is drawn or written into, where a name of its own would only be in the way. */
const NOT_WORDS = '[contenteditable], .cm-editor, svg, canvas, input, textarea, select, iframe, [title], [aria-label]';
/** More than this isn't a name or a line with its end missing: it is a page that scrolls. */
const MOST = 900;

const runsPast = (el: HTMLElement): boolean => {
  const { overflowX, overflowY } = getComputedStyle(el);
  const hides = (v: string) => v === 'hidden' || v === 'clip';
  return (hides(overflowX) && el.scrollWidth > el.clientWidth + 1) || (hides(overflowY) && el.scrollHeight > el.clientHeight + 2);
};

/** Shows the whole of any words that run past their room, while the pointer is on them. */
export function showWhole(): () => void {
  let on: HTMLElement | null = null;
  const off = () => {
    on?.removeAttribute('title');
    on = null;
  };
  const over = (e: PointerEvent) => {
    const at = e.target instanceof HTMLElement ? e.target : null;
    if (on && at && on.contains(at)) return;
    off();
    if (!at || at.closest(NOT_WORDS)) return;
    // The words themselves, or the line they are part of.
    for (let el: HTMLElement | null = at, up = 0; el && up < 3; el = el.parentElement, up++) {
      if (el.clientHeight > 260 || !runsPast(el)) continue;
      const words = el.textContent?.trim() ?? '';
      if (words && words.length <= MOST) (on = el).title = words;
      return;
    }
  };
  document.addEventListener('pointerover', over);
  return () => {
    off();
    document.removeEventListener('pointerover', over);
  };
}
