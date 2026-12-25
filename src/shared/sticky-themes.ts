// Sorting a board's sticky notes into themes (src/main/sticky-themes.ts asks; the board draws them as frames). A sticky is
// known to the model by a number, never by its id, and one it forgets still lands somewhere.
import type { LeftOut } from './ai-jobs';

export interface Sticky {
  id: string;
  text: string;
}

export interface StickyTheme {
  theme: string;
  ids: string[];
}

export interface StickyThemes {
  /** None when it didn't work: `error` says why, in words for the person. */
  themes: StickyTheme[];
  error?: string;
  left?: LeftOut;
}

/** More than this at once is more than a board can be sorted into sensibly. */
export const STICKIES_MOST = 200;
/** Where the ones the model left out go. */
export const OTHER_THEME = 'Other ideas';

/** The stickies with something on them, one to a line. */
export const stickyLines = (stickies: readonly Sticky[]): string => stickies.map((s, i) => `${i + 1}. ${s.text.replace(/\s+/g, ' ').trim().slice(0, 400)}`).join('\n');

/** The model's answer as themes, each sticky in one of them; null when it sorted nothing. */
export function readThemes(reply: unknown, stickies: readonly Sticky[]): StickyTheme[] | null {
  const list = Array.isArray(reply) ? reply : (reply as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(list)) return null;
  const themes = new Map<string, StickyTheme>();
  const placed = new Set<number>();
  for (const item of list) {
    const x = (item && typeof item === 'object' ? item : {}) as { name?: unknown; notes?: unknown };
    const name = typeof x.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    const numbers = (Array.isArray(x.notes) ? x.notes : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= stickies.length && !placed.has(n));
    if (!name || !numbers.length) continue;
    const theme = themes.get(name.toLowerCase()) ?? { theme: name, ids: [] };
    for (const n of new Set(numbers)) {
      placed.add(n);
      theme.ids.push(stickies[n - 1].id);
    }
    themes.set(name.toLowerCase(), theme);
  }
  if (!themes.size) return null;
  const rest = stickies.filter((_, i) => !placed.has(i + 1)).map((s) => s.id);
  if (rest.length) {
    const other = themes.get(OTHER_THEME.toLowerCase()) ?? { theme: OTHER_THEME, ids: [] };
    themes.set(OTHER_THEME.toLowerCase(), { ...other, ids: [...other.ids, ...rest] });
  }
  return [...themes.values()];
}
