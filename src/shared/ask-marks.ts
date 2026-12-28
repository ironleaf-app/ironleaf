// The numbers in an answer ("[^2]"): each stands after what it proves and points at the line it came from. They are
// written the way Markdown writes a footnote, so an answer kept as a note reads the same in any other app.

import type { ChatSource } from './types';

const MARK = /[ \t]*\[\^\d{1,3}\]/g;
const numberIn = (mark: string): number => Number(/\d+/.exec(mark)![0]);

/** An answer's words with its numbers taken out. */
export const withoutMarks = (text: string): string => text.replace(MARK, '');

/** An answer still being written, less a number that has only half arrived. */
export const wholeMarks = (text: string): string => text.replace(/[ \t]*\[(?:\^\d{0,3})?$/, '');

/** An answer as words of the person's own: its numbers as footnotes that link to the place each fact came from. `after`
 *  is the highest footnote already in the note it goes into. */
export function withFootnotes(text: string, sources: readonly ChatSource[], after = 0): string {
  const cited = sources.filter((s) => s.n && text.includes(`[^${s.n}]`));
  if (!cited.length) return withoutMarks(text).trimEnd();
  const known = new Set(cited.map((s) => s.n!));
  const body = text.replace(MARK, (m) => (known.has(numberIn(m)) ? `[^${numberIn(m) + after}]` : '')).trimEnd();
  const target = (s: ChatSource) => `${s.path.replace(/\.md$/i, '')}${s.section ? `#${s.section.replace(/[[\]|#^]/g, ' ').trim()}` : ''}`;
  return `${body}\n\n${cited.map((s) => `[^${s.n! + after}]: [[${target(s)}|${s.title}]]${s.quote ? `: “${s.quote}”` : ''}`).join('\n')}`;
}

/** The highest footnote number a note uses. */
export const lastFootnote = (note: string): number => Math.max(0, ...[...note.matchAll(/\[\^(\d{1,3})\]/g)].map((m) => Number(m[1])));
