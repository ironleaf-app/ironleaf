// SPDX-License-Identifier: AGPL-3.0-or-later
// A page has a front, for others, and a back, for whoever wrote it: doubts, prices, what they said. The back is the end of
// the same file, from its own heading on. Every way a page leaves goes through `frontOf`, so only the front is ever sent.
// When in doubt a line is on the back: a front with a line too few is put right, a back that was sent is not. Pure;
// tests/page-back.test.mjs.

export const BACK_NAME = 'Back of the page';
const NAMED = /^back of the page$/;
const FENCE = /^[ \t]*(?:(?:>[ \t]*)*)(`{3,}|~{3,})(.*)$/;
/** A heading's words without the marks somebody may have put round them. */
const bare = (s: string): string => s.replace(/[*_`~=\u200b\u00a0]/g, ' ').replace(/[\s:.]+$/, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Where the back begins (its heading's first letter), or null when the page has none. */
export function backAt(text: string): number | null {
  // Most pages have none, at the cost of one look.
  if (!/back[\s*_~=`\u00a0\u200b]+of[\s*_~=`\u00a0\u200b]+the[\s*_~=`\u00a0\u200b]+page/i.test(text)) return null;
  const lines = text.split('\n');
  let at = 0;
  let fence: { mark: string; found: number | null } | null = null;
  const front = /^\uFEFF?---[ \t]*\r?$/.test(lines[0]) ? lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)[ \t]*\r?$/.test(l)) : -1;
  for (const [i, raw] of lines.entries()) {
    const l = raw.replace(/\r$/, '');
    if (i > front) {
      const f = FENCE.exec(l);
      if (fence) {
        if (f && f[1][0] === fence.mark[0] && f[1].length >= fence.mark.length && !f[2].trim()) fence = null;
      } else if (f && !(f[1][0] === '`' && f[2].includes('`'))) fence = { mark: f[1], found: null };
      const head = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(l)?.[1] ?? (/^ {0,3}(?:=+|-+)[ \t]*$/.test((lines[i + 1] ?? '').replace(/\r$/, '')) ? l : null);
      if (head !== null && NAMED.test(bare(head))) {
        if (!fence) return at;
        fence.found ??= at;
      }
    }
    at += raw.length + 1;
  }
  // Inside code that never ends the words after it are a page's own, whatever they are drawn as.
  return fence?.found ?? null;
}

/** The page as others may have it: without its back. A page with none comes back as it is. */
export function frontOf(text: string): string {
  const at = backAt(text);
  return at === null ? text : text.slice(0, at).trimEnd() + (text.slice(0, at).trim() ? '\n' : '');
}
/** What is written on the back, without its heading; null when there is none. */
export function backOf(text: string): string | null {
  const at = backAt(text);
  if (at === null) return null;
  const rest = text.slice(at).split('\n');
  const setext = !/^ {0,3}#/.test(rest[0]);
  return rest.slice(setext ? 2 : 1).join('\n').trim();
}
/** The page with these words on its back; with none, without a back. The front is never touched. */
export const putBack = (text: string, words: string): string => bothSides(frontOf(text), asTail(words, text.includes('\r\n') ? '\r\n' : '\n'));
/** A page as the file holds it, taken apart: its front, and its back just as it is written, heading and all ('' for none). */
export function halves(whole: string): { front: string; tail: string } {
  const at = backAt(whole);
  return at === null ? { front: whole, tail: '' } : { front: frontOf(whole), tail: whole.slice(at) };
}
/** The two put together again. A page whose front and back are as they were read is not written, so its spacing is kept. */
export function bothSides(front: string, tail: string): string {
  if (!tail) return front;
  const end = /\r\n/.test(tail) || /\r\n/.test(front) ? '\r\n' : '\n';
  const own = front.trimEnd();
  return `${own}${own ? end + end : ''}${tail}`;
}
/** Words as the back of a page, heading and all; '' for none. */
export const asTail = (words: string, end = '\n'): string => {
  const said = words.replace(/\r\n?/g, '\n').trim();
  return said ? `## ${BACK_NAME}${end}${end}${said.replace(/\n/g, end)}${end}` : '';
};

/** A page changed by something that was only given its front: the new front, with the back it had. */
export const keepBack = (was: string, next: string): string => (backAt(was) === null || backAt(next) !== null ? next : bothSides(next, halves(was).tail));
