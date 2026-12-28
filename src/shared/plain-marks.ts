// Marks that say nothing: every amount in bold, every date between code marks. An assistant's notes come full of them, and
// where everything stands out nothing does. This takes out the ones that do no work and not one word with them.
//   bold   a line keeps the words it opens with ("**Oil:** paid"), or its one bold phrase; the rest are set plain
//   code   what is no code (shared/code-said.ts: a day, an amount, a name) loses its marks; a command or a number to copy keeps them
// Code blocks, properties, comments, links' addresses and headings' own words are left as they are.

import { codeSaid } from './code-said';
import { frontMatterRange } from './frontmatter';

const BOLD = /\*\*(?=\S)((?:(?!\*\*).)*?\S)\*\*/g;
const CODE = /(?<![`\\])`([^`\n]+)`(?!`)/g;
/** The mark that opens a line, before its words. */
const OPENS = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?/;

function plainCode(line: string): string {
  return line.replace(CODE, (all, words: string) => (codeSaid(words) === 'words' && !/[*_[\]<>\\]/.test(words) ? words.trim() : all));
}

function plainBold(line: string): string {
  const from = OPENS.exec(line)![0].length;
  const list = [...line.matchAll(BOLD)];
  // Stars that are part of something written in code, or in an address, are no bold.
  if (!list.length || /`[^`]*\*\*[^`]*`|\]\([^)]*\*\*/.test(line)) return line;
  const table = /^\s*(?:>\s*)*\|/.test(line);
  const lead = !table && list[0].index === from ? list[0] : undefined;
  // One phrase in bold is somebody's stress on it. A second makes both of them noise.
  if (!table && list.length - (lead ? 1 : 0) <= 1 && !(lead && list.length > 1)) return line;
  return line.replace(BOLD, (all, words: string, at: number) => (at === lead?.index ? all : words));
}

const pairs = (line: string) => (line.match(BOLD)?.length ?? 0) + (line.match(CODE)?.length ?? 0);

export interface Plained {
  text: string;
  /** How many words or phrases were set plain. */
  n: number;
}

export function plainMarks(text: string): Plained {
  const top = frontMatterRange(text)?.to ?? 0;
  let fence = '';
  let comment = false;
  let n = 0;
  const lines = text.slice(top).split('\n').map((line) => {
    const mark = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) return mark && mark[0] === fence[0] && mark.length >= fence.length ? ((fence = ''), line) : line;
    if (mark) return (fence = mark), line;
    const inside = comment;
    if (/<!--|%%/.test(line)) comment = /<!--(?!.*-->)/.test(line) || (!comment && (line.match(/%%/g)?.length ?? 0) % 2 === 1);
    else if (comment && /-->/.test(line)) comment = false;
    if (inside || /<!--|%%/.test(line) || /^(?: {4}|\t)(?!\s*(?:[-*+]|\d+[.)])\s)/.test(line)) return line;
    // A heading is set apart as it is.
    const said = /^\s*#{1,6}\s/.test(line) ? plainCode(line).replace(BOLD, '$1') : plainBold(plainCode(line));
    n += pairs(line) - pairs(said);
    return said;
  });
  return { text: text.slice(0, top) + lines.join('\n'), n };
}
