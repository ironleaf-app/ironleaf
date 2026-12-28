// When another program goes through your notes: an assistant working in the folder, a script, a sync that brings a lot at
// once. Each note was safe one by one (Earlier versions kept what it said), but nothing told you that thirty changed in
// ten minutes, or that a decision of yours went missing from one of them. A visit is one such pass, with what it took out
// of each note. Worked out from the copies' own times and authors (shared/rewind.ts). Pure.

import type { Library } from './rewind';
import { frontMatterRange } from './frontmatter';
import { plural } from './words';

/** So many notes, each within this long of the last, are one visit. */
export const VISIT_NOTES = 3;
const APART = 45 * 60_000;

export interface VisitNote {
  path: string;
  title: string;
  /** The copy of what it said before, and of what it said after. No copy before: it was made then, or nobody kept one. */
  before: number | null;
  after: number;
  made: boolean;
}
export interface Visit {
  /** When it began; also what it is known by. */
  at: number;
  to: number;
  /** An assistant's name where it said one, else nothing: something outside Ironleaf. */
  by: string;
  notes: VisitNote[];
}

/** Written by something other than Ironleaf. In a folder a service keeps in step, all that is known is that it came from
 *  there: an assistant working in the folder looks no different. */
const byOthers = (author: string | undefined): boolean => author === 'outside' || author === 'agent' || !!author && /^(?:agent|sync):/.test(author);
/** So many at once, or an assistant's work, is worth saying without being asked. A few from your other computer aren't. */
export const VISIT_MANY = 8;
export const worthSaying = (v: Visit): boolean => !!v.by || v.notes.length >= VISIT_MANY;

export function visitsOf(lib: Pick<Library, 'notes' | 'authors'>): Visit[] {
  const writes = lib.notes
    .flatMap((n) => n.at.map((at, i) => ({ n, at, i, by: lib.authors[n.by[i]] })))
    .filter((w) => byOthers(w.by))
    .sort((a, b) => a.at - b.at);
  const out: Visit[] = [];
  let these: typeof writes = [];
  const close = () => {
    const first = new Map<string, (typeof writes)[number]>();
    const last = new Map<string, (typeof writes)[number]>();
    for (const w of these) (first.has(w.n.path) || first.set(w.n.path, w), last.set(w.n.path, w));
    if (first.size >= VISIT_NOTES) {
      const names = new Set(these.map((w) => (w.by?.startsWith('agent:') ? w.by.slice(6) : '')));
      out.push({
        at: these[0].at,
        to: these[these.length - 1].at,
        by: names.size === 1 ? [...names][0] : '',
        notes: [...first].map(([path, w]) => ({ path, title: w.n.title, before: w.i > 0 ? w.n.at[w.i - 1] : null, after: last.get(path)!.at, made: w.i === 0 && Math.abs(w.n.made - w.at) < APART })),
      });
    }
    these = [];
  };
  for (const w of writes) {
    if (these.length && w.at - these[these.length - 1].at > APART) close();
    these.push(w);
  }
  close();
  return out.reverse();
}

const TELLING = /[\p{L}\p{N}][\p{L}\p{N}'’.@/-]*[\p{L}\p{N}]|\p{N}/gu;
const SMALL = new Set('the and for with from that this was are has have not but you your its into then than they will would been were there here also just only over more when what which who'.split(' '));
const telling = (line: string): string[] => (line.toLocaleLowerCase('en-AU').replace(/[*_`~]+/g, '').match(TELLING) ?? []).filter((w) => (w.length > 2 || /\d/.test(w)) && !SMALL.has(w));

/** The lines of a note whose words are nowhere in it now, however it was put about or worded round. */
export function takenOut(before: string, after: string): string[] {
  const now = new Set(telling(after));
  return before.slice(frontMatterRange(before)?.to ?? 0).split('\n').filter((line) => {
    const words = telling(line);
    if (words.length < 3 || /^\s*(?:#{1,6}\s|\|?\s*:?-{3,})/.test(line)) return false;
    return words.filter((w) => now.has(w)).length / words.length < 0.55;
  });
}

/** "37 notes were changed outside Ironleaf", or by whom. */
export function visitSaid(v: Pick<Visit, 'by' | 'notes'>): string {
  const made = v.notes.filter((n) => n.made).length;
  const changed = v.notes.length - made;
  if (v.by) return `${v.by} ${[changed && `changed ${plural(changed, 'note')}`, made && `made ${changed ? made : plural(made, 'note')}`].filter(Boolean).join(' and ')}`;
  const were = (n: number) => `${plural(n, 'note')} ${n === 1 ? 'was' : 'were'}`;
  return changed ? `${were(changed)} changed outside Ironleaf${made ? `, and ${made} made` : ''}` : `${were(made)} made outside Ironleaf`;
}

/** The note with those lines at its foot, under a heading that says what they are. */
export function broughtBack(text: string, lines: readonly string[], day: string): string {
  return `${text.trimEnd()}\n\n## From before ${day}\n\n${lines.map((l) => (/^\s*(?:[-*+]|\d+[.)])\s|^\s*[|>]/.test(l) ? l.trim() : `- ${l.trim()}`)).join('\n').replace(/^\|(.*)$/gm, (_, c: string) => `- ${c.replace(/\|\s*$/, '').split('|').map((x) => x.trim()).filter(Boolean).join(' · ')}`)}\n`;
}
