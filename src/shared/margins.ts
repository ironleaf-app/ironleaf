// Notes in the margin: said beside a line, never in the words. One is kept as a thread of the note's comments with
// `margin` set (shared/comments.ts), so it follows its line through every change, moves with its note, and is in no
// export, no share and no other app's reading of the file.

import type { CommentThread } from './comments';

export interface MarginOf { path: string; id: string; about: string; words: string; at: string; start: number }

export const isMargin = (t: Pick<CommentThread, 'margin'>): boolean => t.margin === true;
export const marginWords = (t: CommentThread): string => t.messages[0]?.text ?? '';

/** A note's margins, in the order their lines come. */
export function marginsIn(path: string, threads: readonly CommentThread[]): MarginOf[] {
  return threads
    .filter((t) => isMargin(t) && marginWords(t).trim())
    .map((t) => ({ path, id: t.id, about: t.anchor.quote, words: marginWords(t), at: t.messages[0].at, start: t.anchor.start }))
    .toSorted((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

export interface MarginPage { path: string; title: string; latest: string; all: MarginOf[] }
/** Every margin, by the note it is in: the note written beside last comes first. */
export function byPage(all: readonly MarginOf[], titleOf: (path: string) => string): MarginPage[] {
  const by = new Map<string, MarginOf[]>();
  for (const m of all) by.set(m.path, [...(by.get(m.path) ?? []), m]);
  return [...by]
    .map(([path, list]) => ({ path, title: titleOf(path), latest: list.map((m) => m.at).toSorted().at(-1)!, all: list }))
    .toSorted((a, b) => b.latest.localeCompare(a.latest) || a.path.localeCompare(b.path));
}

/** All of them in words, for a note of their own: each page named, then what was written beside which line. */
export function marginNote(pages: readonly MarginPage[], link: (p: MarginPage) => string, plain: (s: string) => string): string {
  const one = (m: MarginOf) => {
    const [first, ...rest] = m.words.trim().split('\n');
    const about = plain(m.about).split('\n')[0].trim();
    return [`- ${first}`, ...rest.map((l) => (l.trim() ? `  ${l}` : '')), ...(about ? [`  - Beside: ${about}`] : [])].join('\n');
  };
  return pages.map((p) => `## ${link(p)}\n\n${p.all.map(one).join('\n')}`).join('\n\n');
}
