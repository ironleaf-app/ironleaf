// What was sent, kept on this PC, and how it is said: who it went to, who is back, a nudge to copy, and the answers of
// everyone side by side as one table. Pure.

import type { Answers, AskedThere } from './send-answers';
import { answerWords, dayInWords, type GapKind } from './send-gaps';
import type { GapsAsked, SentNote } from './send-note';
import { ticksIn } from './send-note';
import type { MayDo } from './send-page';
import { oneLine, wordsForNote } from './send-safe';
import { amountOf, gridOf, totalOf, writeGrid } from './table-edit';
import { plural } from './words';

export interface SentPerson {
  /** The name their file carries inside; each file has its own. */
  id: string;
  /** '' for one file that anybody may fill in. */
  name: string;
  /** Its file's name, and once it is made, where that file is on this PC. */
  file: string;
}

export interface CameBack {
  person: string;
  /** Who it says it is from, made safe to show. */
  name: string;
  /** When it was opened here. */
  got: string;
  answers: Answers;
  /** Pencils dealt with, by key: "g3" was rubbed out, "+g3" kept. */
  settled: string[];
}

export interface SendRecord {
  v: 1;
  id: string;
  note: string;
  title: string;
  sent: string;
  /** The day it is needed by, or ''. */
  by: string;
  may: MayDo;
  gaps: GapsAsked;
  /** The note's words as they were sent. */
  text: string;
  people: SentPerson[];
  back: CameBack[];
  /** When waiting was called off. */
  stopped?: string;
}

/** What the window hands over to be saved: what to keep, and a page for each person. */
export interface ToSend {
  record: SendRecord;
  pages: string[];
}
export interface SendMade {
  record: SendRecord;
  /** Whether the files can be put on the clipboard here. */
  copies: boolean;
}
/** What a file that came back turned out to be. */
export type SendTaken =
  | { kind: 'known'; record: SendRecord; name: string; again: boolean; missing: boolean }
  | { kind: 'stranger'; answers: Answers; there: AskedThere }
  | { kind: 'no'; why: string; words: string };

/** Everyone it went to by name who hasn't answered. */
export const stillOut = (r: SendRecord): SentPerson[] => r.people.filter((p) => p.name && !r.back.some((b) => b.person === p.id));
export const isOpen = (r: SendRecord): boolean => r.people.some((p) => !p.name);
/** Whether there is still somebody to wait for. */
export const isOut = (r: SendRecord): boolean => !r.stopped && (isOpen(r) || stillOut(r).length > 0);

/** First names, where they are enough to tell people apart. */
export function shortNames(names: readonly string[]): string[] {
  const first = names.map((n) => n.split(' ')[0]);
  return names.map((n, i) => (first.filter((f) => f.toLowerCase() === first[i].toLowerCase()).length > 1 || /^(?:someone|the|dr|mr|mrs|ms|mx|unit)$/i.test(first[i]) ? n : first[i]));
}

/** "Sam, Priya and 6 others" */
export function namesSaid(names: readonly string[], most = 3): string {
  const said = shortNames(names);
  if (said.length <= most) return said.length < 2 ? (said[0] ?? '') : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`;
  return `${said.slice(0, most - 1).join(', ')} and ${plural(said.length - most + 1, 'other')}`;
}

const localDay = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** "Fri 11 Dec", with its year when it isn't this one. */
export const daySaid = (day: string, today: string): string => dayInWords(day, day.slice(0, 4) !== today.slice(0, 4));

/** What the note says over itself while it is out. `today` is 2026-12-10. */
export function sentSaid(r: SendRecord, today: string): { sent: string; back: string; late: boolean } {
  const names = r.people.filter((p) => p.name).map((p) => p.name);
  const whom = names.length ? namesSaid(names) : 'anyone with the file';
  const late = !!r.by && r.by < today && isOut(r);
  const by = r.by ? `, ${late ? 'was needed by' : 'needed by'} ${daySaid(r.by, today)}` : '';
  const n = r.back.length;
  const all = names.length > 0 && !stillOut(r).length;
  const back = !n ? (names.length === 1 ? 'Not back yet.' : 'None are back yet.') : all && names.length === 1 ? 'It’s back.' : all ? (n === 2 ? 'Both are back.' : `All ${n} are back.`) : n === 1 ? `${shortNames([...new Set([r.back[0].name, ...names])])[0]} is back.` : `${n} are back.`;
  return { sent: `Sent to ${whom} on ${daySaid(localDay(r.sent), today)}${by}.`, back, late };
}

export interface Letter {
  subject: string;
  body: string;
}

/** An e-mail's words to go with the file. */
export function letterFor(r: Pick<SendRecord, 'title' | 'by' | 'people'>, from: string, today: string, to = ''): Letter {
  const hello = to ? `Hi ${to.split(' ')[0]},` : 'Hello,';
  return {
    subject: `${r.title}: can you fill this in?`,
    body: `${hello}\n\nCould you fill in the page that’s with this e-mail? Open it in your browser, type your answers, press Save my answers at the foot, then send me the new file it makes${r.by ? ` by ${daySaid(r.by, today)}` : ''}. There is nothing to install or sign in to.\n\nThank you${from ? `,\n${from}` : ''}`,
  };
}

/** A line to send somebody who hasn't answered. */
export function nudgeFor(r: SendRecord, from: string, today: string): string {
  const out = stillOut(r).map((p) => p.name);
  const hello = out.length === 1 ? `Hi ${out[0].split(' ')[0]}, just` : 'Hello, just';
  const by = r.by ? (r.by < today ? ` It was needed by ${daySaid(r.by, today)}.` : ` It’s needed by ${daySaid(r.by, today)}.`) : '';
  return `${hello} a nudge about “${r.title}”: could you fill in the page I sent and send back the file it makes?${by} Thank you${from ? `, ${from.split(' ')[0]}` : ''}`;
}

interface Asked {
  label: string;
  kind: GapKind | 'tick';
  /** What one person said, in words. */
  of(a: Answers): string;
  /** Choices one person made, to be counted. */
  picks(a: Answers): string[];
  /** Whether anybody has answered it. */
  told: boolean;
}

/** Everything that was asked, a row of a sheet somebody could sign counted as one thing for each of its columns. */
function askedIn(note: SentNote, back: readonly CameBack[]): Asked[] {
  const out: Asked[] = [];
  const told = (ids: string[]): boolean => back.some((b) => ids.some((id) => b.answers.gaps[id] !== undefined || b.answers.ticks[id] !== undefined));
  const sheets = new Map<string, string[]>();
  for (const g of note.gaps) {
    if (g.fresh) {
      const label = g.label.replace(/ \d+(?: \(\d+\))?$/, '');
      const ids = sheets.get(label);
      if (ids) ids.push(g.id);
      else {
        const mine = [g.id];
        sheets.set(label, mine);
        out.push({ label, kind: 'words', of: (a) => mine.map((id) => a.gaps[id]).filter((v): v is string => typeof v === 'string').join('; '), picks: () => [], get told() { return told(mine); } });
      }
      continue;
    }
    out.push({
      label: g.label,
      kind: g.kind,
      of: (a) => (a.gaps[g.id] === undefined ? '' : answerWords(g.kind, a.gaps[g.id])),
      picks: (a) => (g.choices.length ? [a.gaps[g.id] ?? []].flat() : []),
      told: told([g.id]),
    });
  }
  for (const t of ticksIn(note)) {
    out.push({ label: t.label, kind: 'tick', of: (a) => ((a.ticks[t.id] ?? t.on) ? 'Yes' : 'No'), picks: () => [], told: told([t.id]) });
  }
  return out;
}

/** What everyone said to one thing, put together: a total, a count of each choice, how many ticked it. */
function together(q: Asked, back: readonly CameBack[]): string {
  const said = back.map((b) => q.of(b.answers));
  if (q.kind === 'tick') return `${said.filter((s) => s === 'Yes').length} of ${said.length}`;
  const counts = new Map<string, number>();
  for (const b of back) for (const c of q.picks(b.answers)) counts.set(c, (counts.get(c) ?? 0) + 1);
  if (counts.size) return [...counts].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(', ');
  const given = said.filter(Boolean);
  if (given.length < 2 || !given.every((s) => amountOf(s)) || (q.kind !== 'number' && given.some((s) => /^0\d|\d{6}/.test(s)))) return '';
  const total = totalOf({ ...gridOf([[q.label], ...given.map((s) => [s]), ['']]), totals: { 0: 'total' } }, 0, 'total');
  if (!given.some((s) => /[$£€¥]/.test(s))) return total;
  // Prices for the same thing are to be compared before they are added up.
  const order = [...given].sort((a, b) => amountOf(a)!.n - amountOf(b)!.n);
  return amountOf(order[0])!.n === amountOf(order.at(-1)!)!.n ? total : `${order[0]} to ${order.at(-1)}, together ${total}`;
}

export type SideShape = 'people' | 'questions';
/** People down the side, unless there is so much asked that the page would be too narrow for it. */
export const shapeFor = (note: SentNote): SideShape => (askedIn(note, []).length > 6 ? 'questions' : 'people');

export interface SideBySide {
  /** Plain words, the first row the heading. */
  rows: string[][];
  /** The last row (people down the side) or column (questions) puts everyone together. */
  sums: 'row' | 'column' | null;
  /** What nobody answered, left out of the table. */
  unsaid: string[];
}

/** Everyone's answers side by side. */
export function sideBySide(note: SentNote, back: readonly CameBack[], shape: SideShape): SideBySide {
  const all = askedIn(note, back);
  const asked = all.filter((q) => q.told);
  const unsaid = all.filter((q) => !q.told && q.kind !== 'tick').map((q) => q.label);
  const sums = asked.map((q) => together(q, back));
  const any = back.length > 1 && sums.some(Boolean);
  if (shape === 'people')
    return { rows: [['Who', ...asked.map((q) => q.label)], ...back.map((b) => [b.name, ...asked.map((q) => q.of(b.answers))]), ...(any ? [['In all', ...sums]] : [])], sums: any ? 'row' : null, unsaid };
  return { rows: [['Question', ...back.map((b) => b.name), ...(any ? ['In all'] : [])], ...asked.map((q, i) => [q.label, ...back.map((b) => q.of(b.answers)), ...(any ? [sums[i]] : [])])], sums: any ? 'column' : null, unsaid };
}

/** That, as a table in a note: words only, whatever was typed. */
export function sideTable({ rows, sums }: Pick<SideBySide, 'rows' | 'sums'>): string {
  const cell = (said: string, strong: boolean): string => {
    const words = wordsForNote(said, { cell: true });
    return strong && words ? `**${words}**` : words;
  };
  return writeGrid(gridOf(rows.map((r, y) => r.map((c, x) => cell(c, (sums === 'row' && y === rows.length - 1) || (sums === 'column' && !!y && x === r.length - 1))))));
}

/** An answer to something this PC didn't send, as a note of its own: what it says it was asked, and what was said. */
export function strangerNote(title: string, name: string, a: Answers, there: { ask: { id: string; label: string }[]; ticks: { id: string; label: string }[] }): string {
  const line = (label: string, said: string): string => `- **${wordsForNote(label)}:** ${wordsForNote(said.replace(/\s*\n\s*/g, ' '))}`;
  const known = new Set<string>();
  const say = (label: string, id: string, v: string | string[]): string => (known.add(id), line(label, typeof v === 'string' ? dayInWords(v) : v.join(', ')));
  const gaps = there.ask.filter((q) => a.gaps[q.id] !== undefined).map((q) => say(q.label, q.id, a.gaps[q.id]));
  const rest = Object.entries(a.gaps).filter(([id]) => !known.has(id)).map(([, v]) => line('Answer', typeof v === 'string' ? v : v.join(', ')));
  const ticks = there.ticks.filter((t) => a.ticks[t.id] !== undefined).map((t) => line(t.label, a.ticks[t.id] ? 'ticked' : 'not ticked'));
  const more = (head: string, all: string[]): string => (all.length ? `\n## ${head}\n\n${all.join('\n')}\n` : '');
  const words = (o: Record<string, string>): string[] => Object.values(o).map((s) => `- ${wordsForNote(s.replace(/[\ufffc\n]+/g, ' … '), { start: true })}`);
  return `These are ${wordsForNote(name)}’s answers to “${wordsForNote(oneLine(title, 120))}”, which this PC didn’t send.\n${more('Answers', [...gaps, ...rest, ...ticks])}${more('Lines they changed', words(a.words))}${more('Remarks', words(a.remarks))}`;
}
