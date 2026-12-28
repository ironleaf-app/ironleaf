// A note cut into the pieces it can fold by: headings, sentences, list items, tasks, a table's rows, callouts, code, pictures.
// Every piece knows its line, where its words stand and what it hangs from. Nothing is changed. Pure; tests/lean.test.mjs.

import { frontMatterRange } from './frontmatter';
import { isContents, isPageBreak } from './page-parts';
import { isRule } from './table-edit';

type PieceKind = 'heading' | 'words' | 'task' | 'row' | 'code' | 'picture' | 'embed' | 'title' | 'rule';

export interface Piece {
  kind: PieceKind;
  /** Which block it is in; a block is what a drawn page has one element for. */
  block: number;
  /** Its words with the marks taken off, and how many there are to read. */
  words: string;
  count: number;
  /** The heading it stands under and what it hangs from (a list's item, a callout's title, a table's names), or -1. */
  head: number;
  up: number;
}

export interface Block {
  kind: PieceKind;
  /** Its first line in the note, counted from 0, and the last. */
  line: number;
  end: number;
  /** Its pieces: from the first, up to but not including the last. */
  first: number;
  last: number;
  /** Where each of its pieces stands in the note. */
  spans: [number, number][];
  /** A heading's level; how far a list's item is in. */
  level: number;
  /** A list's item, a line somebody else is quoted in, a callout or what is in one. */
  item: boolean;
  quoted: boolean;
  callout: number;
  /** A task's box. */
  mark: string;
  /** A word after a fence, a callout's kind. */
  said: string;
}

export interface Cut {
  text: string;
  blocks: Block[];
  pieces: Piece[];
}

/** A line of the note, or what is left of one once a quote's marks are off. */
interface Line {
  text: string;
  at: number;
  n: number;
}

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const TASK = /^\[([^\]])\](?:[ \t]+|$)/;
const QUOTE = /^ {0,3}>[ \t]?/;
const CALLOUT = /^\[!([\w-]{1,40})\][+-]?[ \t]*/;
const FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*([\w+#.-]{0,40})/;
const HR = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const FOOTNOTE = /^\[\^[^\]\s]{1,60}\]:/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const ONLY_PICTURES = /^(?:[ \t]*(?:!\[\[[^\]\n]{1,400}\]\]|!\[[^\]\n]{0,400}\]\([^()\n]{0,1000}\)))+[ \t]*$/;
const PICTURE_FILE = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif|heic)(?:[|#\]]|$)/i;

/** The notes to the writer (%%…%% and <!-- … -->) blanked out, every letter after them still where it was. */
function withoutComments(text: string): string {
  let out = text;
  for (const [open, close] of [['%%', '%%'], ['<!--', '-->']]) {
    let made = '';
    let last = 0;
    for (let at = out.indexOf(open); at >= 0; at = out.indexOf(open, last)) {
      const end = out.indexOf(close, at + open.length);
      if (end < 0) break;
      made += out.slice(last, at) + out.slice(at, end + close.length).replace(/[^\n]/g, ' ');
      last = end + close.length;
    }
    if (last) out = made + out.slice(last);
  }
  return out;
}

// ── A sentence, and where it ends ──

/** A full stop after one of these is not the end of anything. */
const SHORT = new Set('mr mrs ms mx dr prof rev hon sr jr st rd ave mt ft vs cf ca approx est inc ltd pty co corp dept fig figs vol ch pp pg min max tel ext viz ed eds e.g i.e eg ie aka p.s u.s u.k mme mlle mm'.split(' '));
/** And after one of these it is, when what comes next starts as a sentence does. */
const MAYBE = new Set('etc a.m p.m am pm al jan feb mar apr jun jul aug sep sept oct nov dec mon tue wed thu fri sat sun'.split(' '));
const STOPS = '.!?…';
const WIDE_STOPS = '。！？｡';
const CLOSERS = '"\'”’»)]）」』*_~=';
/** Words in a sentence with no stop before a comma or a dash will do, and before any space will. */
/** A sum between $$ and $$ that is all on one line. */
const wholeSum = (line: string): boolean => ((t) => t.length > 4 && t.endsWith('$$') && !!t.slice(2, -2).trim())(line.trim());
const LONG = 45;
const TOO_LONG = 90;

/** Links, code and sums, which nothing is cut inside: [from, to) of each, in order. */
function whole(s: string): [number, number][] {
  if (!/[`[<$]|:\/\//.test(s)) return [];
  const out: [number, number][] = [];
  for (const m of s.matchAll(/`[^`\n]+`|!?\[\[[^[\]\n]+\]\]|!?\[[^[\]\n]{0,600}\](?:\([^()\n]{0,1500}(?:\([^()\n]{0,300}\)[^()\n]{0,300})?\))?|<\/?[a-z][^<>\n]{0,300}>|\$[^$\s][^$\n]{0,300}[^$\s]\$(?!\d)|https?:\/\/[^\s<>]+/gi)) {
    let end = m.index + m[0].length;
    // A web address doesn't own the stop after it.
    if (/^http/i.test(m[0])) while (end > m.index && '.,;:!?)\'"'.includes(s[end - 1])) end--;
    out.push([m.index, end]);
  }
  return out;
}

const starts = (s: string, at: number): 'upper' | 'lower' | 'other' => {
  let i = at;
  while (i < s.length && ' \t\n"\'“‘«([*_~=>'.includes(s[i])) i++;
  const c = s.charAt(i);
  if (!c) return 'other';
  if (c !== c.toLowerCase()) return 'upper';
  return /\p{Ll}/u.test(c) ? 'lower' : 'other';
};

/** Where each sentence but the last ends, in a paragraph's words. Never in the middle of a word, a link or a number. */
export function sentenceEnds(s: string): number[] {
  const ends: number[] = [];
  const keep = whole(s);
  let k = 0;
  let from = 0;
  let words = 0;
  let soft = -1;
  /** Whether there is anything to read since the last cut, and how far that has been looked at. */
  let said = false;
  let looked = 0;
  const cut = (at: number) => {
    said ||= /[\p{L}\p{N}]/u.test(s.slice(looked, at));
    looked = at;
    // One with nothing to read in it goes with its neighbour.
    if (!said || !/[\p{L}\p{N}]/u.test(s.slice(at, at + 400))) return false;
    ends.push(at);
    from = at;
    words = 0;
    soft = -1;
    said = false;
    return true;
  };
  for (let i = 0; i < s.length; i++) {
    while (k < keep.length && keep[k][1] <= i) k++;
    if (k < keep.length && i >= keep[k][0]) {
      i = keep[k][1] - 1;
      words++;
      continue;
    }
    const c = s[i];
    if (c === '\n') {
      const before = s.slice(s.lastIndexOf('\n', i - 1) + 1, i).trimEnd();
      // A line that was only wrapped goes on; one somebody ended is an end.
      const wrapped = before.length >= 50 && !/[.!?:;…。]["'”’)*_=~]*$/.test(before) && starts(s, i + 1) === 'lower';
      if (!wrapped) cut(i);
      else words++;
      continue;
    }
    if (WIDE_STOPS.includes(c)) {
      let end = i + 1;
      while (end < s.length && (WIDE_STOPS + CLOSERS).includes(s[end])) end++;
      cut(end);
      i = end - 1;
      continue;
    }
    if (STOPS.includes(c)) {
      let end = i + 1;
      while (end < s.length && STOPS.includes(s[end])) end++;
      const dots = c === '…' || end - i > 1;
      let shut = end;
      for (;;) {
        while (shut < s.length && CLOSERS.includes(s[shut])) shut++;
        const tag = s[shut] === '<' ? /^<\/[a-z]{1,8}>/i.exec(s.slice(shut, shut + 12)) : s[shut] === '[' ? /^\[\^[^\]\s]{1,60}\]/.exec(s.slice(shut, shut + 64)) : null;
        if (!tag) break;
        shut += tag[0].length;
      }
      if (shut < s.length && !/\s/.test(s[shut])) {
        i = end - 1;
        continue;
      }
      const next = starts(s, shut);
      const word = (c === '.' && !dots ? /(\S*)$/.exec(s.slice(Math.max(0, i - 24), i))![1] : '').replace(/^["'“‘([*_~=]+/, '');
      const bare = word.toLowerCase();
      const holds =
        c !== '.' || dots
          ? next === 'lower' && (dots || /["'”’]/.test(s.slice(end, shut)))
          : SHORT.has(bare) || /^\p{L}$/u.test(word) || (/^\d{1,3}$/.test(word) && i - word.length - from < 3) || (next === 'lower' && (MAYBE.has(bare) || word.includes('.'))) || (/^nos?$/.test(bare) && /^\s*\d/.test(s.slice(shut, shut + 4)));
      if (!holds) cut(shut);
      i = Math.max(i, shut - 1);
      continue;
    }
    if (c === ' ' || c === '\t') {
      words++;
      const last = s[i - 1];
      if (words >= 14 && (last === ',' || last === ';' || last === '—' || last === '–')) soft = i;
      if ((words >= LONG && soft > from) || words >= TOO_LONG) {
        const at = soft > from ? soft : i;
        if (cut(at) && at < i) i = at;
      }
    }
  }
  return ends;
}

// ── Words without their marks ──

/** What is read of a piece: links by their names, no marks, no addresses. */
export function readWords(s: string): string {
  let out = s;
  if (/[[<]|:\/\//.test(out))
    out = out
      .replace(/!\[\[[^[\]\n]*\]\]|!\[[^[\]\n]*\]\([^()\n]*\)/g, ' ')
      .replace(/\[\[([^[\]|\n]*)\|([^[\]\n]*)\]\]/g, '$2')
      .replace(/\[\[([^[\]\n]*)\]\]/g, (_, t: string) => t.slice(t.lastIndexOf('/') + 1).replace('#', ' '))
      .replace(/\[([^[\]\n]*)\]\([^()\n]*\)/g, '$1')
      .replace(/\[\^[^\]\s]{1,60}\]/g, '')
      .replace(/<\/?[a-z][^<>\n]{0,300}>/gi, ' ')
      .replace(/<?https?:\/\/[^\s<>]+>?/g, ' ');
  if (out.includes('^')) out = out.replace(/ \^[\w-]{1,64}\s*$/, '');
  return out.replace(/\*\*|__|~~|==|`|\\(?=[^\w\s])/g, '').replace(/(^|[\s("“‘])[*_](?=\S)|(\S)[*_](?=[\s.,;:!?)"”’]|$)/g, '$1$2').replace(/\s+/g, ' ').trim();
}

export const countWords = (s: string): number => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;

/** A table row's cells, as they are written. */
export function cellsOf(row: string): string[] {
  const cells = row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/);
  // The bar in [[note|name]] is the link's.
  const out: string[] = [];
  for (const c of cells) {
    const last = out.at(-1);
    if (last !== undefined && last.lastIndexOf('[[') > last.lastIndexOf(']]')) out[out.length - 1] = `${last}|${c}`;
    else out.push(c);
  }
  return out;
}

// ── The note ──

export function cutNote(text: string): Cut {
  const blocks: Block[] = [];
  const pieces: Piece[] = [];
  const front = frontMatterRange(text)?.to ?? 0;
  const seen = withoutComments(text);
  const lines: Line[] = [];
  let at = 0;
  seen.split('\n').forEach((l, n) => {
    if (at >= front) lines.push({ text: l.endsWith('\r') ? l.slice(0, -1) : l, at, n });
    at += l.length + 1;
  });
  let head = -1;

  const put = (kind: PieceKind, from: Line, to: Line, spans: [number, number][], more: Partial<Block> & { up?: number; words?: string[] } = {}): Block => {
    const { up = -1, words, ...rest } = more;
    const block: Block = { kind, line: from.n, end: to.n, first: pieces.length, last: pieces.length + spans.length, spans, level: 0, item: false, quoted: false, callout: -1, mark: '', said: '', ...rest };
    spans.forEach(([a, b], i) => {
      const said = words?.[i] ?? readWords(seen.slice(a, b));
      pieces.push({ kind, block: blocks.length, words: said, count: countWords(said), head, up: up < 0 && i && kind !== 'words' ? block.first : up });
    });
    blocks.push(block);
    return block;
  };

  /** Lines that are one paragraph, cut where its sentences end. `skip` letters of the first are its bullet or its number. */
  const paragraph = (own: Line[], skip: number, more: Parameters<typeof put>[4] = {}) => {
    const parts = own.map((l, i) => (i ? l.text : l.text.slice(skip)));
    const joined = parts.join('\n');
    if (!joined.trim() && !more.item) return null;
    const first = own[0].at + skip;
    const place = (offset: number): number => {
      let left = offset;
      for (let i = 0; i < own.length; i++) {
        if (left <= parts[i].length) return (i ? own[i].at : first) + left;
        left -= parts[i].length + 1;
      }
      return own.at(-1)!.at + own.at(-1)!.text.length;
    };
    const ends = more.kind === 'task' ? [] : sentenceEnds(joined);
    const cuts = [0, ...ends, joined.length];
    const spans = cuts.slice(1).map((end, i): [number, number] => [place(cuts[i]), place(end)]);
    return put(more.kind ?? 'words', own[0], own.at(-1)!, spans, { ...more, words: cuts.slice(1).map((end, i) => readWords(joined.slice(cuts[i], end))) });
  };

  const starter = (l: Line, next: Line | undefined): boolean =>
    HEADING.test(l.text) || FENCE.test(l.text) || QUOTE.test(l.text) || HR.test(l.text) || l.text.trimStart().startsWith('$$') || /^[ \t]*(?:[-*+]|1[.)])[ \t]+\S/.test(l.text) || isTable(l, next) || isPageBreak(l.text) || isContents(l.text);
  const isTable = (l: Line, next: Line | undefined): boolean => l.text.includes('|') && !!next && next.text.includes('-') && isRule(next.text) && cellsOf(l.text).length === cellsOf(next.text).length;

  const read = (all: Line[], within: { quoted: boolean; callout: number; up: number; deep: number }) => {
    const base = { quoted: within.quoted, callout: within.callout };
    /** The items the next line may belong to, outermost first. */
    let list: { indent: number; piece: number }[] = [];
    /** A paragraph that only leads in to the list after it. */
    let lead = -1;
    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (!l.text.trim()) continue;
      const indent = /^[ \t]*/.exec(l.text)![0].replace(/\t/g, '    ').length;
      const item = ITEM.exec(l.text);
      if (!item) list = list.filter((x) => x.indent < indent);
      const up = list.at(-1)?.piece ?? within.up;
      const fence = FENCE.exec(l.text);
      if (fence) {
        let end = i + 1;
        while (end < all.length && !(all[end].text.trimStart().startsWith(fence[1]) && !all[end].text.trim().replace(/[`~]/g, ''))) end++;
        const last = all[Math.min(end, all.length - 1)];
        put('code', l, last, [[l.at, last.at + last.text.length]], { ...base, up, said: fence[2].toLowerCase(), words: [''] });
        i = end;
        continue;
      }
      if (l.text.trimStart().startsWith('$$')) {
        let end = i;
        if (!wholeSum(l.text)) do end++; while (end < all.length && !all[end].text.trimEnd().endsWith('$$'));
        const last = all[Math.min(end, all.length - 1)];
        put('code', l, last, [[l.at, last.at + last.text.length]], { ...base, up, said: 'maths', words: [''] });
        i = end;
        continue;
      }
      const h = HEADING.exec(l.text);
      if (h && (within.quoted || within.callout >= 0)) {
        put('words', l, l, [[l.at + h[0].length, l.at + l.text.length]], { ...base, up });
        continue;
      }
      if (h) {
        list = [];
        lead = -1;
        const level = h[1].length;
        let over = head;
        while (over >= 0 && blocks[pieces[over].block].level >= level) over = pieces[over].head;
        head = over;
        const b = put('heading', l, l, [[l.at + h[0].length, l.at + l.text.length]], { ...base, level, words: [readWords(l.text.slice(h[0].length).replace(/[ \t]#+[ \t]*$/, ''))] });
        head = b.first;
        continue;
      }
      if (HR.test(l.text)) {
        put('rule', l, l, [[l.at, l.at + l.text.length]], { ...base, words: [''] });
        continue;
      }
      if (isPageBreak(l.text) || isContents(l.text)) {
        put('rule', l, l, [[l.at, l.at + l.text.length]], { ...base, words: [''] });
        continue;
      }
      if (QUOTE.test(l.text)) {
        const own: Line[] = [];
        let end = i;
        // A line straight after goes on with the quote, mark or no mark, unless it starts something of its own.
        for (; end < all.length && all[end].text.trim() && (QUOTE.test(all[end].text) || !starter(all[end], all[end + 1])); end++) {
          const mark = (within.deep > 9 ? /^[ \t>]*/ : QUOTE).exec(all[end].text)?.[0].length ?? 0;
          own.push({ text: all[end].text.slice(mark), at: all[end].at + mark, n: all[end].n });
        }
        i = end - 1;
        const box = CALLOUT.exec(own[0].text);
        if (!box) {
          read(own, { quoted: true, callout: within.callout, up, deep: within.deep + 1 });
          continue;
        }
        const b = put('title', own[0], own.at(-1)!, [[own[0].at + box[0].length, own[0].at + own[0].text.length]], { ...base, up, said: box[1].toLowerCase(), quoted: false });
        b.callout = blocks.length - 1;
        read(own.slice(1), { quoted: false, callout: blocks.length - 1, up: b.first, deep: within.deep + 1 });
        continue;
      }
      if (isTable(l, all[i + 1])) {
        const rows = [l];
        let end = i + 2;
        while (end < all.length && all[end].text.trim() && all[end].text.includes('|') && !HEADING.test(all[end].text) && !FENCE.test(all[end].text)) rows.push(all[end++]);
        put('row', l, all[end - 1], rows.map((r): [number, number] => [r.at, r.at + r.text.length]), { ...base, up, words: rows.map((r) => readWords(cellsOf(r.text).join('  '))) });
        i = end - 1;
        continue;
      }
      /** The lines after this one that go on with it. */
      const goOn = (): Line[] => {
        const own = [l];
        while (i + 1 < all.length && all[i + 1].text.trim() && !starter(all[i + 1], all[i + 2]) && !SETEXT.test(all[i + 1].text) && !(item && ITEM.test(all[i + 1].text))) own.push(all[++i]);
        return own;
      };
      if (item) {
        list = list.filter((x) => x.indent < indent);
        const skip = item[0].length;
        const task = TASK.exec(l.text.slice(skip));
        const b = paragraph(goOn(), skip + (task?.[0].length ?? 0), { ...base, kind: task ? 'task' : 'words', up: list.at(-1)?.piece ?? (lead >= 0 ? lead : within.up), item: true, level: list.length, mark: task?.[1] ?? '' })!;
        list.push({ indent, piece: b.first });
        continue;
      }
      if (indent >= 4 && !list.length && !all[i - 1]?.text.trim()) {
        const from = i;
        while (i + 1 < all.length && (/^(?: {4}|\t)/.test(all[i + 1].text) || (!all[i + 1].text.trim() && /^(?: {4}|\t)/.test(all[i + 2]?.text ?? '')))) i++;
        put('code', all[from], all[i], [[l.at, all[i].at + all[i].text.length]], { ...base, up, words: [''] });
        continue;
      }
      if (ONLY_PICTURES.test(l.text) && !all[i + 1]?.text.trim()) {
        const picture = !l.text.includes('![[') || PICTURE_FILE.test(l.text);
        put(picture ? 'picture' : 'embed', l, l, [[l.at, l.at + l.text.length]], { ...base, up, words: [''] });
        continue;
      }
      const own = goOn();
      const under = !within.quoted && all[i + 1] && SETEXT.exec(all[i + 1].text);
      if (under) {
        i++;
        const level = under[1][0] === '=' ? 1 : 2;
        while (head >= 0 && blocks[pieces[head].block].level >= level) head = pieces[head].head;
        head = put('heading', l, all[i], [[l.at, own.at(-1)!.at + own.at(-1)!.text.length]], { ...base, level }).first;
        lead = -1;
        continue;
      }
      if (FOOTNOTE.test(l.text)) {
        put('rule', l, own.at(-1)!, [[l.at, own.at(-1)!.at + own.at(-1)!.text.length]], { ...base, said: 'footnote', words: [''] });
        continue;
      }
      const b = paragraph(own, 0, { ...base, up });
      lead = b && /:["”*_=]*\s*$/.test(own.at(-1)!.text) ? b.last - 1 : -1;
    }
  };
  read(lines, { quoted: false, callout: -1, up: -1, deep: 0 });
  return { text, blocks, pieces };
}
