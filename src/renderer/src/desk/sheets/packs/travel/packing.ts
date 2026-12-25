// A trip's packing list: the lines under Checklist or Packing in the trip's own note, changed one line at a time with
// everything else in the note left as it is.

import { linkWords } from '../../../../../../shared/markdown';

export interface PackLine {
  at: number;
  text: string;
  done: boolean;
}
const HEADING = /^#{2,4}\s+(checklist|packing(?: list)?|to pack|before (?:you|we|i) go)\s*$/i;
const ITEM = /^(\s*[-*+]\s+)(\[[ xX]\]\s+)?(.*?)(\r?)$/;

/** Every line of the list. One struck through, or ticked, is done. */
export function packLines(text: string): PackLine[] {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => HEADING.test(l));
  const out: PackLine[] = [];
  for (let at = from + 1; from >= 0 && at < lines.length && !/^#{1,4}\s/.test(lines[at]); at++) {
    const [, , box, words] = ITEM.exec(lines[at]) ?? [];
    if (words) out.push({ at, text: linkWords(words.replace(/^~~(.*)~~$/, '$1')), done: /x/i.test(box ?? '') || /^~~.*~~$/.test(words) });
  }
  return out;
}

/** The note with one line of the list changed, or taken out with `null`. The note may have moved on since it was read. */
function withLine(text: string, line: PackLine, change: (l: string) => string | null): string {
  const same = packLines(text).filter((l) => l.text === line.text);
  const now = same.find((l) => l.at === line.at) ?? same[0];
  if (!now) throw new Error('That line isn’t in the trip’s note any more.');
  return text.split('\n').flatMap((l, at) => (at === now.at ? change(l) ?? [] : l)).join('\n');
}
/** A plain line is struck through, so a packing list never fills your tasks. */
export const packTicked = (text: string, line: PackLine, done: boolean): string =>
  withLine(text, line, (l) => l.replace(ITEM, (_, dash: string, box: string | undefined, words: string, end: string) => (box ? `${dash}[${done ? 'x' : ' '}] ${words}${end}` : `${dash}${done ? `~~${words}~~` : words.replace(/^~~(.*)~~$/, '$1')}${end}`)));
export const packWithout = (text: string, line: PackLine): string => withLine(text, line, () => null);

export function packAdded(text: string, words: string): string {
  const lines = text.split('\n');
  const end = lines[0].endsWith('\r') ? '\r' : '';
  const from = lines.findIndex((l) => HEADING.test(l));
  if (from < 0) return `${text.trimEnd()}${['', '', '## Packing', '', `- ${words}`, ''].join(`${end}\n`)}`;
  const last = packLines(text).at(-1);
  if (last) lines.splice(last.at + 1, 0, `- ${/^\s*[-*+]\s+\[/.test(lines[last.at]) ? '[ ] ' : ''}${words}${end}`);
  else lines.splice(from + 1, 0, end, `- ${words}${end}`);
  return lines.join('\n');
}
