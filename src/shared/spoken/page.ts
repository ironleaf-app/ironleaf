// The page a talk becomes: each thing with its points under it, what there is to do as tasks, and what was left open at the
// end. A point said in a recording carries the moment it was said, which plays from there. Pure.

import { taskLine } from '../head/place';
import { joinNames } from '../words';
import { inWords } from '../noticed/say';
import { markWords } from '../voice-note';
import { pointsIn, type LaidOut, type Point } from './points';

export function pageOf(of: LaidOut, from: { title: string; audio?: string }): string {
  const moment = (p: Point): string => { if (p.at === undefined || !from.audio) return ''; const t = markWords(p.at).slice(1, -1); return ` [[${from.audio}#${t}|${t}]]`; };
  const line = (p: Point): string => (p.is === 'task' && p.item ? taskLine({ ...p.item, words: `${p.item.words}${moment(p)}` }) : `- ${p.words}${moment(p)}`);
  const parts = of.subjects.flatMap((s) => {
    const mine = s.points.filter((p) => p.is === 'point' || p.is === 'task');
    return mine.length ? [`${s.name ? `## ${s.name}\n\n` : ''}${mine.map(line).join('\n')}`] : [];
  });
  const open = pointsIn(of).filter((p) => p.is === 'open').toSorted((a, b) => a.n - b.n);
  if (open.length) parts.push(`## What I left open\n\n${open.map(line).join('\n')}`);
  // Named in its words and not in a property: a link in a property is written back on the note it points to, and that
  // one is left as it was said.
  return `Said in [[${from.title}]], in the same words.\n\n${parts.join('\n\n')}\n`;
}

/** What laying it out would give, or nothing where it would give no more than is there. */
export function holdsSaid(of: LaidOut, words: number): string {
  const all = pointsIn(of);
  const names = of.subjects.filter((s) => s.name && s.points.some((p) => p.is !== 'left')).map((s) => s.name.replace(/^The /, 'the '));
  const jobs = all.filter((p) => p.is === 'task').length, open = all.filter((p) => p.is === 'open').length;
  if (all.filter((p) => p.is !== 'left').length < 6 || (names.length < 2 && jobs + open < 2)) return '';
  const about = names.length > 4 ? 'a good many things' : joinNames(names);
  const has = joinNames([jobs ? `${inWords(jobs)} ${jobs === 1 ? 'thing' : 'things'} to do` : '', open ? `${inWords(open)} ${open === 1 ? 'question' : 'questions'} left open` : ''].filter(Boolean));
  return `${words} words said here${about ? `, about ${about}` : ''}${has ? `, with ${has}` : ''}.`;
}
