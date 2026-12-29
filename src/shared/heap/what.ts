// What some words brought in from outside are: an email with its lines at the top, a chat with names and times, a table, or
// just words. Each is read as what it is, a sentence at a time, with who said it and when. Pure; tests/find-more.test.mjs.

import { isoDay, readDay } from '../days';
import { senderName } from '../email-file';
import { frontEnd } from '../work-meetings';

export type HeapIs = 'email' | 'chat' | 'table' | 'words';
/** One sentence of it, and who said it. */
export interface Said {
  line: number;
  words: string;
  who: string;
  /** The day it was said, when that is known. */
  day?: string;
  /** It stands after its writer's name at the foot. */
  foot?: true;
}
export interface Heap {
  is: HeapIs;
  from: string;
  to: string;
  subject: string;
  /** The day it was written, when it says. */
  day?: string;
  said: Said[];
  /** A table's rows under its headings. */
  table?: { head: string[]; rows: { line: number; cells: string[] }[] };
}

const HEADER = /^\s*(?:>\s?)?\*{0,2}(from|to|sent|date|subject|cc|bcc|reply-to)\s*:\*{0,2}\s*(.*)$/i;
const FORWARDED = /^\s*(?:-{2,}\s*)?(?:forwarded message|begin forwarded message|original message)\b.*$/i;
const OLDER = /^\s*(?:on\b.{6,140}\bwrote:|-{3,}\s*original message\s*-{3,}|_{10,}|.{2,80}\b(?:wrote|schrieb)\s*:)\s*$/i;
const FAREWELL = /^\s*(?:(?:kind|warm|best|many|with)\s+)?(?:regards|wishes|cheers|thanks(?:\s+(?:again|so much|heaps|in advance|a lot))?|thank\s+you|sincerely|yours(?:\s+\w+)?|all the best|talk soon|take care|see you(?:\s+\w+)?|love|ta)\s*[,.!–—-]*\s*$/i;
const SIGNED = /^\s*(?:--\s*$|sent from my\b|get outlook for\b)/i;
const LIST = /^\s*(?:[-*+•◦▪]|\d{1,2}[.)]|[a-z][.)])\s+/;

const dayOf = (s: string, near?: Date): string | undefined => {
  const words = s.replace(/^\s*(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '').replace(/[,\s]+(?:at\s+)?\d{1,2}[:.]\d{2}.*$/i, '').replace(/\s+[+-]\d{4}.*$/, '');
  const day = readDay(words, near) ?? readDay(s, near);
  // It was written already: one with no year is the last there was.
  if (day && near && day > near && !/\d{4}|[/.-]\d{2}\s*$/.test(words)) day.setFullYear(day.getFullYear() - 1);
  return day ? isoDay(day) : undefined;
};

/** Sentences out of lines, with lines that were only broken to fit put back together. */
export function sentences(lines: readonly string[], from: number, who: string, day?: string): Said[] {
  const out: Said[] = [];
  let held: { line: number; words: string } | null = null;
  const put = () => {
    if (!held) return;
    const { line, words } = held;
    held = null;
    for (const s of words.split(/(?<=[.!?…])["”’)]*\s+(?=["“‘(]?[\p{Lu}\d@])/u)) if (/[\p{L}\d]/u.test(s)) out.push({ line, words: s.trim(), who, ...(day && { day }) });
  };
  lines.forEach((raw, i) => {
    const l = raw.replace(/\u00a0/g, ' ').trimEnd();
    if (!l.trim()) return put();
    const own = LIST.test(l) || /^\s*(?:#{1,6}\s|\|)/.test(l);
    const last = held?.words ?? '';
    // A line broken by the width of a mail program goes on in the next: it was long, and nothing ended it.
    const goesOn = !!held && !own && !/[.!?:;…]["”’)]*$/.test(last) && (lines[i - 1]?.length ?? 0) > 54 && /^\s*[\p{Ll}\d(“"$]/u.test(l);
    if (goesOn) held = { line: held!.line, words: `${last} ${l.trim()}` };
    else {
      put();
      held = { line: from + i, words: l.replace(LIST, '').replace(/^\s*(?:#{1,6}|>)\s*/, '').replace(/\*\*|__/g, '').trim() };
    }
  });
  put();
  return out;
}

/** The lines somebody wrote themselves: not the older messages under them, and what follows their name marked as the foot. */
function ownPart(lines: readonly string[], from: number): { body: string[]; foot: number } {
  const body: string[] = [];
  let foot = -1;
  for (let i = from; i < lines.length; i++) {
    const l = lines[i];
    if (i > from && (OLDER.test(l) || FORWARDED.test(l) || (HEADER.test(l) && HEADER.test(lines[i + 1] ?? '')))) break;
    if (foot < 0 && (SIGNED.test(l) || (FAREWELL.test(l) && lines.slice(i + 1).some((x) => x.trim())))) foot = i - from;
    // A line said after the name is still said: "PS could you bring the key".
    if (foot >= 0 && /^\s*p\.?\s?s\.?[\s:,–—-]/i.test(l)) foot = -2;
    body.push(/^\s*>/.test(l) ? '' : l);
  }
  return { body, foot: foot < 0 ? body.length : foot };
}

function headers(lines: readonly string[], from: number): { of: Map<string, string>; end: number } {
  const of = new Map<string, string>();
  let i = from;
  let gap = 0;
  for (; i < Math.min(lines.length, from + 24); i++) {
    const m = HEADER.exec(lines[i]);
    if (m) (of.set(m[1].toLowerCase(), m[2].trim()), (gap = 0));
    else if (!lines[i].trim()) { if (of.size && ++gap > 0) break; }
    // A long list of names runs on under its heading.
    else if (!of.size || !/^\s+\S|[;,]\s*$/.test(`${lines[i]}${lines[i - 1] ?? ''}`)) break;
  }
  return { of, end: i };
}

function emailIn(lines: readonly string[], now: Date): Heap | null {
  let start = lines.findIndex((l) => l.trim());
  if (start < 0) return null;
  const read = (at: number): Heap | null => {
    const { of, end } = headers(lines, at);
    if (!of.has('from') || of.size < 2) return null;
    const day = dayOf(of.get('sent') ?? of.get('date') ?? '', now);
    const who = senderName(of.get('from')!) || of.get('from')!;
    const { body, foot } = ownPart(lines, end);
    const said = sentences(body, end, who, day);
    return { is: 'email', from: who, to: of.get('to') ?? '', subject: (of.get('subject') ?? '').replace(/^(?:(?:re|fwd?)\s*:\s*)+/i, ''), ...(day && { day }), said: said.map((s) => (s.line >= end + foot ? { ...s, foot: true as const } : s)) };
  };
  const top = read(start);
  // Passed on with nothing said, or a word or two: what was passed on is what it is.
  const within = lines.findIndex((l, i) => i >= start && FORWARDED.test(l));
  if (within >= 0 && (!top || top.said.filter((s) => !s.foot).reduce((n, s) => n + s.words.split(/\s+/).length, 0) < 14)) {
    start = lines.findIndex((l, i) => i > within && HEADER.test(l));
    const inner = start > 0 ? read(start) : null;
    if (inner) return inner;
  }
  if (top) return top;
  // As a mailbox on the web copies it: the name with its address, then the day.
  const m = /^\s*(.{2,60}?)\s*<([^<>\s]+@[^<>\s]+)>\s*(.*)$/.exec(lines[start]);
  if (!m) return null;
  const near = lines.slice(start, start + 4).join(' ');
  const at = lines.findIndex((l, i) => i > start && i < start + 5 && /^\s*to\s+\S/i.test(l));
  const day = dayOf(/\b(?:\d{1,2}\s+[a-z]{3,9}\s*\d{0,4}|[a-z]{3,9}\s+\d{1,2}(?:,?\s+\d{4})?)\b/i.exec(near.slice(m[0].length - m[3].length))?.[0] ?? '', now);
  if (!day && at < 0) return null;
  const end = at > 0 ? at + 1 : start + 2;
  const { body, foot } = ownPart(lines, end);
  return { is: 'email', from: m[1].replace(/^["']|["']$/g, ''), to: at > 0 ? lines[at].replace(/^\s*to\s+/i, '') : '', subject: '', ...(day && { day }), said: sentences(body, end, m[1], day).map((s) => (s.line >= end + foot ? { ...s, foot: true as const } : s)) };
}

const CLOCK = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[aApP]\.?[mM]\.?)?`;
const DATE = String.raw`(?:\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\.?(?:\s+\d{4})?|[A-Za-z]{3,9}\.?\s+\d{1,2}(?:,?\s+\d{4})?)`;
const NAME = String.raw`[\p{L}+~][^:\[\]\n]{0,38}?`;
const LINES: readonly { re: RegExp; read(m: RegExpExecArray): { who: string; day: string; words: string } }[] = [
  { re: new RegExp(String.raw`^\u200e?\[?(${DATE}),?\s+${CLOCK}\]?\s*(?:[-–]\s*)?(${NAME}):\s*(.*)$`, 'iu'), read: (m) => ({ day: m[1], who: m[2], words: m[3] }) },
  { re: new RegExp(String.raw`^\[(?:(${DATE}),?\s+)?${CLOCK}\]\s*(${NAME})(?::\s*(.*))?$`, 'iu'), read: (m) => ({ day: m[1] ?? '', who: m[2], words: m[3] ?? '' }) },
  { re: new RegExp(String.raw`^(\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,3})\s+\[?(?:([Tt]oday|[Yy]esterday|${DATE}|[A-Za-z]+day)(?:\s+at)?,?\s+)?${CLOCK}\]?$`, 'u'), read: (m) => ({ who: m[1], day: m[2] ?? '', words: '' }) },
];
const LEFT_OUT = /(?:<media omitted>|\b(?:image|video|audio|sticker|gif|document) omitted\b|end-to-end encrypted|created (?:this )?group|joined using|changed the (?:subject|group)|this message was deleted|missed (?:voice|video) call)/i;

function chatIn(lines: readonly string[], now: Date): Heap | null {
  const got: { line: number; who: string; day?: string; words: string[] }[] = [];
  let hits = 0;
  lines.forEach((raw, line) => {
    const l = raw.replace(/[\u202f\u00a0]/g, ' ').trim();
    if (!l) return;
    for (const f of LINES) {
      const m = f.re.exec(l);
      if (!m) continue;
      const { who, day, words } = f.read(m);
      if (HEADER.test(`${who}:`)) break;
      hits++;
      const iso = /^today$/i.test(day) ? isoDay(now) : day ? dayOf(day, now) : got.at(-1)?.day;
      got.push({ line, who: who.replace(/^~\s*/, '').trim(), ...(iso && { day: iso }), words: words.trim() ? [words.trim()] : [] });
      return;
    }
    got.at(-1)?.words.push(l);
  });
  // Names with a colon and no times: a chat only when most of its lines have one, and few names between them.
  if (hits < 3) {
    const named = lines.flatMap((l, line) => { const m = /^\s*(\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,2}):\s+(\S.*)$/u.exec(l); return m ? [{ line, who: m[1], words: [m[2]] }] : []; });
    const full = lines.filter((l) => l.trim()).length;
    const who = new Set(named.map((n) => n.who));
    if (named.length < 4 || named.length < full * 0.7 || who.size < 2 || who.size > named.length / 2) return null;
    got.splice(0, got.length, ...named);
  }
  if (new Set(got.map((g) => g.who)).size < 2 && hits < 3) return null;
  const said = got.flatMap((g) => sentences(g.words, 0, g.who, g.day).map((s) => ({ ...s, line: g.line }))).filter((s) => !LEFT_OUT.test(s.words));
  return said.length ? { is: 'chat', from: '', to: '', subject: '', ...(got.at(-1)?.day && { day: got.at(-1)!.day }), said } : null;
}

function tableIn(lines: readonly string[]): Heap | null {
  const full = lines.map((l, line) => ({ l, line })).filter((x) => x.l.trim());
  if (full.length < 3) return null;
  const cut = (by: RegExp) => full.map(({ l, line }) => ({ line, cells: (by.source === '\\t' ? l : l.trim().replace(/^\||\|$/g, '')).split(by).map((c) => c.trim().replace(/^"|"$/g, '')) }));
  const rule = (r: { cells: string[] }) => r.cells.every((c) => /^:?-{2,}:?$/.test(c));
  for (const by of [/(?<!\\)\|/, /\t/, /,(?=(?:[^"]*"[^"]*")*[^"]*$)/]) {
    const rows = cut(by).filter((r) => !rule(r));
    const wide = rows[0]?.cells.length ?? 0;
    if (wide < 2 || (by.source.startsWith(',') && wide < 3)) continue;
    if (rows.filter((r) => Math.abs(r.cells.length - wide) <= (by.source.startsWith(',') ? 0 : 1)).length < rows.length * 0.8) continue;
    const head = rows[0].cells;
    // The first line names the columns, or there are none: words, short, and no day or sum among them.
    if (head.some((h) => h.length > 40 || /\d{2,}|\$/.test(h)) || head.filter((h) => /\p{L}/u.test(h)).length < 2) continue;
    return { is: 'table', from: '', to: '', subject: '', said: [], table: { head, rows: rows.slice(1).map((r) => ({ line: r.line, cells: head.map((_, i) => r.cells[i] ?? '') })) } };
  }
  return null;
}

/** What it is, and what was said in it. `now`: today, for days that say no year. */
export function heapOf(text: string, now: Date): Heap {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const front = /^---\n/.test(text) ? frontEnd(lines) : 0;
  const own = front ? lines.map((l, i) => (i < front ? '' : l)) : lines;
  return emailIn(own, now) ?? tableIn(own) ?? chatIn(own, now) ?? wordsIn(own);
}
/** Just words. A message with nothing over it still says at its foot who wrote it. */
function wordsIn(lines: readonly string[]): Heap {
  const { body, foot } = ownPart(lines, 0);
  const name = lines.slice(foot + 1).find((l) => l.trim())?.trim().replace(/[,.]$/, '') ?? '';
  const from = foot < body.length && /^\p{Lu}[\p{L}’'-]*(?:\s+\p{Lu}[\p{L}’'-]*){0,3}$/u.test(name) ? name : '';
  // With no name under it, what looks like a foot is only a line that says thanks.
  return { is: 'words', from, to: '', subject: '', said: sentences(from ? body : lines.map((l) => (/^\s*>/.test(l) ? '' : l)), 0, from).map((s) => (from && s.line >= foot ? { ...s, foot: true as const } : s)) };
}
