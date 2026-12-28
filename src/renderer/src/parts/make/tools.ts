// The small buttons of this part where React isn't: in the page being written, and laid into a page being read.

import { iconMarkup, type IconName } from '../../components/Icon';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className: cls, textContent: text });

export function button(words: string, kind: string, run: () => void): HTMLButtonElement {
  const b = el('button', 'd-btn', words);
  b.type = 'button';
  if (kind) b.dataset.kind = kind;
  b.addEventListener('click', run);
  return b;
}
export function tool(icon: IconName, name: string, run: (at: HTMLElement) => void): HTMLButtonElement {
  const b = el('button', 'd-tool');
  b.type = 'button';
  b.title = name;
  b.setAttribute('aria-label', name);
  b.innerHTML = iconMarkup(icon, 15);
  // The caret stays where it is.
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', () => run(b));
  return b;
}
