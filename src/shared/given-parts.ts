// What a copy given to somebody (a branded document, words pasted into Word or an email, a shared page) does with the
// parts of a page Markdown has no mark for: a table's widths, colours, ticks and totals, how a picture stands, a page
// break and a contents list. One place, so every copy says the same thing. Pure: HTML with its styles on the element.
import { isBoxLine } from './free-page';
import { isContents, isPageBreak } from './page-parts';
import { isTabLine } from './page-tabs';
import { readPicture, type PictureLook } from './picture';
import { withoutNotes } from './sums';
import { cellParts, hasTotals, isTableNote, readGrid, readTableNote, tableNote } from './table-edit';
import { idAt, styleCss, unstyled } from './text-style';

const HIDDEN = /<!--[\s\S]*?-->|<!--[\s\S]*$/g;
const COLUMN = /^<!--\s*(?:columns(?:\s*:\s*\d+)?|column|end\s+columns)\s*-->$/i;

/** Hidden words left out, but for the ones that say how the page is laid out: a table's line and columns. A table's line
 *  is written again from what it says of the table, so nothing else hidden in it is given away. */
export function keepParts(text: string): string {
  return text.replace(HIDDEN, (all) => (COLUMN.test(all) ? all : isTableNote(all) ? tableNote(readTableNote(all)!) : ''));
}

/** A line that lays out the page and says nothing: never words in a copy. */
export const saysNothing = (line: string): boolean => isPageBreak(line) || isContents(line) || isTableNote(line) || COLUMN.test(line.trim()) || isTabLine(line) || isBoxLine(line);

const PLAIN_TAG = /<\/?(?:mark|kbd|sub|sup|small)(?: class="[^"<>]*")?>/gi;
/** What a note says, a line for each of its lines: the tags that only say how words look are gone, and so are the lines
 *  that lay out the page. What a search reads, so a coloured word is still part of its sentence and "style" finds only the
 *  notes that say it. Code stays as it is written. */
export function saidIn(written: string): string {
  const text = withoutNotes(written);
  if (!text.includes('<') && !/^\s*\[(?:TOC|\[_TOC_\])\]\s*$/im.test(text)) return text;
  let fence = '';
  return text
    .split('\n')
    .map((line) => {
      const mark = /^\s*(?:>\s?)*(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length))) {
        fence = fence ? '' : mark;
        return line;
      }
      if (fence) return line;
      if (saysNothing(line)) return '';
      return line.includes('<') ? unstyled(line).replace(/<br\s*\/?>/gi, ' ').replace(PLAIN_TAG, '') : line;
    })
    .join('\n');
}

/** The table from a line of a note (its hidden line first, if it has one), and the line after it. */
export function tableAt(lines: readonly string[], at: number): { source: string; next: number } | null {
  let i = at;
  if (isTableNote(lines[i] ?? '')) i++;
  if (!/^\s*\|.*\|\s*$/.test(lines[i] ?? '')) return null;
  while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!)) i++;
  return { source: lines.slice(at, i).join('\n'), next: i };
}

/** A ruled table as HTML, or null when it isn't one. `words` makes a cell's own marks safe HTML. */
export function tableHtml(source: string, words: (cell: string) => string, attrs = '', dir = ''): string | null {
  const g = readGrid(source);
  if (!g) return null;
  const cell = (tag: 'td' | 'th', text: string, c: number, last: boolean): string => {
    const p = cellParts(text);
    const css = [g.align[c] ? `text-align:${g.align[c]}` : '', p.shade ? `${styleCss({ shade: p.shade })};padding-left:6px` : '', last ? 'font-weight:600' : ''].filter(Boolean).join(';');
    const said = words(p.words).replace(/&lt;br\s*\/?&gt;/gi, '<br>');
    return `<${tag}${dir}${css ? ` style="${css}"` : ''}>${p.tick === null ? '' : `${p.tick ? '\u2611' : '\u2610'} `}${said}</${tag}>`;
  };
  const totals = hasTotals(g);
  const cols = g.rows[0].map((_, c) => (g.widths ? `<col style="width:${g.widths[c]}%">` : '<col>')).join('');
  const row = (r: readonly string[], n: number) => `<tr>${r.map((x, c) => cell(n ? 'td' : 'th', x, c, totals && n === g.rows.length - 1)).join('')}</tr>`;
  return `<table${attrs}${g.widths ? ' style="table-layout:fixed"' : ''}><colgroup>${cols}</colgroup><thead>${row(g.rows[0], 0)}</thead><tbody>${g.rows.slice(1).map((r, n) => row(r, n + 1)).join('')}</tbody></table>`;
}

const LINE_NAME = /^\^[A-Za-z0-9][A-Za-z0-9-]{0,63}\s*$/;
const unnamed = (line: string) => (LINE_NAME.test(line) ? '' : line.slice(0, idAt(line)));

/** A note made ready for a copy that can't be pressed: sections that fold away stand open (the title in bold, and what is
 *  under it as it was written), and buttons and the names lines have for links to them are left out. */
export function forPaper(text: string): string {
  const out: string[] = [];
  let inside = false;
  let fence = '';
  let button = false;
  for (const line of text.split('\n')) {
    const mark = /^\s{0,3}(```|~~~)\s*(\w*)/.exec(line);
    if (fence) {
      if (!button) out.push(line);
      if (mark && mark[1] === fence && !mark[2]) fence = '';
      continue;
    }
    if (mark) {
      fence = mark[1];
      button = /^buttons?$/i.test(mark[2]);
      if (!button) out.push(line);
      continue;
    }
    const start = /^\s{0,3}>\s*\[!toggle\][+-]?\s*(.*)$/i.exec(line);
    if (start) {
      out.push(...(inside ? [''] : []), start[1].trim() ? `**${start[1].trim().replace(/\*\*/g, '')}**` : '', '');
      inside = true;
      continue;
    }
    const under: boolean = inside && /^\s{0,3}>/.test(line);
    if (inside && !under && line.trim()) out.push('');
    inside = under;
    out.push(unnamed(under ? line.replace(/^\s{0,3}>\s?/, '') : line));
  }
  return out.join('\n');
}

/** The copy as plain writing: Markdown's own marks stay, the tags and lines that only lay out a page go. */
export const plainCopy = (text: string): string =>
  unstyled(forPaper(text).split('\n').filter((l) => !saysNothing(l)).join('\n')).replace(/<br\s*\/?>/gi, ' ').replace(/\n{3,}/g, '\n\n');

export interface GivenPicture extends PictureLook {
  /** What stands under it, if anything. */
  under: string;
  css: string;
}

/** How a picture stands in a copy: its width, its side, and the words under it when it was given some to show. */
export function givenPicture(alt: string): GivenPicture {
  const look = readPicture(alt);
  const side = look.place?.replace('beside-', '');
  return {
    ...look,
    under: look.caption ? look.words : '',
    css: side === 'center' || side === 'right' ? `text-align:${side}` : '',
  };
}
