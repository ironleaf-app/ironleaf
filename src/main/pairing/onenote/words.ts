// SPDX-License-Identifier: AGPL-3.0-or-later
// A line of a OneNote page as a line of Markdown. OneNote says bold, struck out and coloured in each word's style, never
// with a mark, and cuts a sentence up wherever its language changes, so words that look the same are joined before
// anything is written round them.

import type { Part } from './tree';

export interface Look {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  /** The colour of a highlighter: 'yellow' is Markdown's own mark. */
  mark?: string;
  colour?: string;
  mono?: boolean;
  /** Above or under the line: 'sup', 'sub'. */
  up?: string;
  href?: string;
}
export interface Run {
  text: string;
  look: Look;
  /** In points. */
  size: number;
  /** Written already (a picture): never escaped. */
  made?: boolean;
}

const NAMED: Record<string, string> = { red: 'ff0000', yellow: 'ffff00', lime: '00ff00', green: '008000', aqua: '00ffff', cyan: '00ffff', blue: '0000ff', fuchsia: 'ff00ff', magenta: 'ff00ff', purple: '800080', teal: '008080', olive: '808000', maroon: '800000', navy: '000080', orange: 'ffa500', pink: 'ffc0cb', turquoise: '40e0d0' };

/** A colour somebody chose, as #rrggbb: null for black, white and the greys, which a page has of its own. */
export function colourOf(css: string | undefined, least = 60): string | null {
  const s = (css ?? '').trim().toLowerCase();
  const rgb = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  const hex = rgb ? rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('') : NAMED[s] ?? /^#([0-9a-f]{6})\b/.exec(s)?.[1];
  if (!hex) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) >= least ? `#${hex}` : null;
}

/** Which of our highlighters is nearest. */
function highlighter(css: string | undefined): string | undefined {
  const c = colourOf(css, 30);
  if (!c) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const turn = most === r ? ((g - b) / (most - least) + 6) % 6 : most === g ? (b - r) / (most - least) + 2 : (r - g) / (most - least) + 4;
  const hue = turn * 60;
  return hue < 15 || hue >= 290 ? 'pink' : hue < 42 ? 'orange' : hue < 72 ? 'yellow' : hue < 170 ? 'green' : hue < 255 ? 'blue' : 'purple';
}

export const points = (size: string | undefined, or: number): number => {
  const m = /^([\d.]+)(pt|px)?$/.exec(size ?? '');
  return m ? Number(m[1]) * (m[2] === 'px' ? 0.75 : 1) : or;
};
const MONO = /consolas|courier|mono|menlo|lucida console|source code/i;

/** What a part adds to the look it stands in. */
export function lookIn(p: Part, look: Look, plain = false): Look {
  const { style: s, tag } = p;
  const next: Look = { ...look };
  if (/^(b|strong)$/.test(tag)) next.b = true;
  if (/^(i|em)$/.test(tag)) next.i = true;
  if (tag === 'u' || tag === 'ins') next.u = true;
  if (/^(s|del|strike)$/.test(tag)) next.s = true;
  if (tag === 'mark') next.mark = 'yellow';
  if (tag === 'sup' || tag === 'sub') next.up = tag;
  if (tag === 'a' && p.attrs.href) next.href = p.attrs.href.trim();
  if (s['font-family']) next.mono = MONO.test(s['font-family']);
  else if (tag === 'code') next.mono = true;
  if (plain) return next;
  if (s['font-weight']) next.b = /bold|[6-9]00/.test(s['font-weight']);
  if (s['font-style']) next.i = /italic|oblique/.test(s['font-style']);
  if (s['text-decoration']) [next.u, next.s] = [/underline/.test(s['text-decoration']), /line-through/.test(s['text-decoration'])];
  if (/^su(per|b)$/.test(s['vertical-align'] ?? '')) next.up = s['vertical-align'] === 'sub' ? 'sub' : 'sup';
  if (s.color) next.colour = colourOf(s.color) ?? undefined;
  const back = s['mso-highlight'] ?? s['background-color'] ?? s.background;
  if (back) next.mark = highlighter(back);
  return next;
}

const PUNCT = /[\p{P}\p{S}]+$/u;
type Mark = 'href' | 'colour' | 'u' | 'up' | 'mark' | 's' | 'b' | 'i' | 'mono';
const ORDER: Mark[] = ['href', 'colour', 'u', 'up', 'mark', 's', 'b', 'i', 'mono'];
const ROUND: Record<Exclude<Mark, 'href'>, (v: string) => [string, string]> = {
  colour: (v) => [`<span style="color:${v}">`, '</span>'],
  u: () => ['<u>', '</u>'],
  up: (v) => [`<${v}>`, `</${v}>`],
  mark: (v) => (v === 'yellow' ? ['==', '=='] : [`<mark class="nv-${v}">`, '</mark>']),
  s: () => ['~~', '~~'],
  b: () => ['**', '**'],
  i: () => ['*', '*'],
  mono: () => ['`', '`'],
};

/** Words that would be read as marks, kept as the words they are. */
function kept(text: string, cell: boolean): string {
  let s = text.replace(/<(?=[a-zA-Z/!?])/g, '\\<');
  if (/\*\S(?:.*\S)?\*/.test(s)) s = s.replace(/\*/g, '\\*');
  if (/(?<![\p{L}\p{N}_])_\S(?:.*\S)?_(?![\p{L}\p{N}_])/u.test(s)) s = s.replace(/_/g, '\\_');
  if (/`.+`/.test(s)) s = s.replace(/`/g, '\\`');
  return cell ? s.replace(/\|/g, '\\|') : s;
}

const plainUrl = (s: string) => {
  try {
    return decodeURI(s).replace(/^(mailto:|https?:\/\/)/i, '').replace(/\/$/, '').toLowerCase();
  } catch {
    return s.toLowerCase();
  }
};

/** A link: the address on its own when that is what it says, and just its words when only OneNote could follow it. */
function link(href: string, words: string, follow: (href: string, words: string) => string | null): string {
  const here = follow(href, words);
  if (here || /^onenote:/i.test(href)) return here ?? words;
  if (!/^(https?|mailto|tel|ftp|file):/i.test(href)) return words;
  if (plainUrl(href) === plainUrl(words.replace(/\\/g, ''))) return /^mailto:/i.test(href) ? words : href;
  return `[${words.replace(/([[\]])/g, '\\$1')}](${href.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\|/g, '%7C')})`;
}

export interface WriteHelp {
  /** In a table, where a bar ends the cell. */
  cell?: boolean;
  /** Where a link to another OneNote page goes now, or null. */
  follow(href: string, words: string): string | null;
}

/** The runs of a line written as Markdown. A line break inside it stays one. */
export function writeRuns(runs: Run[], help: WriteHelp): string {
  // A space between two words that look the same looks like them.
  const all = runs.map((r) => ({ ...r }));
  all.forEach((r, i) => {
    const [a, b] = [all[i - 1], all[i + 1]];
    if (r.made || r.text.trim() || !a || !b) return;
    r.look = Object.fromEntries(ORDER.filter((k) => a.look[k] && a.look[k] === b.look[k]).map((k) => [k, a.look[k]]));
  });
  const write = (of: Run[], at: number): string => {
    if (at === ORDER.length) return of.map((r) => (r.made || r.look.mono ? r.text : kept(r.text, !!help.cell))).join('');
    const key = ORDER[at];
    const groups: Run[][] = [];
    for (const r of of) {
      const last = groups[groups.length - 1];
      if (last && last[0].look[key] === r.look[key]) last.push(r);
      else groups.push([r]);
    }
    const said = groups.map((g) => write(g, at + 1));
    return groups.map((g, i) => {
      const v = g[0].look[key];
      if (!v || g.every((r) => r.made)) return said[i];
      return said[i].split('\n').map((line, n, lines) => {
        const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line)!;
        if (!words) return line;
        if (key === 'href') return `${before}${link(String(v), words, help.follow)}${after}`;
        const [open, close] = ROUND[key](String(v));
        // "**Note:**the" is not bold to Markdown: the stop goes outside.
        const stop = open.length < 3 && open !== '`' && !after && n === lines.length - 1 && /^[\p{L}\p{N}]/u.test(said[i + 1] ?? '') ? PUNCT.exec(words)?.[0] ?? '' : '';
        const core = stop && stop.length < words.length ? words.slice(0, -stop.length) : words;
        return `${before}${open}${core}${close}${words.slice(core.length)}${after}`;
      }).join('\n');
    }).join('');
  };
  return write(all, 0);
}

/** The runs in some parts of a line. `image` writes a picture, or answers '' for one that isn't words. */
export function runsOf(parts: Part[], look: Look, size: number, image: (p: Part) => string, out: Run[] = []): Run[] {
  for (const p of parts) {
    if (p.tag === '') {
      const text = p.text.replace(/[ \t\r\n]+/g, ' ').replace(/\u00a0/g, ' ');
      if (text) out.push({ text, look, size });
    } else if (p.tag === 'br') out.push({ text: '\n', look: {}, size, made: true });
    else if (p.tag === 'img') {
      const text = image(p);
      if (text) out.push({ text, look: look.href ? { href: look.href } : {}, size, made: true });
    } else if (p.tag !== 'input') runsOf(p.of, lookIn(p, look), points(p.style['font-size'], size), image, out);
  }
  return out;
}

/** The words left out of a run's text, for asking what a line says. */
export const said = (runs: Run[]): string => runs.map((r) => (r.made ? '' : r.text)).join('').replace(/\s+/g, ' ').trim();
