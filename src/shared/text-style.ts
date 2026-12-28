// SPDX-License-Identifier: AGPL-3.0-or-later
// How words look when Markdown has no mark for it: their colour, size and font, a colour behind them, where the line
// stands and the room between lines (9.0). Kept in the note as one small tag round the words of a line,
// <span style="color:#9c2f24">like this</span>, and underlined as <u>like this</u>. Markdown inside the tag goes on
// working, and an app that doesn't draw the look still shows the words. Only these few looks are read, each checked,
// so nothing else written in angle brackets ever becomes part of a page. docs/FORMAT.md says it for people.
//
// Pure: the editor, the page, sharing, websites, print, search and the phone all read a look from here.

export type Align = 'left' | 'center' | 'right' | 'justify';

export interface TextStyle {
  /** The words' colour, as CSS says it (we write #rrggbb). */
  color?: string;
  /** The colour behind them. */
  fill?: string;
  /** Pixels. */
  size?: number;
  font?: string;
  /** <u>. */
  under?: boolean;
  /** Where the whole line stands. */
  align?: Align;
  /** The room between lines, as a number of lines. */
  lead?: number;
  /** The colour behind all of a line, or of a table's cell: written as a colour behind words, round every one of them. */
  shade?: string;
}

/** The looks that belong to words, and the ones that belong to the whole line. */
export type RunStyle = Pick<TextStyle, 'color' | 'fill' | 'size' | 'font' | 'under'>;
export type LineStyle = Pick<TextStyle, 'align' | 'lead' | 'shade'>;

/** The colours offered for words. `hex` is what the note holds; Ironleaf draws each to suit light and dark (tokens.css). */
export const TEXT_COLOURS = [
  { id: 'grey', label: 'Grey', hex: '#6b6455' },
  { id: 'red', label: 'Red', hex: '#b3261e' },
  { id: 'orange', label: 'Orange', hex: '#a8500a' },
  { id: 'green', label: 'Green', hex: '#23694a' },
  { id: 'blue', label: 'Blue', hex: '#1f5a94' },
  { id: 'purple', label: 'Purple', hex: '#6a3d9a' },
  { id: 'pink', label: 'Pink', hex: '#a82c62' },
] as const;

/** The colours offered behind words and in a table's cells: the highlighter's own. */
export const FILL_COLOURS = [
  { id: 'yellow', label: 'Yellow', hex: '#f3e3a2' },
  { id: 'green', label: 'Green', hex: '#cfe3bd' },
  { id: 'blue', label: 'Blue', hex: '#c9dcec' },
  { id: 'pink', label: 'Pink', hex: '#f2ccd0' },
  { id: 'purple', label: 'Purple', hex: '#ddd0ea' },
  { id: 'orange', label: 'Orange', hex: '#f5d2ab' },
  { id: 'grey', label: 'Grey', hex: '#e4dfd1' },
] as const;

export const STYLE_CLOSE = '</span>';
const OPEN = /^<span style="([^"<>\n]{1,240})">/i;
const SHUT = /^<\/span>/i;
const UNDER_OPEN = /^<u>/i;
const UNDER_SHUT = /^<\/u>/i;

const COLOUR = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|[a-z]{3,20}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const NOT_COLOURS = /^(?:inherit|initial|unset|revert|transparent|currentcolor|none|auto)$/i;
const FONT = /^[\p{L}\p{N} ,'_-]{1,120}$/u;
const ALIGNS: Record<string, Align> = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', justify: 'justify' };

const colourOf = (v: string): string | undefined => (COLOUR.test(v) && !NOT_COLOURS.test(v) ? v.toLowerCase() : undefined);
const PX: Record<string, number> = { px: 1, pt: 4 / 3, em: 16, rem: 16, '%': 0.16 };
const sizeOf = (v: string): number | undefined => {
  const m = /^(\d{1,3}(?:\.\d{1,3})?)(px|pt|em|rem|%)$/i.exec(v);
  if (!m) return undefined;
  const px = Math.round(Number(m[1]) * PX[m[2].toLowerCase()] * 2) / 2;
  return px >= 6 && px <= 160 ? px : undefined;
};

/** The looks a style attribute asks for that we draw; null when it asks for none of them. */
export function readStyle(css: string): TextStyle | null {
  const out: TextStyle = {};
  for (const part of css.replace(/&(?:quot|#39|apos);/g, "'").split(';')) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const name = part.slice(0, at).trim().toLowerCase();
    const value = part.slice(at + 1).trim().replace(/\s*!important$/i, '');
    if (name === 'color') out.color = colourOf(value) ?? out.color;
    else if (name === 'background-color' || name === 'background') out.fill = colourOf(value) ?? out.fill;
    else if (name === 'font-size') out.size = sizeOf(value) ?? out.size;
    else if (name === 'font-family' && FONT.test(value)) out.font = value.split(',')[0].replace(/'/g, '').trim() || out.font;
    else if (name === 'text-align') out.align = ALIGNS[value.toLowerCase()] ?? out.align;
    else if (name === 'line-height' && /^\d(?:\.\d{1,2})?$/.test(value) && Number(value) >= 0.8 && Number(value) <= 4) out.lead = Number(value);
    else if (/^text-decoration(?:-line)?$/.test(name) && /\bunderline\b/i.test(value)) out.under = true;
  }
  for (const k of Object.keys(out) as (keyof TextStyle)[]) if (out[k] === undefined) delete out[k];
  return Object.keys(out).length ? out : null;
}

/** A look as CSS, always in the same order. The same words go in the note and in a page that leaves Ironleaf. */
export function styleCss(s: TextStyle): string {
  const out: string[] = [];
  if (s.align || s.lead) out.push('display:block');
  if (s.align) out.push(`text-align:${s.align}`);
  if (s.lead) out.push(`line-height:${s.lead}`);
  if (s.color) out.push(`color:${s.color}`);
  if (s.fill ?? s.shade) out.push(`background:${s.fill ?? s.shade}`);
  if (s.size) out.push(`font-size:${s.size}px`);
  if (s.font && FONT.test(s.font)) out.push(`font-family:${/^[\w-]+$/.test(s.font) ? s.font : `'${s.font.replace(/'/g, '')}'`}`);
  return out.join(';');
}

const openTag = (s: TextStyle) => `<span style="${styleCss(s)}">`;

export interface FoundStyle {
  from: number;
  to: number;
  innerFrom: number;
  innerTo: number;
  style: TextStyle;
}

/** Looks inside looks inside looks: past this many, a tag is only words. */
const MOST_DEEP = 30;
const SMALL_OPEN = /^<(mark|kbd|sub|sup|small)(?: class="nv-([a-z]+)")?>/i;

interface Tags {
  looks: Map<number, FoundStyle>;
  low?: string;
  last: Map<string, number>;
}
/** The last few pieces of writing asked about: their places are asked for one after another. */
const known = new Map<string, Tags>();
function tagsIn(text: string): Tags {
  const had = known.get(text);
  if (had) {
    known.delete(text);
    known.set(text, had);
    return had;
  }
  const tags: Tags = { looks: looksIn(text), last: new Map() };
  known.set(text, tags);
  if (known.size > 40) known.delete(known.keys().next().value!);
  return tags;
}

/** Every look in the writing and where it shuts, in one pass: ten thousand tags left open cost no more than their
 *  length (a note somebody sends must never stop the app). A look never goes past the end of its line. */
function looksIn(text: string): Map<number, FoundStyle> {
  const found: FoundStyle[] = [];
  for (let start = 0; start < text.length; ) {
    const stop = text.indexOf('\n', start);
    const end = stop < 0 ? text.length : stop;
    const unders: { from: number; inner: number; style: TextStyle | null }[] = [];
    const spans: typeof unders = [];
    for (let i = text.slice(start, end).includes('<') ? start : end; i < end; i++) {
      const c = text.charCodeAt(i);
      if (c === 96) {
        let to = i;
        while (text.charCodeAt(to) === 96) to++;
        const shut = text.slice(to, end).indexOf(text.slice(i, to));
        i = (shut < 0 ? i : to + shut) + (to - i) - 1;
        continue;
      }
      if (c !== 60) continue;
      const here = text.slice(i, Math.min(end, i + 12));
      if (UNDER_OPEN.test(here)) unders.push({ from: i, inner: i + 3, style: { under: true } });
      else if (/^<span\b/i.test(here)) {
        const open = OPEN.exec(text.slice(i, Math.min(end, i + 260)));
        spans.push({ from: i, inner: i + (open?.[0].length ?? 5), style: open && readStyle(open[1]) });
      } else {
        const tag = (UNDER_SHUT.exec(here) ?? SHUT.exec(here))?.[0];
        const o = tag && (tag.length === 4 ? unders : spans).pop();
        if (o && o.style) found.push({ from: o.from, to: i + tag.length, innerFrom: o.inner, innerTo: i, style: o.style });
      }
    }
    start = end + 1;
  }
  const looks = new Map<number, FoundStyle>();
  const round: number[] = [];
  for (const f of found.toSorted((x, y) => x.from - y.from)) {
    while (round.length && round.at(-1)! <= f.from) round.pop();
    if (round.length >= MOST_DEEP) continue;
    round.push(f.to);
    looks.set(f.from, f);
  }
  return looks;
}

/** The look that opens at `at`, and where it shuts (looks may stand inside each other). Null when nothing of ours does. */
export function styleAt(text: string, at: number, end = text.length): FoundStyle | null {
  if (text.charCodeAt(at) !== 60) return null;
  const found = tagsIn(text).looks.get(at);
  return found && found.to <= end ? found : null;
}

export interface FoundSmall {
  tag: 'mark' | 'kbd' | 'sub' | 'sup' | 'small';
  /** A highlight's colour: "nv-green" is "green". */
  fill?: string;
  innerFrom: number;
  innerTo: number;
  to: number;
}
/** The key, raised, lowered, small or highlighted words that open at `at`, up to the first tag that shuts them. */
export function smallAt(text: string, at: number, end = text.length): FoundSmall | null {
  if (text.charCodeAt(at) !== 60) return null;
  const open = SMALL_OPEN.exec(text.slice(at, at + 40));
  if (!open) return null;
  const tag = open[1].toLowerCase() as FoundSmall['tag'];
  const tags = tagsIn(text);
  const low = (tags.low ??= text.toLowerCase());
  const shut = `</${tag}>`;
  const last = tags.last.get(tag) ?? tags.last.set(tag, low.lastIndexOf(shut)).get(tag)!;
  const innerFrom = at + open[0].length;
  if (low.length !== text.length || last < innerFrom) return null;
  const innerTo = low.indexOf(shut, innerFrom);
  const to = innerTo + shut.length;
  if (to > end || text.slice(innerFrom, innerTo).includes('\n')) return null;
  return { tag, ...(open[2] ? { fill: open[2].toLowerCase() } : {}), innerFrom, innerTo, to };
}

/** A line without the tags of its looks: every word, and every other mark, as it was. */
export function unstyled(text: string): string {
  if (!text.includes('<')) return text;
  if (text.includes('\n')) return text.split('\n').map(unstyled).join('\n');
  return flatten(text).flat;
}

interface Flat {
  /** The line without its tags. */
  flat: string;
  /** Each character's look. */
  runs: RunStyle[];
  line: LineStyle;
  /** Where each place of the written line is in the flat one. */
  at: number[];
}

function flatten(text: string): Flat {
  let flat = '';
  const runs: RunStyle[] = [];
  const at = new Array<number>(text.length + 1).fill(0);
  const line: LineStyle = {};
  const walk = (from: number, to: number, style: RunStyle): void => {
    for (let i = from; i < to; ) {
      if (text[i] === '`') {
        const run = /^`+/.exec(text.slice(i, to))![0];
        const shut = text.indexOf(run, i + run.length);
        const end = shut < 0 || shut >= to ? i + run.length : shut + run.length;
        for (; i < end; i++) {
          at[i] = flat.length;
          flat += text[i];
          runs.push(style);
        }
        continue;
      }
      const found = text[i] === '<' ? styleAt(text, i, to) : null;
      if (found) {
        for (let k = found.from; k < found.innerFrom; k++) at[k] = flat.length;
        const { align, lead, ...own } = found.style;
        // A line stands where its first words say; a line joined on to its end stands with it.
        const first = !!(align || lead || (own.fill && !line.shade)) && !/\S/.test(flat.slice(LINE_LEAD.exec(flat)![0].length));
        if (align && first) line.align = align;
        if (lead && first) line.lead = lead;
        // Round every word there is: the line's (or the cell's) own colour.
        if (own.fill && !line.shade && first && !text.slice(found.to, idAt(text)).trim()) {
          line.shade = own.fill;
          delete own.fill;
        }
        walk(found.innerFrom, found.innerTo, Object.keys(own).length ? { ...style, ...own } : style);
        for (let k = found.innerTo; k < found.to; k++) at[k] = flat.length;
        i = found.to;
        continue;
      }
      at[i] = flat.length;
      flat += text[i];
      runs.push(style);
      i++;
    }
  };
  walk(0, text.length, {});
  at[text.length] = flat.length;
  return { flat, runs, line, at };
}

/** What opens a line (a quote's bar, a list's mark, a tick-box, a heading's marks): always outside a look. */
export const LINE_LEAD = /^(?:\s*(?:>\s?)*(?:[-*+]\s+|\d+[.)]\s+)?(?:\[.\]\s+)?(?:#{1,6}\s+)?(?:\[![\w-]+\][+-]?\s*)?)/;
/** Where a line's own name for links (" ^k3x9") begins, or the line's end. */
export function idAt(line: string): number {
  const said = line.trimEnd();
  const m = /\s\^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/.exec(said.slice(-66));
  return m ? said.slice(0, said.length - m[0].length).trimEnd().length : line.length;
}

/** Two marks that stand round words: "**" and "**", a tag and the tag that shuts it, "[" and "](address)". */
export interface Pair {
  open: [number, number];
  shut: [number, number];
  /** A tag, not a Markdown mark. */
  tag?: boolean;
}

/** The marks that stand in pairs round words on a line, and the things that are one piece (a [[link]], code, a sum). */
export function marksInLine(s: string): { pairs: Pair[]; whole: [number, number][] } {
  const pairs: Pair[] = [];
  const whole: [number, number][] = [];
  const shutAt = new Map<number, Pair>();
  // A run of * or _ can be part of two pairs ("***both** one*"): what is left of it, on the side of its words.
  const runs: { char: string; at: number; left: number; both: boolean; all: number }[] = [];
  const two = new Map<string, number>();
  const tags: { name: string; from: number; to: number }[] = [];
  const space = (c: string | undefined) => c === undefined || /\s/.test(c);
  const punct = (c: string | undefined) => c !== undefined && /[\p{P}\p{S}]/u.test(c);
  for (let i = 0; i < s.length; ) {
    const shut = shutAt.get(i);
    if (shut) {
      i = shut.shut[1];
      continue;
    }
    const c = s[i];
    if (!/[\\`![$%<h*_~=]/.test(c)) {
      i++;
      continue;
    }
    if (c === '\\') {
      i += 2;
      continue;
    }
    const rest = s.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^(`+)(?!`)[\s\S]*?[^`]\1(?!`)|^!?\[\[[^[\]\n]+\]\]|^!\[[^\]\n]*\]\([^)\n]*\)|^\$[^\s$](?:[^$\n]*[^\s$])?\$(?!\d)|^%%.*?%%|^<!--.*?-->|^\[\^[^\]\s]+\]|^<https?:[^>\s]+>|^https?:\/\/[^\s<]+/.exec(rest))) {
      whole.push([i, i + m[0].length]);
      i += m[0].length;
      continue;
    }
    if (c === '[' && (m = /^\[((?:[^[\]\n]|\[[^\]\n]*\])*)\]\([^)\n]*\)/.exec(rest))) {
      const pair: Pair = { open: [i, i + 1], shut: [i + 1 + m[1].length, i + m[0].length] };
      pairs.push(pair);
      shutAt.set(pair.shut[0], pair);
      i++;
      continue;
    }
    if (c === '<') {
      const look = styleAt(s, i);
      if (look) {
        const pair: Pair = { open: [look.from, look.innerFrom], shut: [look.innerTo, look.to], tag: true };
        pairs.push(pair);
        shutAt.set(look.innerTo, pair);
        i = look.innerFrom;
        continue;
      }
      if ((m = /^<(\/?)(mark|kbd|sub|sup|small)(?: class="nv-[a-z]+")?>/i.exec(rest))) {
        const name = m[2].toLowerCase();
        const end = i + m[0].length;
        if (!m[1]) tags.push({ name, from: i, to: end });
        else {
          const k = tags.findLastIndex((t) => t.name === name);
          if (k >= 0) {
            pairs.push({ open: [tags[k].from, tags[k].to], shut: [i, end], tag: true });
            tags.splice(k);
          }
        }
        i = end;
        continue;
      }
    }
    if ((m = /^(?:\*+|_+|~~|==)/.exec(rest))) {
      const mark = m[0];
      const [before, after] = [s[i - 1], s[i + mark.length]];
      const left = !space(after) && (!punct(after) || space(before) || punct(before));
      const right = !space(before) && (!punct(before) || space(after) || punct(after));
      const opens = c === '_' ? left && (!right || punct(before)) : left;
      const shuts = c === '_' ? right && (!left || punct(after)) : right;
      if (c === '~' || c === '=') {
        const at = two.get(mark);
        if (shuts && at !== undefined && at + 2 < i) {
          pairs.push({ open: [at, at + 2], shut: [i, i + 2] });
          two.delete(mark);
        } else if (opens) two.set(mark, i);
        i += mark.length;
        continue;
      }
      let at = i;
      let left_ = mark.length;
      while (shuts && left_ > 0) {
        const k = runs.findLastIndex((r) => r.char === c && !((r.both || (opens && shuts)) && (r.all + mark.length) % 3 === 0 && !(r.all % 3 === 0 && mark.length % 3 === 0)));
        if (k < 0) break;
        const r = runs[k];
        const use = left_ >= 2 && r.left >= 2 ? 2 : 1;
        pairs.push({ open: [r.at + r.left - use, r.at + r.left], shut: [at, at + use] });
        r.left -= use;
        runs.splice(r.left ? k + 1 : k);
        at += use;
        left_ -= use;
      }
      if (opens && left_ > 0) runs.push({ char: c, at, left: left_, both: opens && shuts, all: mark.length });
      i += mark.length;
      continue;
    }
    i++;
  }
  return { pairs, whole };
}

const same = (a: RunStyle, b: RunStyle) => a.color === b.color && a.fill === b.fill && a.size === b.size && a.font === b.font && !!a.under === !!b.under;
const plain = (s: RunStyle) => !s.color && !s.fill && !s.size && !s.font && !s.under;

/** The line written again: each run of words in one tag, never across a mark that opens on one side of it only. Hands
 *  back where each place of the flat line stands now, before and after any tag that opens or shuts there. */
function write(f: Flat, leadTo: number, tailFrom: number): { text: string; before: number[]; after: number[] } {
  const { flat, runs } = f;
  const { pairs, whole } = marksInLine(flat);
  const opens = new Map<number, string[]>();
  const shuts = new Map<number, string[]>();
  const put = (a: number, b: number, s: RunStyle): void => {
    if (a >= b) return;
    for (const w of whole) {
      if (a > w[0] && a < w[1]) a = w[0];
      if (b > w[0] && b < w[1]) b = w[1];
    }
    for (const p of pairs) {
      const hasOpen = p.open[0] < b && p.open[1] > a;
      const hasShut = p.shut[0] < b && p.shut[1] > a;
      if (hasOpen && !hasShut) {
        put(a, p.open[0], s);
        put(p.open[1], b, s);
        return;
      }
      if (hasShut && !hasOpen) {
        put(a, p.shut[0], s);
        put(p.shut[1], b, s);
        return;
      }
    }
    // All the words inside a pair of marks: the look goes round the marks as well, so they still touch their words.
    for (let grown = true; grown; ) {
      grown = false;
      for (const p of pairs)
        if (p.open[1] === a && p.shut[0] === b) {
          a = p.open[0];
          b = p.shut[1];
          grown = true;
        }
    }
    const { under, ...rest } = s;
    const css = styleCss(rest);
    (opens.get(a) ?? opens.set(a, []).get(a)!).push((css ? openTag(rest) : '') + (under ? '<u>' : ''));
    (shuts.get(b) ?? shuts.set(b, []).get(b)!).unshift((under ? '</u>' : '') + (css ? STYLE_CLOSE : ''));
  };
  for (let i = leadTo; i < tailFrom; ) {
    let j = i + 1;
    while (j < tailFrom && same(runs[i], runs[j])) j++;
    if (!plain(runs[i])) put(i, j, runs[i]);
    i = j;
  }
  const block = f.line.align || f.line.lead || f.line.shade ? openTag(f.line) : '';
  let text = '';
  const before = new Array<number>(flat.length + 1);
  const after = new Array<number>(flat.length + 1);
  for (let i = 0; i <= flat.length; i++) {
    before[i] = text.length;
    if (i === tailFrom) {
      text += (shuts.get(i) ?? []).join('') + (block ? STYLE_CLOSE : '');
      if (i === leadTo) text = text.slice(0, before[i]) + block + (block ? STYLE_CLOSE : '');
      after[i] = i === leadTo && block ? before[i] + block.length : text.length;
      if (i === leadTo && block) before[i] = after[i];
    } else {
      text += (shuts.get(i) ?? []).join('') + (i === leadTo ? block : '') + (opens.get(i) ?? []).join('');
      after[i] = text.length;
    }
    if (i < flat.length) text += flat[i];
  }
  return { text, before, after };
}

const bounds = (flat: string): [number, number] => {
  const lead = LINE_LEAD.exec(flat)![0].length;
  return [lead, Math.max(lead, idAt(flat))];
};

/** The line with its looks written the shortest way (two lines joined, words taken out): the same line when it was already. */
export function tidyStyles(text: string): string {
  if (!/<(?:span|u)\b/i.test(text)) return text;
  const f = flatten(text);
  return write(f, ...bounds(f.flat)).text;
}

export interface StyledLine {
  text: string;
  /** The same words, still chosen. */
  from: number;
  to: number;
}

/**
 * A look put on the words from..to of a line (undefined takes that look off), or on the whole line for where it stands and
 * its room. The words stay chosen.
 */
export function styleLine(text: string, from: number, to: number, look: { [K in keyof TextStyle]?: TextStyle[K] | undefined }): StyledLine {
  const f = flatten(text);
  const [lead, tail] = bounds(f.flat);
  const a = Math.min(Math.max(f.at[from], lead), tail);
  const b = Math.min(Math.max(f.at[to], a), tail);
  const { align, lead: room, shade, ...run } = look;
  if ('align' in look) f.line = { ...f.line, align: align === 'left' ? undefined : align };
  if ('lead' in look) f.line = { ...f.line, lead: room };
  if ('shade' in look) f.line = { ...f.line, shade };
  if (Object.keys(run).length)
    for (let i = a; i < b; i++) {
      const next: RunStyle = { ...f.runs[i], ...run };
      for (const k of Object.keys(next) as (keyof RunStyle)[]) if (next[k] === undefined || next[k] === false) delete next[k];
      f.runs[i] = next;
    }
  const w = write(f, lead, tail);
  return { text: w.text, from: b > a ? w.after[a] : w.before[a], to: w.before[b] };
}

/** How the words at a place look, and how its line stands. At a join, the words before it, as typing goes on in them. */
export function lookAt(text: string, at: number, to = at): TextStyle {
  if (!text.includes('<')) return {};
  const f = flatten(text);
  const [a, b] = [f.at[at], f.at[to]];
  const i = b > a ? a : Math.max(0, a - 1);
  const run = { ...(f.runs[i] ?? {}) };
  for (let k = i + 1; k < b; k++) for (const key of Object.keys(run) as (keyof RunStyle)[]) if (f.runs[k][key] !== run[key]) delete run[key];
  return { ...run, ...f.line };
}

const MARK_FILL: Record<string, string> = Object.fromEntries(FILL_COLOURS.map((c) => [c.id, c.hex]));

/** Our looks in a line already made safe for a page (its angle brackets written as &lt;): as real tags, each checked.
 *  Highlights in colour and the small tags (keys, raised and lowered words) as well. */
export function stylesToHtml(escaped: string): string {
  if (!/&lt;(?:span|u|mark|kbd|sub|sup|small)\b/i.test(escaped)) return escaped;
  // What was escaped is set apart by a character no note has, so the page's own tags are never read as a note's.
  const back = (s: string) => s.replace(/\uE000/g, '&lt;');
  return escaped
    .split('\n')
    .map((line) => {
      const text = line.replace(/&lt;(\/?(?:span|u|mark|kbd|sub|sup|small)\b[^<>]*?)&gt;/gi, (_all, tag: string) => `\uE000${tag.replace(/&quot;/g, '"').replace(/&#39;/g, "'")}>`);
      const real = text.replace(/\uE000/g, '<');
      const walk = (from: number, to: number): string => {
        let out = '';
        for (let i = from; i < to; ) {
          if (text[i] !== '\uE000') {
            out += text[i++];
            continue;
          }
          const found = styleAt(real, i, to);
          if (found) {
            const css = styleCss(found.style);
            const inner = walk(found.innerFrom, found.innerTo);
            out += css ? `<span style="${css}">${inner}</span>` : `<u>${inner}</u>`;
            i = found.to;
            continue;
          }
          const small = smallAt(real, i, to);
          if (small) {
            const fill = small.tag === 'mark' && small.fill && MARK_FILL[small.fill];
            out += `<${small.tag}${fill ? ` style="background:${fill}"` : ''}>${walk(small.innerFrom, small.innerTo)}</${small.tag}>`;
            i = small.to;
            continue;
          }
          // A stray one is only words.
          const stray = /^\uE000[^>]*>/.exec(text.slice(i, Math.min(to, i + 400)))?.[0] ?? text[i];
          out += back(stray).replace(/"/g, '&quot;').replace(/>$/, '&gt;');
          i += stray.length;
        }
        return out;
      };
      return walk(0, text.length);
    })
    .join('\n');
}
