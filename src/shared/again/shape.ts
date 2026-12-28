// The next one like it, begun: the parts the last few all have, in the last one's order, with what is said every time
// kept, what changes every time left open, and what was still open last time at the top. The words are the person's own:
// nothing is made up. Pure; tests/again.test.mjs.

import { daysSaid, sayLike } from '../carry';
import { addDays, isoDay } from '../days';
import { dateOf } from '../hub';
import { dayInTitle, plainFolder, weekOf, type Run } from './runs';

export interface Written {
  path: string;
  title: string;
  day: string;
  text: string;
}
export interface Begun {
  title: string;
  /** Its folder, in the year and month they are kept under. */
  folder: string;
  text: string;
  /** What is still open from the last one. */
  open: string[];
  /** The parts it has. */
  parts: string[];
}

const TASK = /^(\s*(?:[-*+]|\d{1,3}[.)])\s+)\[(.)\]\s+(.*)$/u;
const DONE_MARK = /\s*(?:✅|❌|➕)️?\s*\d{4}-\d{2}-\d{2}/gu;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
/** "Weather: fine", "- **Hours:** 6", "Present:: Tom": a label, and what is written after it. */
const LABEL = /^(\s*(?:[-*+]\s+)?(?:\*\*|__)?[\p{L}][^:|[\]]{0,40}?(?:\*\*|__)?::?(?:\*\*|__)?)\s+(\S.*)$/u;
/** What was said, decided and agreed that day: never carried into the next as if it were standing. */
const THAT_DAY = /^(?:decisions?|decided|actions?|action items?|minutes|summary|transcript|discussion|notes|what was said|said|outcomes?|follow[- ]ups?|next steps?)\b/;
const OPEN_HEAD = 'Still open from last time';

const plain = (s: string): string => s.toLowerCase().replace(/[*_`~]|\[\[(?:[^\]|]+\|)?|\]\]/g, '').replace(/\s+/g, ' ').replace(/[\s:.,;–—-]+$/g, '').trim();
/** Words with the days in them taken out, so "Actions 8 Dec" is "Actions". */
const dayless = (s: string, ref: string): string => {
  let out = s;
  for (const d of daysSaid(s, ref).toReversed()) out = out.slice(0, d.from) + out.slice(d.to);
  return plain(out);
};

interface Part {
  /** The heading line, or null for what is before the first. */
  head: string | null;
  key: string;
  level: number;
  lines: string[];
}
function cut(text: string): { front: string[] | null; body: string[] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[0]?.trim() !== '---') return { front: null, body: lines };
  const end = lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
  return end < 0 ? { front: null, body: lines } : { front: lines.slice(1, end), body: lines.slice(end + 1) };
}
function partsOf(n: Written): Part[] {
  const out: Part[] = [{ head: null, key: '', level: 0, lines: [] }];
  let fence = false;
  for (const l of cut(n.text).body) {
    if (/^\s*(?:```|~~~)/.test(l)) fence = !fence;
    const h = fence ? null : HEADING.exec(l);
    // Its own name over it is written anew.
    if (h && h[1].length === 1 && plain(h[2]) === plain(n.title)) continue;
    if (h) out.push({ head: l, key: dayless(h[2], n.day), level: h[1].length, lines: [] });
    else out.at(-1)!.lines.push(l);
  }
  return out;
}

/** The days in some words moved on by as many as there are between the two notes. */
const moved = (words: string, by: number, ref: string, next: string): string => {
  let out = words;
  for (const d of daysSaid(words, ref).toReversed()) out = out.slice(0, d.from) + sayLike(d.words, isoDay(addDays(dateOf(d.iso), by)), next) + out.slice(d.to);
  return out;
};

/** The name of the next: the last one's, saying its own day, week or number. */
export function nextTitle(last: Pick<Written, 'title' | 'day'>, next: string): string {
  const said = dayInTitle(last.title, last.day);
  if (said) {
    const words = last.title.slice(said.from, said.to);
    const w = weekOf(next);
    const put = /^\d{4}[-\s]?W\d/i.test(words) ? words.replace(/^(\d{4}[-\s]?W)\d{1,2}/i, (_, a: string) => `${a.replace(/^\d{4}/, String(w.year))}${String(w.week).padStart(2, '0')}`)
      : /^week\b/i.test(words) ? words.replace(/\d{1,2}/, String(w.week)).replace(/\d{4}/, String(w.year))
      : sayLike(words, next, last.day);
    return last.title.slice(0, said.from) + put + last.title.slice(said.to);
  }
  const n = /(\d{1,4})(\s*)$/.exec(last.title);
  return n ? `${last.title.slice(0, n.index)}${String(Number(n[1]) + 1).padStart(n[1].length, '0')}` : `${last.title} ${sayLike('5 Feb 2027', next, next)}`;
}

/** The folder of the next: the last one's, with its year and month moved on. */
export function nextFolder(path: string, day: string, next: string): string {
  const segs = path.split('/').slice(0, -1);
  if (plainFolder(segs.join('/')) === segs.join('/')) return segs.join('/');
  const [y, m] = day.split('-');
  const [ny, nm] = next.split('-');
  const long = (iso: string, how: 'long' | 'short') => dateOf(iso).toLocaleDateString('en-AU', { month: how });
  return segs.map((s) => (s === y ? ny : s === m ? nm : s === `${y}-${m}` ? `${ny}-${nm}`
    : s.replace(new RegExp(`\\b${long(day, 'long')}\\b`, 'i'), long(next, 'long')).replace(new RegExp(`\\b${long(day, 'short')}\\b`, 'i'), long(next, 'short')).replace(new RegExp(`^${m}(?=\\s|-)`), nm).replace(new RegExp(`\\b${y}\\b`), ny))).join('/');
}

/** The properties of the last, with its day moved on; one that is different every time is left for the person. */
function frontOf(last: Written, rest: readonly Written[], by: number, next: string): string[] {
  const front = cut(last.text).front;
  if (!front) return [];
  const blocks = (lines: readonly string[]) => {
    const out: { key: string; lines: string[] }[] = [];
    for (const l of lines) {
      const k = /^([^\s:#][^:]*):/.exec(l);
      if (k) out.push({ key: k[1].trim().toLowerCase(), lines: [l] });
      else out.at(-1)?.lines.push(l);
    }
    return out;
  };
  const others = rest.map((n) => new Map(blocks(cut(n.text).front ?? []).map((b) => [b.key, b.lines.join('\n').trim()])));
  const kept: string[] = [];
  for (const b of blocks(front)) {
    // What belongs to that one alone.
    if (/^(?:id|uid|created|updated|modified|recording|audio|transcript|event|event[-_ ]?id|summary|aliases?|status|health)$/.test(b.key)) continue;
    const said = b.lines.join('\n').trim();
    const same = others.filter((o) => o.get(b.key) === said).length;
    const value = b.lines[0].slice(b.lines[0].indexOf(':') + 1).trim();
    if (daysSaid(value, last.day).some((d) => d.iso === last.day)) kept.push(...b.lines.map((l) => moved(l, by, last.day, next)));
    else if (!others.length || same * 2 >= others.length) kept.push(...b.lines);
    else if (/^(?:attendees|people|present|with|who|project|area|series|location|where|time|start|end)$/.test(b.key)) kept.push(...b.lines);
    else if (others.filter((o) => o.has(b.key)).length * 2 >= others.length) kept.push(`${b.lines[0].slice(0, b.lines[0].indexOf(':') + 1)}`);
  }
  return kept;
}

/** The next of a run, begun from its last few. `most`: how many to go by. */
export function beginNext(run: Pick<Run, 'next'>, written: readonly Written[], most = 4): Begun {
  const all = written.toSorted((a, b) => a.day.localeCompare(b.day)).slice(-most);
  const last = all.at(-1)!;
  const rest = all.slice(0, -1);
  const by = Math.round((dateOf(run.next).getTime() - dateOf(last.day).getTime()) / 86_400_000);
  const title = nextTitle(last, run.next);
  const parts = partsOf(last);
  const others = rest.map(partsOf);
  const need = (n: number) => Math.max(1, Math.ceil(n * 0.6));
  /** How many of the others have it. */
  const have = (is: (of: Part[]) => boolean) => others.filter(is).length;
  const often = (is: (of: Part[]) => boolean) => !others.length || have(is) >= need(others.length);

  const open: string[] = [];
  const out: string[] = [];
  const named: string[] = [];
  const put = (p: Part, from: Part[][]) => {
    const kept: string[] = [];
    const ofDay = THAT_DAY.test(p.key);
    const same = (is: (lines: string[]) => boolean) => !ofDay && (!from.length || from.filter((of) => of.some((x) => x.key === p.key && is(x.lines))).length >= need(from.length));
    let table = false;
    for (const l of p.lines) {
      const words = l.trim();
      const task = TASK.exec(l);
      if (/^\s*\|/.test(l)) {
        const cells = words.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
        const first = plain(cells[0]);
        const line = words.replace(/\s+/g, '');
        // The heads and the rule under them; then each row that is there every time, with what is written in it left open.
        if (!table || /^[\s|:-]+$/.test(words)) kept.push(l);
        else if (first && same((o) => o.some((x) => x.trim().replace(/\s+/g, '') === line))) kept.push(l);
        else if (first && from.length && same((o) => o.some((x) => /^\s*\|/.test(x) && plain(x.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/)[0]) === first))) kept.push(`| ${cells.map((c, i) => (i ? '' : c)).join(' | ')} |`);
        table = true;
        continue;
      }
      table = false;
      if (!words) { kept.push(''); continue; }
      if (task) {
        const own = plain(task[3].replace(DONE_MARK, '').replace(/\s*[📅⏳🛫]️?\s*\d{4}-\d{2}-\d{2}/gu, ''));
        const every = from.length > 0 && same((o) => o.some((x) => { const t = TASK.exec(x); return !!t && plain(t[3].replace(DONE_MARK, '').replace(/\s*[📅⏳🛫]️?\s*\d{4}-\d{2}-\d{2}/gu, '')) === own; }));
        if (every) kept.push(`${task[1]}[ ] ${moved(task[3].replace(DONE_MARK, '').replace(/([📅⏳🛫]️?\s*)(\d{4}-\d{2}-\d{2})/gu, (_, a: string, d: string) => a + isoDay(addDays(dateOf(d), by))), 0, last.day, run.next)}`);
        else if (task[2] === ' ' && !/^\s/.test(l)) open.push(task[3].replace(/\s*[🆔⛔]️?\s*[\w-]+/gu, '').replace(/\s*[📅⏳🛫]️?\s*\d{4}-\d{2}-\d{2}/gu, '').replace(/\s*\[\w+::[^\]]*\]/g, '').trim());
        continue;
      }
      if (from.length && same((o) => o.some((x) => plain(x) === plain(words)))) { kept.push(l); continue; }
      const label = LABEL.exec(l);
      if (label && from.length && same((o) => o.some((x) => { const m = LABEL.exec(x) ?? /^(\s*(?:[-*+]\s+)?[^:]{1,42}::?(?:\*\*|__)?)\s*$/u.exec(x); return !!m && plain(m[1]) === plain(label[1]); }))) kept.push(label[1]);
    }
    // What was kept, without the holes left by what wasn't.
    const body = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (p.head) (out.push(moved(p.head, by, last.day, run.next)), named.push(p.head.replace(/^#+\s+/, '')));
    if (body) out.push(body);
  };
  for (const p of parts) {
    if (p.head && plain(p.key) === plain(OPEN_HEAD)) {
      for (const l of p.lines) { const t = /^\s*[-*+]\s+(?:\[ \]\s+)?(.+)$/.exec(l); if (t && !/^\s*[-*+]\s+\[[^ ]\]/.test(l)) open.push(t[1].trim()); }
      continue;
    }
    if (p.head && !often((of) => of.some((x) => x.key === p.key))) {
      // A part of that day only: what was left open in it still counts.
      for (const l of p.lines) { const t = TASK.exec(l); if (t && t[2] === ' ' && !/^\s/.test(l)) open.push(t[3].replace(/\s*[📅⏳🛫🆔⛔]️?\s*[\w-]+/gu, '').trim()); }
      continue;
    }
    put(p, others);
  }
  // A part they nearly always have, which the last one went without.
  for (const p of others.at(-1) ?? []) if (p.head && !parts.some((x) => x.key === p.key) && p.key !== plain(OPEN_HEAD) && have((of) => of.some((x) => x.key === p.key)) >= Math.max(2, need(others.length))) put(p, others.slice(0, -1));

  const front = frontOf(last, rest, by, run.next);
  const still = [...new Set(open.filter(Boolean))].slice(0, 30);
  const top = cut(last.text).body.find((l) => l.trim());
  const text = [
    ...(front.length ? ['---', ...front, '---', ''] : []),
    ...(top && HEADING.exec(top)?.[1].length === 1 && plain(HEADING.exec(top)![2]) === plain(last.title) ? [`# ${title}`, ''] : []),
    ...(still.length ? [`## ${OPEN_HEAD}`, '', ...still.map((s) => `- ${s}`), '', `From [[${last.title}]].`, ''] : []),
    out.join('\n\n'),
  ].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  return { title, folder: nextFolder(last.path, last.day, run.next), text, open: still, parts: named };
}
