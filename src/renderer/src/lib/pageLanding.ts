// Where the keyboard lands when a page opens (3.1 polish 3, 10 Dec 2026). Opening Highlights, the Reading list, the
// Scanner, the Graph (or any page) from the side bar, the palette or a tab left focus nowhere, so the next Tab started
// over in the side bar. Every page now puts focus on its main heading (the h1 PageHead draws), or its first control
// when it has no heading, once it has drawn. Notes, canvases and drawings keep their own rules (the editor's caret).
// Focus is only taken from places that are done with it: nothing (the body), the side bar or contents, the sheet that was
// in front before this one, or the palette and menu that just closed. A person already in the page or a dialog keeps
// their place.

/** Tab kinds whose views decide focus themselves. */
export const OWN_FOCUS = new Set(['note', 'canvas', 'drawing', 'find']);

const CONTROLS = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex="0"]';

function shown(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/**
 * The page's landing spot: an element marked for it, else its first heading, else its first control in the page.
 * The sheet's own head (.d-head: More, Ask about this pack) is chrome, never the page: while a lazy page is
 * still drawing, its header's buttons were the only controls there and took the keyboard before the heading came
 * (10 Dec 2026, tests/a2-vault-rest.test.mjs). So the bar is skipped and the landing waits for the page itself.
 */
export function landingTarget(root: ParentNode): HTMLElement | null {
  const marked = root.querySelector<HTMLElement>('[data-page-landing]');
  if (marked && shown(marked)) return marked;
  const heading = [...root.querySelectorAll<HTMLElement>('h1')].find(shown);
  if (heading) return heading;
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)].find((el) => !el.closest('.d-head') && shown(el)) ?? null;
}

/** What to do with the element that has focus now: take it ('land'), wait for it to leave ('wait'), or leave it ('stay'). */
export function landingVerdict(active: Element | null, root: Element): 'land' | 'wait' | 'stay' {
  if (!active || active === active.ownerDocument?.body || active === active.ownerDocument?.documentElement) return 'land';
  if (root.contains(active)) return 'stay';
  if (active.closest('.d-contents, .d-sheet, .d-ahead')) return 'land';
  // The palette or a menu still closing: its focus is about to drop to the body.
  if (active.closest('.picker-overlay, .menu, [role="menu"]')) return 'wait';
  return 'stay';
}

// Whether the person's last press was a key (3.1, 10 Dec 2026). The landed heading's ring is for keyboard travel; the
// browser also drew it when nothing had been pressed yet, so the first page at start-up opened with its title boxed.
let keyboardLast = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => void (keyboardLast = true), true);
  document.addEventListener('pointerdown', () => void (keyboardLast = false), true);
}

/** Marks a landed heading as quiet (no ring) unless a key brought the person here; the mark goes when focus leaves. */
function markQuiet(target: HTMLElement): void {
  if (keyboardLast || target.matches(CONTROLS)) return;
  target.setAttribute('data-quiet-focus', '');
  // Only a real move takes the mark (3.1.2): switching to another window blurs the heading too while it keeps focus,
  // and coming back drew the ring round the title, a box after mouse travel.
  const onBlur = (): void => {
    const doc = target.ownerDocument;
    if (doc.activeElement === target && !doc.hasFocus()) target.addEventListener('blur', onBlur, { once: true });
    else target.removeAttribute('data-quiet-focus');
  };
  target.addEventListener('blur', onBlur, { once: true });
}

/**
 * Lands focus in `root` once its page has drawn (pages load lazily and fill in later), for up to `ms`. Returns a stop
 * function; it also stops on the person's own key or pointer press.
 */
export function landFocus(root: HTMLElement, ms = 15_000): () => void {
  const doc = root.ownerDocument;
  const start = Date.now();
  let stopped = false;
  let timer = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    doc.removeEventListener('pointerdown', stop, true);
    doc.removeEventListener('keydown', stop, true);
  };
  const tick = () => {
    if (stopped) return;
    const verdict = landingVerdict(doc.activeElement, root);
    if (verdict === 'stay') return stop();
    const target = verdict === 'land' ? landingTarget(root) : null;
    if (target) {
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      markQuiet(target);
      target.focus({ preventScroll: true });
      return stop();
    }
    if (Date.now() - start > ms) return stop();
    timer = window.setTimeout(tick, 60);
  };
  // A key or click of the person's own after the page opened is theirs to follow.
  window.setTimeout(() => {
    if (stopped) return;
    doc.addEventListener('pointerdown', stop, true);
    doc.addEventListener('keydown', stop, true);
  }, 0);
  timer = window.setTimeout(tick, 0);
  return stop;
}
