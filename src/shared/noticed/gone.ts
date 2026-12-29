// Who is no longer there to write to: somebody who has died, or has left where the notes know them from. Nobody is
// suggested, introduced or said to be missed when the notes say so anywhere, in their own note or in another.

import { firstName } from '../letters';
import type { All, SeenNote } from './types';

const SAID_IN = ['died', 'deceased', 'death', 'date_of_death', 'left', 'ended'];
const STANDS = ['status', 'state', 'stage', 'type', 'kind', 'relationship', 'tags'];
const NOT_NOW = /(?<!\p{L})(?:deceased|dead|died|passed away|late|former|formerly|ex|left|leaver|retired|moved on|gone|archived?|inactive|lost touch|no contact|estranged)(?!\p{L})/iu;
const PLACE = 'the (?:company|team|crew|business|firm|trust|club|committee|board|council|practice|school|job|village|country|project|band|group)';
const END = '(?=\\s*(?:$|[.,;:)]|in\\b|on\\b|last\\b|this\\b|now\\b|from\\b|since\\b))';
/** "Has left early" and "is no longer free on Friday" are a day's news, and somebody who moved overseas can still be written to. */
const HAS_GONE = `(?:(?:has |had |sadly |suddenly |peacefully )*(?:died|passed away|(?:retired|moved on)${END})|(?:has |had |is |will be )?(?:left|leaving) (?:${PLACE}|for good)|has left${END}|no longer (?:works? (?:here|with|at|for)|here|with (?:us|the)))`;
const OF_THEM = '(?:funeral|memorial|wake|eulogy|obituary|condolences|farewell|leaving (?:do|drinks|lunch|party|card|present|gift))';
/** What follows a name, what a name follows, and what is theirs. */
const THEN = new RegExp(`(?<=\\p{L} )${HAS_GONE}(?!\\p{L})`, 'giu');
const FOR = new RegExp(`(?<!\\p{L})(?:${OF_THEM}\\s+(?:service\\s+)?(?:for|of)|farewell,?)\\s+(?=\\p{L})`, 'giu');
const THEIRS = new RegExp(`(?:[’']s?)\\s+(?:${OF_THEM}|last day(?! (?:to|of|off)\\b))(?!\\p{L})`, 'giu');
/** On their own page it goes without a name: "Died in March", "Passed away on the Sunday". */
const ON_THEIRS = new RegExp(`^[^\\p{L}]*(?:(?:she|he|they) )?${HAS_GONE}(?!\\p{L})`, 'iu');
/** The quick look first: hardly a note has any of these. */
const MAYBE = /[Dd]ied|[Pp]assed away|[Rr]etired|[Mm]oved on|[Hh]as left|[Ll]eft (?:the|for good)|[Ll]eaving |[Nn]o longer|[Ff]uneral|[Mm]emorial|[Ww]ake |[Ee]ulogy|[Oo]bituary|[Cc]ondolences|[Ff]arewell|[Ll]ast day/;
const lines = (n: SeenNote): string[] => (MAYBE.test(n.text) || MAYBE.test(n.title) ? [n.title, ...n.text.split(/\r?\n/)].flatMap((l) => (l.length < 600 && MAYBE.test(l) ? [l.replace(/[[\]*_]/g, '')] : [])) : []);
const words = (v: unknown): string => (Array.isArray(v) ? v.join(' ') : v === undefined || v === null || v === false ? '' : String(v)).trim();
const letter = (c: string | undefined): boolean => !!c && /\p{L}/u.test(c);

/** The words just before something was said of somebody, or just after. */
interface Beside { before?: string; after?: string }
function besides(l: string): Beside[] {
  return [
    ...[...l.matchAll(THEN), ...l.matchAll(THEIRS)].map((m) => ({ before: l.slice(0, m.index).trimEnd().toLowerCase() })),
    ...[...l.matchAll(FOR)].map((m) => ({ after: l.slice(m.index + m[0].length) })),
  ];
}
function is(at: Beside, name: string, whole: boolean): boolean {
  if (at.before !== undefined) return at.before.endsWith(name) && !letter(at.before.at(-name.length - 1));
  const rest = at.after!.slice(name.length);
  // "For Tom Bell's aunt" is not for Tom, and "for Tom Ashby" is not for another Tom.
  return at.after!.toLowerCase().startsWith(name) && !/^[\p{L}’']/u.test(rest) && (whole || !/^\s+\p{Lu}/u.test(rest));
}

/** What each note says of it, read again only when its words change. A finder's own `kept` holds one thing a note, and several ask here. */
let read = new Map<string, { text: string; said: string[]; at: Beside[] }>();
const kept = new WeakMap<object, ReadonlySet<string>>();
/** Their names as their own notes are called. */
export function goneFrom(all: All): ReadonlySet<string> {
  const had = kept.get(all.notes);
  if (had) return had;
  const now: typeof read = new Map();
  for (const n of all.notes) {
    const was = read.get(n.path);
    const said = was?.text === n.text ? was.said : lines(n);
    now.set(n.path, was?.text === n.text ? was : { text: n.text, said, at: said.flatMap(besides) });
  }
  read = now;
  const at = [...now.values()].flatMap((r) => r.at);
  const people = all.notes.filter((n) => n.is === 'person');
  const firsts = new Map<string, number>();
  for (const p of people) firsts.set(firstName(p.title), (firsts.get(firstName(p.title)) ?? 0) + 1);
  const out = new Set<string>();
  for (const p of people) {
    const first = firstName(p.title);
    const names = [p.title, ...(firsts.get(first) === 1 && first.length > 2 && first !== p.title ? [first] : [])].map((n) => n.toLowerCase());
    if (
      SAID_IN.some((k) => { const v = words(p.props[k]); return v && !/^(?:no|false|0)$/i.test(v) && !(/^\d{4}-/.test(v) && v.slice(0, 10) > all.today); }) ||
      STANDS.some((k) => NOT_NOW.test(words(p.props[k]))) ||
      now.get(p.path)!.said.some((l) => ON_THEIRS.test(l)) ||
      at.some((b) => names.some((n, i) => is(b, n, !i)))
    ) out.add(p.title);
  }
  kept.set(all.notes, out);
  return out;
}
