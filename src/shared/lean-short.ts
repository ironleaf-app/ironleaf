// The short version, to keep: what is left of a leant-back note as Markdown of its own, and as a callout called "In short" at
// the top of the note. The person's own words, only fewer. Pure; tests/lean.test.mjs.

import { frontMatterRange } from './frontmatter';
import { cellsOf } from './lean-cut';
import { IN_SHORT, type Lean } from './lean';

const MARKS = ['**', '__', '~~', '==', '`'];
const TAGS = ['span', 'mark', 'u', 'sub', 'sup', 'small', 'kbd'];

/** A sentence out of the middle of bold words has half its marks: a mark with no partner goes. */
function balanced(s: string): string {
  let out = s;
  for (const m of MARKS) if ((out.split(m).length - 1) % 2) out = out.replaceAll(m, '');
  for (const t of TAGS) {
    const open = out.match(new RegExp(`<${t}[ >]`, 'gi'))?.length ?? 0;
    if (open !== (out.match(new RegExp(`</${t}>`, 'gi'))?.length ?? 0)) out = out.replace(new RegExp(`</?${t}(?: [^<>]{0,300})?>`, 'gi'), '');
  }
  if ((out.replaceAll('**', '').match(/(?<![\w*\\])\*(?=\S)|(?<=\S)\*(?![\w*])/g)?.length ?? 0) % 2) out = out.replace(/(?<!\*)\*(?!\*)/g, '');
  return out;
}

/** A tick-box: in the short version it would be a second job. */
const BOX = /^\[[ xX]\][ \t]*/;
const LINE_ID = / \^[\w-]{1,64}[ \t]*$/;

/** The kept words of one block, on one line, with their marks. */
function said(note: Lean, keep: Uint8Array, at: number): string {
  const b = note.blocks[at];
  const parts: string[] = [];
  for (let i = b.first; i < b.last; i++) if (keep[i] && note.pieces[i].count) parts.push(note.text.slice(...b.spans[i - b.first]).replace(LINE_ID, '').replace(/\r?\n[ \t]*(?:>[ \t]?)*/g, ' ').trim());
  return balanced(parts.join(' ')).trim();
}

/** The table's names, its rule and the rows that stay; nothing when only its names would. */
function table(note: Lean, keep: Uint8Array, at: number): string[] {
  const b = note.blocks[at];
  const rows = b.spans.map(([from, to]) => note.text.slice(from, to).trim()).filter((_, i) => !i || keep[b.first + i]);
  return rows.length > 1 ? [rows[0], `|${cellsOf(rows[0]).map(() => ' --- |').join('')}`, ...rows.slice(1)] : [];
}

/** The rows that stay, each as a line with its columns' names in it: a table isn't drawn in a callout while it is written. */
function rowLines(note: Lean, keep: Uint8Array, at: number): string[] {
  const [names, ...rows] = table(note, keep, at).map((r) => cellsOf(r).map((c) => c.replace(/<br\s*\/?>/gi, ' ').replace(BOX, '').trim()));
  return rows.slice(1).map(([first, ...cells]) => `- ${[first, cells.flatMap((c, i) => (c ? [`${names[i + 1] ?? ''} ${c}`.trim()] : [])).join(', ')].filter(Boolean).join(': ')}`);
}

/** What is left as a page of its own. */
export function leftOf(note: Lean, keep: Uint8Array): string {
  const out: string[] = [];
  let last = '';
  note.blocks.forEach((b, at) => {
    const words = b.kind === 'row' ? '' : said(note, keep, at);
    const lines = b.kind === 'row' ? table(note, keep, at) : [words];
    if (!lines[0]) return;
    const item = b.kind === 'task' || !!b.item;
    if (b.kind === 'heading') lines[0] = `${'#'.repeat(b.level)} ${words}`;
    else if (b.kind === 'title') lines[0] = `**${words.replaceAll('**', '')}**`;
    else if (b.kind === 'task') lines[0] = `- [${b.mark}] ${words}`;
    else if (item) lines[0] = `- ${words}`;
    if (out.length && !(item && last === 'item')) out.push('');
    out.push(...lines);
    last = item ? 'item' : b.kind;
  });
  return out.join('\n');
}

/** What is left as lines for the callout: a list under each heading, the headings bold so the list of what is in the note
 *  stays as it was. A job is a plain line here: the job itself is further down, and is there once. */
export function linesOf(note: Lean, keep: Uint8Array): string {
  const out: string[] = [];
  let over: { level: number; words: string }[] = [];
  const headings = () => {
    if (over.length) out.push(...(out.length ? [''] : []), `**${over.map((h) => h.words).join(' › ')}**`);
    over = [];
  };
  note.blocks.forEach((b, at) => {
    const words = b.kind === 'row' ? '' : said(note, keep, at).replace(BOX, '');
    if (b.kind === 'heading' || b.kind === 'title') {
      // The note's name stands right above the callout.
      const name = b.level === 1 && !out.length && !over.length && b.kind === 'heading';
      if (!words || name) return;
      const level = b.kind === 'heading' ? b.level : 7;
      if (over.length && over.at(-1)!.level >= level) headings();
      return void over.push({ level, words: words.replaceAll('**', '') });
    }
    const lines = b.kind === 'row' ? rowLines(note, keep, at) : words ? [`- ${words}`] : [];
    if (!lines.length) return;
    headings();
    out.push(...lines);
  });
  headings();
  return out.join('\n');
}

const HEAD = /^ {0,3}>[ \t]?\[!(?:summary|abstract|tldr)\][+-]?[ \t]+/i;

/** The lines the short version at the top of a note takes up, if it has one: from the first, up to but not including the last. */
function shortAt(lines: readonly string[]): [number, number] | null {
  const from = lines.findIndex((l) => HEAD.test(l) && IN_SHORT.test(l.replace(HEAD, '')));
  if (from < 0) return null;
  let to = from + 1;
  while (to < lines.length && /^ {0,3}>/.test(lines[to])) to++;
  return [from, to];
}

/** The note with what is left put at its top, under its name and its details; the short version that was there is replaced.
 *  `day` is how the day is said: "10 December 2026". */
export function putAtTop(text: string, left: string, day: string): string {
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const made = [`> [!summary] In short, ${day}`, ...left.split('\n').map((l) => `> ${l}`.trimEnd())];
  const front = frontMatterRange(text)?.to ?? 0;
  const lines = text.slice(front).split(/\r?\n/);
  const old = shortAt(lines);
  if (old) lines.splice(old[0], old[1] - old[0], ...made);
  else {
    let at = lines.findIndex((l) => l.trim());
    if (at < 0) at = lines.length;
    // Its name, when the note starts with it, stays first.
    if (/^#[ \t]+\S/.test(lines[at] ?? '')) {
      at++;
      if (lines[at]?.trim()) lines.splice(at, 0, '');
      at = Math.min(at + 1, lines.length);
      while (at < lines.length && !lines[at].trim()) at++;
    }
    lines.splice(at, 0, ...made, '');
  }
  return text.slice(0, front) + lines.join(end);
}

/** The headings a line stands under, outermost first. `line` is counted from 0. */
export function trailTo<T extends { level: number; line: number }>(heads: readonly T[], line: number): T[] {
  const out: T[] = [];
  for (const h of heads) {
    if (h.line > line) break;
    while (out.length && out.at(-1)!.level >= h.level) out.pop();
    out.push(h);
  }
  return out;
}
