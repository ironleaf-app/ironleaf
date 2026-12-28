// Rich paste (fnv3 F22): words copied from Word, Google Docs or a web page arrive as HTML; what they look like (headings,
// lists inside lists, links, tables, bold, and from a document its colours, sizes and where a line stands) becomes the
// Markdown a note is written in, instead of being flattened to plain text. Scripts, styles and anything else active are
// dropped whole: the conversion fails closed, never passing raw HTML into a note.
//
// A web page puts every look it has on the clipboard (its grey, its font), so only a document's looks are kept.

import { cssOf, htmlTree, wordsIn, type HtmlPart } from '../../../shared/html-tree';
import { FILL_COLOURS, readStyle, styleLine, tidyStyles, styleCss, type Align, type TextStyle } from '../../../shared/text-style';

const DROPPED = /^(?:script|style|title|head|noscript|iframe|object|embed|applet|form|template|svg|math|xml|select|button|textarea|audio|video|canvas|img|picture|input|o:p)$/;
const BLOCKS = /^(?:p|div|h[1-6]|ul|ol|li|dl|dt|dd|table|thead|tbody|tfoot|tr|td|th|blockquote|pre|hr|section|article|header|footer|main|aside|figure|figcaption|address|nav|center|body|html)$/;

/** Copied from a document (Word, Outlook, Google Docs, LibreOffice), where how the words look was somebody's choice. */
export const isDocument = (html: string): boolean => /class=["']?Mso|urn:schemas-microsoft-com:office|docs-internal-guid|name=["']?generator["']?\s+content=["']?(?:Microsoft|LibreOffice|OpenOffice)|\bmso-/i.test(html);

interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  mark?: boolean;
  sup?: boolean;
  sub?: boolean;
  href?: string;
  look?: TextStyle;
}
type Dress = Omit<Run, 'text'>;

interface Line {
  /** What it opens with: '', '## ', '- ', '3. ', '- [ ] '. */
  lead: string;
  /** How deep it stands in its list. */
  deep: number;
  list: boolean;
  quote: boolean;
  runs: Run[];
  align?: Align;
  /** A line already written whole: a table, code, a rule. */
  whole?: string;
}

const PAGE_BREAK = '<div style="page-break-after: always"></div>';
/** The page's own size: a document's usual size becomes this, and the rest keep their size beside it. */
const USUAL = 17;

const rgb = (v: string): [number, number, number] | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', windowtext: '#000000', red: '#ff0000', yellow: '#ffff00', lime: '#00ff00', green: '#008000', aqua: '#00ffff', cyan: '#00ffff', blue: '#0000ff', navy: '#000080',
  fuchsia: '#ff00ff', magenta: '#ff00ff', teal: '#008080', purple: '#800080', maroon: '#800000', olive: '#808000', gray: '#808080', grey: '#808080', silver: '#c0c0c0', orange: '#ffa500',
};
const hexOf = (v: string | undefined): string | null => {
  const said = (v ?? '').trim().toLowerCase();
  const c = rgb(NAMED[said] ?? said);
  return c ? `#${c.map((n) => Math.min(255, n).toString(16).padStart(2, '0')).join('')}` : null;
};
/** Not a colour anybody chose: black, white and the near greys every page is printed in. */
const isPlain = (hex: string): boolean => {
  const [r, g, b] = rgb(hex)!;
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  return spread < 14 && (r < 0x70 || r > 0xf0);
};
/** A highlighter's colour as the nearest of ours, so words on it can be read by day and by night. */
function fillOf(hex: string): string {
  const [r, g, b] = rgb(hex)!.map((n) => n / 255);
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (hi - lo < 0.06) return FILL_COLOURS.find((c) => c.id === 'grey')!.hex;
  const h = 60 * (hi === r ? ((g - b) / (hi - lo) + 6) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4);
  const id = h < 14 || h >= 290 ? 'pink' : h < 43 ? 'orange' : h < 72 ? 'yellow' : h < 165 ? 'green' : h < 250 ? 'blue' : 'purple';
  return FILL_COLOURS.find((c) => c.id === id)!.hex;
}

const sizeOf = (css: Record<string, string>): number => {
  const m = /^(\d{1,3}(?:\.\d+)?)(px|pt)$/i.exec(css['font-size'] ?? '');
  return m ? Number(m[1]) * (m[2].toLowerCase() === 'pt' ? 4 / 3 : 1) : 0;
};

/** The size most of a document's words are, in pixels: its looks are only what differs from it. */
function usualSize(p: HtmlPart, html: string): number {
  // Words with no size of their own are the document's: Word says it in its styles, and 11 point is what it starts with.
  const said = Number(/p\.MsoNormal[^{}]*\{[^}]*?font-size:\s*(\d+(?:\.\d+)?)pt/i.exec(html)?.[1]) || 11;
  const seen = new Map<number, number>();
  const walk = (part: HtmlPart, size: number) => {
    const own = sizeOf(cssOf(part)) || size;
    for (const kid of part.kids) {
      if (typeof kid !== 'string') {
        if (!DROPPED.test(kid.tag) && !/^h[1-6]$/.test(kid.tag)) walk(kid, own);
      } else if (kid.trim()) seen.set(own, (seen.get(own) ?? 0) + kid.trim().length);
    }
  };
  walk(p, (said * 4) / 3);
  return [...seen].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

const isHidden = (css: Record<string, string>) => css.display === 'none' || css['mso-hide'] === 'all' || css.visibility === 'hidden';

/** Where a link may go: a page, an address or a number, on one line. */
const OPENS = /^(?:https?|mailto|tel|ironleaf):[^\u0000-\u001f\u007f]*$/i;
function webAddress(href: string | undefined): string | undefined {
  const u = (href ?? '').replace(/[\t\r\n]/g, '').trim();
  const real = /^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(?:.*&)?q=([^&]+)/i.exec(u);
  if (real) {
    try {
      const to = decodeURIComponent(real[1]);
      return OPENS.test(to) ? to : undefined;
    } catch {
      return u;
    }
  }
  return OPENS.test(u) ? u : undefined;
}

/** HTML as copied from a page, as Markdown. Plain text in, (tidied) plain text out. */
export function htmlToMarkdown(html: string): string {
  const doc = isDocument(html);
  const tree = htmlTree(html);
  const usual = doc ? usualSize(tree, html) : 0;
  return write(linesOf(tree, doc, usual));
}

function linesOf(tree: HtmlPart, doc: boolean, usual: number): Line[] {
  const out: Line[] = [];
  const counts: number[] = [];
  let line: Line | null = null;
  const end = () => {
    if (line && (line.whole !== undefined || line.runs.some((r) => r.text.trim()))) out.push(line);
    line = null;
  };
  const begin = (of: Partial<Line>) => {
    end();
    line = { lead: '', deep: 0, list: false, quote: false, runs: [], ...of };
  };
  const whole = (text: string, quote: boolean) => {
    begin({ whole: text, quote });
    end();
  };

  /** What a part does to the words in it. */
  const dressed = (p: HtmlPart, on: Dress, css: Record<string, string>, heading: boolean): Dress => {
    const next: Dress = { ...on };
    const weight = css['font-weight'];
    if (/^(?:b|strong)$/.test(p.tag) && !/^(?:normal|[1-4]00)$/.test(weight ?? '')) next.bold = !heading;
    else if (doc && weight && /^(?:bold|bolder|[6789]00)$/.test(weight)) next.bold = !heading;
    else if (weight && /^(?:normal|400)$/.test(weight)) next.bold = false;
    if (/^(?:i|em|cite)$/.test(p.tag) && css['font-style'] !== 'normal') next.italic = true;
    else if (doc && css['font-style']) next.italic = css['font-style'] === 'italic';
    const line = css['text-decoration'] ?? css['text-decoration-line'] ?? '';
    if (/^(?:s|strike|del)$/.test(p.tag) || /line-through/.test(line)) next.strike = true;
    if (/^(?:code|kbd|tt|samp)$/.test(p.tag)) next.code = true;
    if (p.tag === 'mark') next.mark = true;
    if (p.tag === 'sup' || css['vertical-align'] === 'super') next.sup = true;
    if (p.tag === 'sub' || css['vertical-align'] === 'sub') next.sub = true;
    if (p.tag === 'a') next.href = webAddress(p.attrs.href);
    const look: TextStyle = { ...on.look };
    if ((p.tag === 'u' || (doc && /\bunderline\b/.test(line))) && !next.href) look.under = true;
    if (doc && !next.href) {
      const colour = hexOf(css.color ?? (p.tag === 'font' ? p.attrs.color : undefined));
      if (colour) {
        if (isPlain(colour)) delete look.color;
        else look.color = colour;
      }
      const fill = BLOCKS.test(p.tag) ? null : hexOf(css['mso-highlight'] ?? css['background-color'] ?? css.background);
      if (fill && !isPlain(fill)) {
        const ours = fillOf(fill);
        if (ours === FILL_COLOURS[0].hex) next.mark = true;
        else look.fill = ours;
      }
      const size = heading ? 0 : sizeOf(css);
      if (size && usual) {
        const px = Math.round((USUAL * size) / usual);
        if (Math.abs(px - USUAL) < 2) delete look.size;
        else look.size = Math.min(96, Math.max(9, px));
      }
    } else if (next.href) delete look.color;
    next.look = Object.keys(look).length ? look : undefined;
    return next;
  };

  const alignOf = (p: HtmlPart, css: Record<string, string>, on?: Align): Align | undefined => {
    if (!doc) return undefined;
    const said = readStyle(`text-align:${css['text-align'] ?? p.attrs.align ?? (p.tag === 'center' ? 'center' : '')}`)?.align;
    return said === 'left' ? undefined : (said ?? on);
  };

  interface Place {
    deep: number;
    /** The list it is in: how its next item opens. */
    item?: () => string;
    quote: boolean;
    align?: Align;
    heading: boolean;
    pre?: boolean;
  }

  const walk = (p: HtmlPart, on: Dress, at: Place): void => {
    for (const kid of p.kids) {
      if (typeof kid === 'string') {
        const text = kid.replace(/[\s\u00a0]+/g, ' ');
        if (!line) {
          if (!text.trim()) continue;
          begin({ quote: at.quote, align: at.align, deep: at.deep });
        }
        line!.runs.push({ ...on, text });
        continue;
      }
      const css = cssOf(kid);
      if (kid.tag === 'input' && /checkbox/i.test(kid.attrs.type ?? '') && line?.list) {
        line.lead = `- [${'checked' in kid.attrs ? 'x' : ' '}] `;
        continue;
      }
      if (DROPPED.test(kid.tag) || isHidden(css) || /mso-list:\s*Ignore/i.test(kid.attrs.style ?? '')) continue;
      if (kid.tag === 'br') {
        if (/always|page/.test(css['page-break-before'] ?? css['break-before'] ?? '')) whole(PAGE_BREAK, at.quote);
        else if (line) line.runs.push({ text: '\n' });
        continue;
      }
      if (kid.tag === 'hr') {
        whole('---', at.quote);
        continue;
      }
      const heading = /^h([1-6])$/.exec(kid.tag)?.[1] ?? (/\bMsoTitle\b/.test(kid.attrs.class ?? '') ? '1' : undefined);
      const next = dressed(kid, on, css, at.heading || !!heading);
      if (!BLOCKS.test(kid.tag)) {
        walk(kid, next, at);
        continue;
      }
      if (/always|page/.test(css['page-break-before'] ?? css['break-before'] ?? '') && out.length) whole(PAGE_BREAK, at.quote);
      const align = alignOf(kid, css, at.align);
      const quote = at.quote || kid.tag === 'blockquote' || /\bMso(?:Intense)?Quote/.test(kid.attrs.class ?? '');
      if (kid.tag === 'pre') {
        const text = preWords(kid).replace(/\n+$/, '');
        const fence = /```/.test(text) ? '~~~~' : '```';
        if (text.trim()) whole(`${fence}\n${text}\n${fence}`, quote);
        continue;
      }
      if (kid.tag === 'table') {
        // One column is a page laid out in a table, not a table. Counted before a word of it is read: tables in tables
        // would each be read twice over.
        if (cellsOf(kid, () => '').some((r) => r.length > 1)) whole(tableOf(cellsOf(kid, (td) => cellWords(td, doc, usual))), quote);
        else walk(kid, next, { ...at, quote, align });
        continue;
      }
      if (heading) {
        begin({ lead: `${'#'.repeat(Number(heading))} `, quote, align });
        walk(kid, next, { ...at, quote, align, heading: true });
        end();
        continue;
      }
      // Word's lists are paragraphs that say how deep they stand, with their mark written out in front.
      const word = /mso-list:\s*l\d+\s+level(\d+)/i.exec(kid.attrs.style ?? '');
      if (word) {
        const deep = Math.min(8, Number(word[1]) - 1);
        begin({ lead: wordMark(kid, deep, counts), deep, list: true, quote, align });
        walk(kid, next, { ...at, deep, quote, align });
        end();
        continue;
      }
      if (/^(?:ul|ol)$/.test(kid.tag)) {
        if (!at.item) end();
        const inner = at.item ? at.deep + 1 : at.deep;
        let n = Number(kid.attrs.start) || 1;
        const item = kid.tag === 'ol' ? () => `${n++}. ` : () => '- ';
        const parent: Line | null = line;
        walk(kid, next, { ...at, deep: inner, item, quote, align });
        if (line !== parent) end();
        continue;
      }
      if (kid.tag === 'li' && at.item) {
        const lead = /checkbox/.test(kid.attrs.role ?? '') || 'aria-checked' in kid.attrs ? `- [${kid.attrs['aria-checked'] === 'true' ? 'x' : ' '}] ` : at.item();
        begin({ lead, deep: at.deep, list: true, quote, align });
        walk(kid, next, { ...at, quote, align });
        end();
        continue;
      }
      // The first paragraph in an item is the item's own words; the ones after it stand under it.
      if (line && line.list && !line.runs.some((r) => r.text.trim())) {
        walk(kid, next, { ...at, quote, align });
        end();
        continue;
      }
      end();
      walk(kid, next, { ...at, quote, align });
      end();
    }
  };
  walk(tree, {}, { deep: 0, quote: false, heading: false });
  end();
  return out;
}

/** "1.", "b)", "•", "o" or a box, as Word wrote it in front of an item, as the mark a note opens one with. */
function wordMark(p: HtmlPart, deep: number, counts: number[]): string {
  let mark = '';
  const find = (q: HtmlPart): void => {
    for (const k of q.kids) if (typeof k !== 'string') /mso-list:\s*Ignore/i.test(k.attrs.style ?? '') ? (mark ||= wordsIn(k)) : find(k);
  };
  find(p);
  mark = mark.replace(/[\s\u00a0]+/g, '');
  counts.length = Math.min(counts.length, deep + 1);
  if (/^[☐□❑❏]$/.test(mark)) return '- [ ] ';
  if (/^[☑☒✓✔]$/.test(mark)) return '- [x] ';
  if (!/^\(?(?:\d{1,4}(?:\.\d{1,3})*|[a-z]{1,5})[.)]\)?$/i.test(mark)) {
    counts[deep] = 0;
    return '- ';
  }
  const said = /^\(?(\d{1,4})[.)]/.exec(mark)?.[1];
  counts[deep] = said ? Number(said) : (counts[deep] ?? 0) + 1;
  return `${counts[deep]}. `;
}

const preWords = (p: HtmlPart | string): string => (typeof p === 'string' ? p.replace(/\u00a0/g, ' ') : p.tag === 'br' ? '\n' : DROPPED.test(p.tag) ? '' : p.kids.map(preWords).join('') + (/^(?:div|p)$/.test(p.tag) ? '\n' : ''));

function rowsOf(table: HtmlPart): HtmlPart[] {
  return table.kids.flatMap((k) => (typeof k === 'string' ? [] : k.tag === 'tr' ? [k] : /^t(?:head|body|foot)$/.test(k.tag) ? rowsOf(k) : []));
}

const MOST_COLUMNS = 100;
/** A cell's words, on one line. */
const cellWords = (td: HtmlPart, doc: boolean, usual: number): string =>
  write(linesOf({ tag: '', attrs: {}, kids: td.kids }, doc, usual).map((l) => ({ ...l, lead: l.lead.startsWith('#') ? '' : l.lead, align: undefined, quote: false }))).replace(/\n+/g, '<br>').replace(/(?<!\\)\|/g, '\\|');
/** A table's cells. One that reaches over others leaves them empty: a Markdown table has every cell of its own. */
function cellsOf(table: HtmlPart, words: (td: HtmlPart) => string): string[][] {
  const rows = rowsOf(table);
  const out: string[][] = rows.map(() => []);
  rows.forEach((tr, r) => {
    let c = 0;
    for (const td of tr.kids) {
      if (typeof td === 'string' || !/^t[dh]$/.test(td.tag)) continue;
      while (out[r][c] !== undefined) c++;
      if (c >= MOST_COLUMNS) break;
      out[r][c] = words(td);
      const down = Math.min(Number(td.attrs.rowspan) || 1, rows.length - r);
      const over = Math.min(Number(td.attrs.colspan) || 1, 60, MOST_COLUMNS - c);
      for (let y = 0; y < down; y++) for (let x = 0; x < over; x++) if (x || y) out[r + y][c + x] ??= '';
      c += over;
    }
  });
  return out.map((r) => Array.from(r, (c) => c ?? '')).filter((r) => r.length);
}

function tableOf(rows: string[][]): string {
  const width = rows.reduce((most, r) => Math.max(most, r.length), 0);
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [line(rows[0]), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

/** Runs next to each other that share a look share one pair of marks. */
const WRAPS: [(r: Run) => unknown, (s: string, r: Run) => string][] = [
  [(r) => r.href, (s, r) => `[${s.replace(/([\[\]])/g, '\\$1')}](${/[\s()<>]/.test(r.href!) ? `<${r.href!.replace(/[<>]/g, encodeURIComponent)}>` : r.href})`],
  [(r) => r.bold, (s) => `**${s}**`],
  [(r) => r.italic, (s) => `*${s}*`],
  [(r) => r.strike, (s) => `~~${s}~~`],
  [(r) => r.mark, (s) => `==${s}==`],
  [(r) => r.sup, (s) => `<sup>${s}</sup>`],
  [(r) => r.sub, (s) => `<sub>${s}</sub>`],
  [(r) => r.look?.under, (s) => `<u>${s}</u>`],
  [(r) => (r.look ? styleCss({ ...r.look, under: undefined }) : ''), (s, r) => `<span style="${styleCss({ ...r.look, under: undefined })}">${s}</span>`],
  [(r) => r.code, (s) => (s.includes('`') ? `\`\` ${s} \`\`` : `\`${s}\``)],
];

function say(runs: Run[], from = 0): string {
  if (from === WRAPS.length) return runs.map((r) => r.text).join('');
  const [key, wrap] = WRAPS[from];
  let out = '';
  for (let i = 0; i < runs.length; ) {
    const k = key(runs[i]) || undefined;
    let j = i + 1;
    // A space between two words that share a look has it too.
    while (j < runs.length && ((key(runs[j]) || undefined) === k || (k && !runs[j].text.trim() && !runs[j].text.includes('\n') && j + 1 < runs.length && (key(runs[j + 1]) || undefined) === k))) j++;
    const words = say(runs.slice(i, j), from + 1);
    // The marks stand right against their words, and never round nothing.
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(words)!;
    out += k && m[2] ? m[1] + wrap(m[2], runs[i]) + m[3] : words;
    i = j;
  }
  return out;
}

function write(lines: Line[]): string {
  const out: string[] = [];
  let was: Line | null = null;
  for (const l of lines) {
    const pad = '    '.repeat(l.deep);
    let text: string;
    if (l.whole !== undefined) text = l.whole;
    else {
      const parts: Run[][] = [[]];
      for (const r of l.runs) r.text === '\n' ? parts.push([]) : parts.at(-1)!.push(r);
      const said = parts.map((p) => tidyStyles(say(p).replace(/ {2,}/g, ' ').trim()));
      while (said.length && !said.at(-1)) said.pop();
      while (said.length && !said[0]) said.shift();
      // A box typed in front of a line is a tick-box.
      const box = l.lead === '' || l.lead === '- ' ? /^([☐☑☒])\s*/.exec(said[0] ?? '') : null;
      const lead = box ? `- [${box[1] === '☐' ? ' ' : 'x'}] ` : l.lead;
      if (box) said[0] = said[0].slice(box[0].length);
      text = lead.startsWith('#') || lead ? pad + lead + said.filter(Boolean).join(' ') : said.map((s) => pad + s).join('\n');
      if (l.align) text = text.split('\n').map((s) => (s.trim() ? styleLine(s, 0, s.length, { align: l.align }).text : s)).join('\n');
      if (!text.trim()) continue;
      if (box) l.list = true;
    }
    if (l.quote) text = text.split('\n').map((s) => `> ${s}`).join('\n');
    if (was) out.push(l.list && was.list ? '\n' : l.quote && was.quote ? '\n>\n' : '\n\n');
    out.push(text);
    was = l;
  }
  return out.join('').replace(/(?<![ \t])[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The cells of a table copied from a spreadsheet or a page; null when it came with other words round it. */
export function htmlCells(html: string): string[][] | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = [...doc.body.querySelectorAll('table')].filter((t) => !t.parentElement?.closest('table'));
  if (tables.length !== 1) return null;
  const [table] = tables;
  const said = (table.textContent ?? '').replace(/\s+/g, '');
  for (const el of doc.querySelectorAll('style, script, title, meta')) el.remove();
  if ((doc.body.textContent ?? '').replace(/\s+/g, '').length > said.length) return null;
  const out: string[][] = [];
  [...table.rows].forEach((tr, row) => {
    const cells = (out[row] ??= []);
    let col = 0;
    for (const td of tr.cells) {
      // A cell that reaches over others leaves them empty: a Markdown table has every cell of its own.
      while (cells[col] !== undefined) col++;
      cells[col] = htmlToMarkdown(td.innerHTML.replace(/\r?\n\s*/g, ' ')).replace(/\n{2,}/g, '\n');
      for (let r = 0; r < Math.min(td.rowSpan, table.rows.length - row); r++) for (let c = 0; c < td.colSpan; c++) if (r || c) (out[row + r] ??= [])[col + c] ??= '';
      col += td.colSpan;
    }
  });
  const rows = out.map((r) => Array.from(r, (c) => c ?? '')).filter((r) => r.length);
  return rows.length && (rows.length > 1 || rows[0].length > 1) ? rows : null;
}
