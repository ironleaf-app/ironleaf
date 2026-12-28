// Two versions of a note as one page: the words taken out and the words put in, marked where they stand, in the page's
// own type. Lines are compared first, then the words of a line that changed. Marks are letters nobody types (private use),
// put round words before the page is set and turned into <del> and <ins> after, so Markdown never sees them.

import { diffSeq, splitLines } from '../../../../../shared/note-diff';

const OUT = ['\uE001', '\uE002'] as const;
const IN = ['\uE003', '\uE004'] as const;
/** What starts a line and says what kind it is: marks go after it. */
const START = /^(\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[[^\]]\]\s+)?|#{1,6}\s+|(?:>\s?)+(?:\[![\w-]+\][+-]?\s*)?)?)([\s\S]*?)(\r?\n?)$/;
/** Words, with a link or a marked run kept whole. */
const WORDS = /!?\[\[[^\]]*\]\]|!?\[[^\]]*\]\([^)]*\)|`[^`]*`|\*\*[^*]+\*\*|==[^=]+==|\s+|[^\s[*`=!]+|[\s\S]/g;

const mark = (line: string, [a, b]: readonly [string, string]) => {
  const m = START.exec(line)!;
  return m[2].trim() ? `${m[1]}${a}${m[2]}${b}${m[3]}` : line;
};

function alike(a: string[], b: string[]): number {
  const words = (list: string[]) => new Set(list.filter((w) => w.trim()).map((w) => w.toLowerCase()));
  const x = words(a);
  const y = words(b);
  let same = 0;
  for (const w of x) if (y.has(w)) same++;
  return x.size || y.size ? (2 * same) / (x.size + y.size) : 1;
}

/** One line that changed, its words marked; null when the two have little in common. */
function woven(before: string, after: string): string | null {
  const b = START.exec(before)!;
  const a = START.exec(after)!;
  const from = b[2].match(WORDS) ?? [];
  const to = a[2].match(WORDS) ?? [];
  if (alike(from, to) < 0.34) return null;
  let out = a[1];
  let run: 'same' | 'del' | 'add' = 'same';
  const close = () => (run === 'del' ? OUT[1] : run === 'add' ? IN[1] : '');
  for (const [op, word] of diffSeq(from, to)) {
    if (op !== run) {
      out += close() + (op === 'del' ? OUT[0] : op === 'add' ? IN[0] : '');
      run = op;
    }
    out += word;
  }
  return out + close() + a[3];
}

export const withoutProps = (text: string): string => text.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');

/** Markdown for both at once, its changes marked. Tables and code are shown as they are now: marks would break them. */
export function weave(before: string, after: string): { text: string; out: number; put: number } {
  const lines = diffSeq(splitLines(withoutProps(before)), splitLines(withoutProps(after)));
  let text = '';
  let out = 0;
  let put = 0;
  let fence = false;
  let gone: string[] = [];
  let come: string[] = [];
  const set = (line: string) => /^\s*\|/.test(line) || fence;
  const flush = () => {
    while (gone.length || come.length) {
      const d = gone.shift();
      const a = come.shift();
      if (d !== undefined && d.trim()) out++;
      if (a !== undefined && a.trim()) put++;
      if (a !== undefined && set(a)) text += a;
      else if (d !== undefined && a !== undefined) text += woven(d, a) ?? `${set(d) ? '' : mark(d.endsWith('\n') ? d : `${d}\n`, OUT)}\n${mark(a, IN)}`;
      else if (a !== undefined) text += mark(a, IN);
      else if (d !== undefined && !set(d)) text += mark(d, OUT);
    }
  };
  for (const [op, line] of lines) {
    if (op === 'del') gone.push(line);
    else if (op === 'add') come.push(line);
    else {
      flush();
      text += line;
    }
    if (op !== 'del' && /^\s*(?:```|~~~)/.test(line)) {
      flush();
      fence = !fence;
    }
  }
  flush();
  return { text, out, put };
}

export const showMarks = (html: string): string => html.replaceAll(OUT[0], '<del>').replaceAll(OUT[1], '</del>').replaceAll(IN[0], '<ins>').replaceAll(IN[1], '</ins>');
