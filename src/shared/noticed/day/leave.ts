// What today needs with you: the things its meetings, trips and errands say to bring, the papers in their notes, and where
// each was last seen. For one asking, before the first thing of the day that is somewhere else. Pure.

import { plainText } from '../../plain-text';
import { readTrip } from '../../travel';
import { rootsOf } from '../../usual';
import { briefly, clockAt, fullDay } from '../say';
import { whereIs } from '../money/seen';
import type { All, From, SeenJob } from '../types';
import { isMine } from './ahead';
import { thingOf, thingsIn } from './things';

export interface Stop { name: string; at: number; where: string; /** Its number, once booked. */ booking?: string; from?: From }
export interface Take {
  /** Put away under this once it is in hand. */
  key: string;
  words: string;
  /** What has to be done with it first, or there: "To print first", "To give back". */
  does: string;
  /** Which stop it is for, of `stops`; none for an errand of its own. */
  for: number | null;
  from: From;
  /** Its box in the notes, ticked when everything on its line is in hand. */
  box?: { path: string; line: number; text: string };
  /** A file to open or print. */
  file?: true;
  /** Where the notes last said it was, or what a paper of yours says of itself. */
  seen?: string;
  inHand: boolean;
}
export interface Leaving { day: string; stops: Stop[]; take: Take[] }

const DOES: Record<string, string> = { print: 'To print first', charge: 'To charge first', load: 'To load first', collect: 'To collect', 'pick up': 'To pick up', sign: 'To sign first', return: 'To give back', 'hand in': 'To hand in', 'hand over': 'To hand over', 'drop off': 'To drop off', show: 'To show' };
/** Done is ready, and still goes with you. */
const MADE: Record<string, string> = { print: 'Printed', charge: 'Charged', sign: 'Signed' };
const HOME = /^(?:at )?(?:my |our |the )?(?:home|house|desk|online|phone|by phone|call|video call|here|kitchen table|living room|home office|study)$/i;
/** A step that takes you out of the door. */
const OUT = /^(?:go to|visit|drop (?:off|in)|pick up|collect|deliver|hand (?:in|over)|return|meet|see|view|inspect|site visit|appointment|(?:take|bring|drop) .+ (?:to|at|round to) |.+\b(?:appointment|inspection|site visit)\b)/i;
const said = (words: string): string => briefly(plainText(words).trim(), 60);
const at = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const PAPER = /\.(?:pdf|docx?|odt|xlsx?|pptx?)$/i;

/** The papers a note has in it: its attached files, by name. */
export function papersIn(text: string): { name: string; line: number }[] {
  if (!/\.(?:pdf|docx?|odt|xlsx?|pptx?)\b/i.test(text)) return [];
  const out = new Map<string, number>();
  text.split(/\r?\n/).forEach((raw, line) => {
    for (const m of raw.matchAll(/!?\[\[([^\]|#]+)[^\]]*\]\]|!?\[[^\]]*\]\((?!https?:)([^)]+)\)/g)) {
      let file = (m[1] ?? m[2]).trim();
      try { file = decodeURIComponent(file); } catch { /* as it is written */ }
      if (PAPER.test(file)) { const name = file.split('/').pop()!.replace(PAPER, ''); if (!out.has(name)) out.set(name, line); }
    }
  });
  return [...out].map(([name, line]) => ({ name, line }));
}

export function leaving(all: All, look = false): Leaving | null {
  const { today } = all;
  const stops: (Stop & { path?: string })[] = [];
  for (const m of all.meets) if (m.day === today && m.at && !m.join && m.where && !HOME.test(m.where.trim())) stops.push({ name: m.name, at: m.at.from, where: said(m.where), ...(m.path && { path: m.path, from: { path: m.path, title: m.name } }) });
  const onToday = (j: SeenJob): boolean => !j.done && !j.reminder && !j.someday && !j.waitsFor && isMine(j) && (j.due === today || j.planned === today);
  const jobs = all.jobs.filter(onToday);
  const fromJob = (j: SeenJob): From => ({ path: j.path, line: j.line, title: all.note(j.path)?.title ?? '', words: j.words });
  for (const j of jobs) if (j.time && j.due === today && OUT.test(j.words)) stops.push({ name: j.words, at: at(j.time), where: '', from: fromJob(j) });
  const trips = all.notes.filter((n) => String(n.props.type ?? '').toLowerCase() === 'trip');
  for (const n of trips) {
    const t = readTrip({ path: n.path, title: n.title, props: n.props, content: n.text, type: 'trip' }, today);
    if (t.phase === 'Cancelled') continue;
    for (const b of t.bookings) if (b.date === today && /^\d\d:\d\d$/.test(b.time) && b.kind !== 'Hotel') stops.push({ name: said(b.what) || b.kind, at: at(b.time), where: said(b.where), ...(b.booking && { booking: b.booking }), path: n.path, from: { path: n.path, title: n.title } });
  }
  // What has been and gone needs nothing taken to it; one just begun may still be on the way.
  const ahead = stops.filter((s) => s.at >= all.minute - 15);
  if (!ahead.length) return null;
  stops.splice(0, stops.length, ...ahead);
  stops.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));

  const take: Take[] = [];
  const add = (t: Take) => {
    const had = take.find((x) => x.words.toLowerCase() === t.words.toLowerCase());
    if (!had) take.push(t);
  };
  const inHand = (key: string, line: string): boolean => !!all.left?.(key) || !!all.left?.(line);
  const boxes = new Map(all.jobs.map((j) => [`${j.path}\n${j.line}`, j]));
  const told = new Set<string>();
  for (const [i, s] of stops.entries()) {
    const n = s.path && !told.has(s.path) ? all.note(s.path) : undefined;
    if (!n) continue;
    told.add(n.path);
    for (const t of thingsIn(n.text)) {
      const j = boxes.get(`${n.path}\n${t.line}`);
      if (j && (!isMine(j) || (j.due && j.due !== today && !t.verb.match(/^(?:print|charge|sign)$/)))) continue;
      const done = t.box === 'done';
      if (done && !MADE[t.verb]) continue;
      for (const words of t.what) {
        const key = `packed ${today} ${n.path} ${words}`;
        add({ key, words, does: done ? MADE[t.verb] : (DOES[t.verb] ?? ''), for: i, from: { path: n.path, line: t.line, title: n.title, words: t.words }, ...(j && !done && { box: { path: j.path, line: j.line, text: j.text } }), inHand: inHand(key, `packed ${today} ${n.path} ${t.words}`) });
      }
    }
    // A paper put in the note before the meeting is for the meeting.
    if (n.is === 'meeting') for (const p of papersIn(n.text).slice(0, 3)) {
      const key = `packed ${today} ${n.path} ${p.name}`;
      if (!take.some((t) => rootsOf(p.name).length && rootsOf(t.words).every((r) => rootsOf(p.name).includes(r)))) add({ key, words: p.name, does: 'A paper in its note', for: i, from: { path: n.path, line: p.line, title: n.title }, file: true, inHand: inHand(key, key) });
    }
  }
  for (const j of jobs) {
    if (told.has(j.path)) continue;
    const t = thingOf(j.words);
    if (!t) continue;
    for (const words of t.what) {
      const key = `packed ${today} ${j.path} ${words}`;
      add({ key, words, does: DOES[t.verb] ?? '', for: null, from: fromJob(j), box: { path: j.path, line: j.line, text: j.text }, inHand: inHand(key, `packed ${today} ${j.path} ${j.words}`) });
    }
  }
  if (look) for (const t of take) t.seen = seenOf(all, t) || undefined;
  return { day: today, stops: stops.map(({ path: _, ...s }) => s), take };
}

/** Where it was last seen, or for a paper of yours, that it has run out. */
function seenOf(all: All, t: Take): string {
  const roots = rootsOf(t.words);
  if (!roots.length || t.file) return '';
  const paper = all.notes.filter((n) => typeof n.props.kind === 'string' && n.props.expires && !n.props.renewed_by && rootsOf(n.props.kind).some((r) => roots.includes(r)));
  const whose = paper.filter((n) => all.me && String(n.props.holder ?? '').toLowerCase().includes(all.me.split(' ')[0].toLowerCase()));
  const one = whose.length === 1 ? whose[0] : paper.length === 1 ? paper[0] : null;
  const ends = one && /\d{4}-\d{2}-\d{2}/.exec(one.props.expires instanceof Date ? one.props.expires.toISOString() : String(one.props.expires))?.[0];
  if (ends && ends < all.today) return `Ran out on ${fullDay(ends, all.today)}`;
  const s = whereIs(all, `where is ${plainText(t.words)}`)[0];
  return s && !s.back && s.from.path !== t.from.path && s.where ? `Last seen ${s.where}` : '';
}

/** "Tasting is at 11 am, at the boatshed." */
export const stopSays = (s: Stop): string => `${s.name.replace(/[.\s]+$/, '')} is at ${clockAt(s.at)}${s.where ? `, at ${s.where.replace(/^(?:at )?(\p{Lu}\p{Ll}*)(?=\s\p{Ll}|$)/u, (_w, first: string) => (/^(?:The|A|My|Our)$/.test(first) ? first.toLowerCase() : first))}` : ''}.`;
