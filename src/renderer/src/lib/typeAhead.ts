// What is typed between asking for a new page and that page having the keys. Without this it goes into whatever was open
// before. An unseen box takes it, and hands it to the first place on the new page that can be written in.

import { EditorView } from '@codemirror/view';

let box: HTMLTextAreaElement | null = null;
/** Who has the keys if nothing on the new page takes words: what asked for them last, else what had them before. */
let home: Element | null = null;
let clock: number | undefined;
let turns = 0;

const writes = (el: Element | null): el is HTMLElement =>
  (el instanceof HTMLTextAreaElement && !el.readOnly) ||
  (el instanceof HTMLInputElement && !el.readOnly && /^(text|search)$/.test(el.type)) ||
  (el instanceof HTMLElement && el.isContentEditable);

/** From here, what is typed waits for the page. */
export function holdKeys(words = ''): void {
  if (box) return;
  home = document.activeElement;
  turns = 0;
  box = Object.assign(document.createElement('textarea'), { className: 'd-ahead', tabIndex: -1, value: words });
  box.setAttribute('aria-label', 'The new page');
  // Asked a moment later: whoever takes the keys may still be choosing what is marked in it.
  box.addEventListener('blur', () => queueMicrotask(moved));
  document.body.append(box);
  box.focus({ preventScroll: true });
}

/** The page is on its way: the first place on it that takes words gets them. A page with no such place is given a moment. */
export function handOver(ms = 1500): void {
  window.clearTimeout(clock);
  clock = window.setTimeout(() => {
    if (!box) return;
    const to = box.value ? [...document.querySelectorAll('[data-front] .n-title, [data-front] .cm-content')].find(writes) : undefined;
    if (to) to.focus();
    else letGo();
  }, ms);
}

/** No page came, or none that takes words. */
export function letGo(): void {
  const to = home;
  drop();
  if (to instanceof HTMLElement && to.isConnected) to.focus({ preventScroll: true });
}

function drop(): string {
  window.clearTimeout(clock);
  const words = box?.value ?? '';
  const old = box;
  box = null;
  home = null;
  old?.remove();
  return words;
}

function moved(): void {
  const to = document.activeElement;
  if (!box || to === box) return;
  if (writes(to)) return give(to, drop());
  if (to && to !== document.body) home = to;
  if (turns++ < 8) box.focus({ preventScroll: true });
  else drop();
}

function give(to: HTMLElement, words: string): void {
  if (!words) return;
  const view = EditorView.findFromDOM(to);
  if (view) return view.dispatch(view.state.replaceSelection(words), { userEvent: 'input.type', scrollIntoView: true });
  const end = words.indexOf('\n');
  document.execCommand('insertText', false, end < 0 ? words : words.slice(0, end));
  if (end < 0) return;
  // Enter after a name goes on to the words under it, so what was typed after it is theirs.
  to.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const next = document.activeElement;
  const rest = words.slice(end + 1);
  if (next !== to && writes(next)) return give(next, rest);
  holdKeys(rest);
  handOver();
}
