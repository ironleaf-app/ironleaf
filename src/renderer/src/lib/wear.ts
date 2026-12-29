// Dresses a window in a look: what src/shared/looks.ts works out, put on the page over the house look (desk/css/tokens.css).
// Everything drawn by the stylesheet follows by itself. What is drawn on a canvas watches html[data-look] (onWorn).

import { HOUSE, lookTokens, partsOf, type LookPrefs } from '../../../shared/looks';

export interface Outfit {
  look: LookPrefs;
  dark: boolean;
  /** Fonts of the person's own, by name, over the look's letters. */
  fonts?: { head?: string; prose?: string; mono?: string };
}
const PLAIN: Outfit = { look: { look: HOUSE, lookChanges: {}, looks: [] }, dark: false };
const BEHIND = { head: "'Besley', Rockwell, Georgia, serif", prose: "'Source Serif', Georgia, serif", mono: "'iA Mono', Consolas, monospace" };

let on: Outfit = PLAIN;
let names: string[] = [];

export function wear(next: Outfit, root = document.documentElement): void {
  on = next;
  const tokens: Record<string, string> = { ...lookTokens(next.look, next.dark) };
  for (const voice of ['head', 'prose', 'mono'] as const) {
    const font = next.fonts?.[voice];
    if (font) tokens[`--${voice}`] = `"${font}", ${tokens[`--${voice}`] ?? BEHIND[voice]}`;
  }
  for (const name of names) if (!(name in tokens)) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
  names = Object.keys(tokens);
  const theme = next.dark ? 'dark' : 'light';
  // Short, and another for any other outfit: only there to be watched.
  const said = [...Object.values(tokens).join()].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36);
  if (root.dataset.theme === theme && root.dataset.look === said) return;
  root.dataset.theme = theme;
  root.dataset.look = said;
}

/** A look drawn on squares: its figures are lines, the way a drawing is. */
export const drawnInLines = (): boolean => ['graph', 'grid', 'cross', 'iso'].includes(partsOf(on.look).cover);

/** The house look by day, for as long as something takes to be printed in it. */
export async function inHouseInk<T>(work: () => Promise<T>): Promise<T> {
  const was = on;
  wear(PLAIN);
  try {
    return await work();
  } finally {
    // Unless another was chosen meanwhile.
    if (on === PLAIN) wear(was);
  }
}

/** The colours of a page have changed, though the window's haven't: what is drawn by hand is told as if they had. */
export function wornAgain(root = document.documentElement): void {
  if (root.dataset.look) root.dataset.look = `${root.dataset.look}`;
}

/** Told whenever the colours or the letters change. Returns how to stop. */
export function onWorn(then: () => void): () => void {
  const watch = new MutationObserver(then);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look'] });
  return () => watch.disconnect();
}
