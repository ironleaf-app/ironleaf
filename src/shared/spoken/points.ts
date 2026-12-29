// Thinking aloud, laid out: what was said about each thing brought together in the order it first came up, what there is to
// do as tasks, and what was left open at the end. Every word is the person's. Subjects turn where they said so ("next
// thing", "back to the roof"), or after a silence where something else is plainly being talked about. Pure.

import type { HeadContext, HeadItem } from '../head/sort';
import { sortLine } from '../head/sort';
import { isDoing, thingsIn } from '../noticed/alike';
import { upper } from '../noticed/say';
import { stem } from '../answers';
import type { Spoke } from './said';

export type PointIs = 'point' | 'task' | 'open' | 'left';
export interface Point {
  /** The sentence it is. */
  n: number;
  words: string;
  line: number;
  at?: number;
  is: PointIs;
  /** For something to do: as "Empty your head" writes it. */
  item?: HeadItem;
  /** Why it is left out: said already, or nothing in it. */
  why?: 'twice' | 'nothing';
}
export interface Subject { name: string; points: Point[] }
export interface LaidOut { subjects: Subject[] }

const LEAD = /^(?:(?:okay|ok|alright|yeah|oh|right(?= so\b))(?!\s+(?:with|to|for|by)\b)[,.]?|(?:right|well|now|look|so|then)\s*,|so(?=\s+(?:the|i|we|it|that['’]s|there|my|our|a|you|if|yeah|next)\b)|and(?=[\s,]),?|anyway[,.]?|anyhow[,.]?)\s+/i;
/** Said to start on something else. What comes after it is the something. */
const CUE = /^(?:(?:and |then )?(?:the )?(?:next|other|second|third|last|final|first)(?: thing| one| bit| point| job| item)?(?: up)?(?:(?: i| we) (?:wanted|want|need|had|have)(?: to (?:say|mention|talk about|cover|think about|do))?)?(?: is| was|['’]s)?(?: about)?|another thing(?: is| was)?(?: about)?|(?:moving )?on to|moving on(?: to)?|as for|(?:going |getting |coming )?back to|(?:and )?then there(?:['’]s| is| are)|speaking of|regarding|what about|now for|about(?= (?:the|my|our)\b))(?:\s*[,:]\s*|\s+|$)/i;
/** Only a cue where a thing follows: "Next week we open" is not one. */
const CUED = /^(?:(?:and |then )?(?:the )?(?:next|other|second|third|last|final|first) (?:thing|one|bit|point|job|item|up)|(?:and |then )?next(?:\s*,|\s+(?:is|the|my|our)\b)|another thing|moving on|on to|as for|(?:going |getting |coming )?back to|(?:and )?then there(?:['’]s| is| are)|speaking of|regarding|now for|about (?:the|my|our)\b)/i;
const NOTHING = /^(?:(?:okay|ok|right|so|yeah|yep|nah|no|yes|anyway|anyhow|and|but|alright|well|good|cool|great|now|then|what else(?: is there)?|what else was there|let me think|let['’]s see|where was i|what was i saying|hang on|hold on|wait|that['’]s (?:it|all|about it|everything)|i think that['’]s (?:it|all|about it|everything)(?: for now)?|(?:testing|test)(?: one two(?: three)?)?|is this (?:thing )?(?:on|working|recording)|i (?:don['’]t know|dunno)|whatever|never mind|and so on|i['’]m just walking[^,.]{0,40}|just thinking (?:out loud|aloud)|here we go)[\s,.!?]*)+$/i;

const DET = /^(?:the|our|my|your|his|her|their|a|an|this|that|these|those|some)$/i;
const STOPS = new Set('is are was were it we i you he she they that which who needs need has have had will would should could can might must on in at for because and so to but if when while still keeps looks from with of there here not just really about up out over under before after by gets goes seems feels wants doesn’t doesn\'t isn’t isn\'t won’t won\'t hasn’t hasn\'t'.split(' '));
/** The thing named at the front of some words: "the side gate, it sticks" is the side gate. Nothing when it isn't one. */
export function namedFirst(words: string): string {
  const t = words.split(/\s+/);
  const out: string[] = [];
  for (const w of t) {
    const bare = w.replace(/[,.;:!?]+$/, '');
    if (STOPS.has(bare.toLowerCase().replace(/['’]s$/, '')) || /['’](?:s|re|ve|ll|d)$/i.test(bare) && !out.length) break;
    if (/['’](?:re|ve|ll|d)$/i.test(bare)) return '';
    // "the gate's stuck": the gate.
    if (/['’]s$/i.test(bare) && !/^\p{Lu}/u.test(bare)) { out.push(bare.replace(/['’]s$/i, '')); break; }
    out.push(bare);
    if (bare !== w) break;
  }
  const things = out.filter((w) => !DET.test(w));
  return !things.length || things.length > 3 || out.length === t.length && things.length > 2 || !(DET.test(out[0]) || /^\p{Lu}/u.test(things[0])) && things.length > 2 || (isDoing(things[0]) && !DET.test(out[0])) ? '' : out.join(' ');
}
/** A name without its "the" and in one form, to tell whether two are one. */
export const keyOf = (name: string): string => name.split(/\s+/).filter((w) => !DET.test(w)).map((w) => stem(w.toLowerCase())).join(' ');
const headOf = (key: string): string => key.split(' ').at(-1) ?? '';

/** Whether a sentence could be something left open at all. */
export const mayBeOpen = (s: string): boolean => /\?$/.test(s) || OPEN.test(s) || /\b(?:or|whether|if|should|maybe|might|sure|decide|wonder)\b/i.test(s);

const TAG = /,?\s*(?:right|yeah|you know|eh|hey|isn['’]t it|okay|ok)\?$/i;
const OPEN = /\b(?:(?:i['’]?m |we['’]?re |still )?not (?:really |quite |too )?sure (?:about|if|whether|how|what|who|when|where|which|why)|(?:i|we) (?:still )?(?:don['’]?t|do not) know (?:if|whether|how|what|who|when|where|which|why)|(?:haven['’]?t|have not) (?:decided|worked out|figured out|made up)|can['’]?t decide|(?:still|need|have|got)(?: to)? (?:decide|work out|figure out|think about) (?:if|whether|how|what|who|when|where|which|why|the|about)|(?:i |i['’]?m |just )wonder(?:ing)?|up in the air|to be decided)\b|\bi don['’]?t know$/i;
const ASKED = /^(?:what|who|when|where|which|how|why|should|do|does|did|is|are|can|could|will|would)\b.*\?$/i;
const ANSWERED = /^(?:yeah|yes|yep|no|nah|probably|i reckon|i think|let['’]?s|go with|maybe|definitely|i['’]?ll|we['’]?ll)\b/i;

const MUST = /^(?:(?:i|we)(?:\s+(?:really|still|also|just|definitely|probably))*\s*(?:['’]ve\s+(?:really\s+)?got\s+to|\s*have\s+(?:got\s+)?to|\s*had\s+better|['’]d\s+better|\s*need\s+to|\s*must|\s*gotta|\s*should(?:\s+(?:probably|really))?)|(?:need|have|got|gotta)\s+to|i['’]?ll\s+(?:have\s+to\s+|need\s+to\s+)?|must)\s+/i;
const REMEMBER = /^(?:(?:i |we )?(?:must |need to |have to )?(?:remember|don['’]?t (?:let me )?forget|make sure (?:i|we)|remind me) (?:to )?)/i;
/** Something said they will do, with what comes after "I need to". */
function toDo(words: string): string | null {
  const w = words.replace(/^(?:but|also|then|actually|first(?:ly)?)[,\s]+/i, '');
  const told = REMEMBER.exec(w);
  if (told) return isDoing(w.slice(told[0].length)) || / to $/i.test(told[0]) ? w.slice(told[0].length) : null;
  const must = MUST.exec(w);
  if (must) { const rest = w.slice(must[0].length).replace(/^(?:probably|really|just|also)\s+/i, ''); return isDoing(rest) && !OPEN.test(w) ? rest : null; }
  // Told to themselves: "ring the council about the road". "Paint is peeling" is not.
  const [first, next = ''] = w.split(/\s+/);
  return isDoing(w) && /^(?:the|a|an|my|our|some|more|up|out|\p{Lu}[\p{L}]+|mum|dad|for|to|with|about|new|two|three|\d.*)$/u.test(next) && !/\b(?:was|were|went|came|did|had|is|are)\b/i.test(w.split(/\s+/).slice(1, 6).join(' ')) && !/(?:ing|ed)$/i.test(first) ? w : null;
}

const NOT = /\b(?:not|no|never|n['’]?t|without|don['’]t|isn['’]t|won['’]t|can['’]t|doesn['’]t)\b/i;
const numbers = (s: string): string => (s.match(/\d[\d.,:]*/g) ?? []).join(' ');
const DAYS = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|today|tonight|january|february|march|april|may|june|july|august|september|october|november|december\b/gi;
const daysOf = (s: string): string => (s.toLowerCase().match(DAYS) ?? []).join(' ');
/** The same thing said over again, in nearly the same words. A number, a day or a "not" of its own makes it another. */
export function sameThing(a: string, b: string, near = 0.75): boolean {
  if (numbers(a) !== numbers(b) || daysOf(a) !== daysOf(b) || NOT.test(a) !== NOT.test(b) || /\?$/.test(a) !== /\?$/.test(b)) return false;
  const x = rootsSaid(a), y = rootsSaid(b);
  if (x.size < 2 || y.size < 2) return a.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
  const both = [...x].filter((r) => y.has(r)).length;
  return both / (x.size + y.size - both) >= near;
}
/** Everything a sentence says, small words aside. */
export const rootsSaid = (s: string): Set<string> => new Set((s.toLowerCase().match(/\p{L}[\p{L}'’]*/gu) ?? []).filter((w) => w.length > 2 && !STOPS.has(w) && !DET.test(w) && !/^(?:need|got|reckon|think|remember|forget|also|actually|probably|then|really)$/.test(w)).map(stem));

const lead = (s: string): string => { let w = s; for (let had = ''; had !== w; ) { had = w; w = w.replace(LEAD, ''); } return w; };
const ended = (s: string): string => upper(s.replace(/(?<![\p{L}\p{N}'’.])i(?=['’\s,.?!]|$)/gu, 'I').replace(/^[\s,;:–—-]+/, '').replace(/[\s,;:–—-]+$/, '').replace(/(?<![.…])\.$/, ''));

/** Its points, one each, before they are brought together: what each is, by its own words. */
export function readPoints(all: readonly Spoke[], known: HeadContext): Point[] {
  const kept: Point[] = [];
  return all.map((s, i): Point => {
    const words = ended(lead(s.words));
    const p: Point = { n: s.n, words: words || s.words, line: s.line, ...(s.at !== undefined && { at: s.at }), is: 'point' };
    if (!words || NOTHING.test(words) || (!/\d/.test(words) && words.split(/\s+/).length < 3 && !thingsIn(words).length)) return { ...p, is: 'left', why: 'nothing' };
    const cued = CUED.test(words) ? words.replace(CUE, '') : words;
    const had = kept.find((k) => sameThing(k.words, cued));
    if (had) {
      // The fuller of the two is kept, where the first was said.
      if (cued.split(/\s+/).length <= had.words.split(/\s+/).length) return { ...p, is: 'left', why: 'twice' };
    }
    const said = cued.replace(TAG, '');
    const next = all[i + 1] ? lead(all[i + 1].words) : '';
    const asks = ASKED.test(said) && !/\?$/.test(next) && ANSWERED.test(next) ? false : /\?$/.test(said) || OPEN.test(said);
    const job = asks || s.job ? null : toDo(said);
    if (asks) p.is = 'open';
    else if (job) {
      const item = sortLine(job.replace(/[.!]$/, ''), s.n, known, undefined, { kind: 'task', project: null, person: null });
      if (item.words) ((p.is = 'task'), (p.item = item));
    }
    if (had) ((had.is = 'left'), (had.why = 'twice'), delete had.item);
    kept.push(p);
    return p;
  });
}

/** What a few sentences keep coming back to, in the words they use for it. */
function subjectOf(points: readonly Point[], every: ReadonlyMap<string, number>): string {
  const count = new Map<string, number>();
  for (const p of points) for (const r of thingsIn(p.words)) count.set(r, (count.get(r) ?? 0) + 1);
  const [best] = [...count].filter(([r, n]) => n > 1 && n * 2 >= points.length && (every.get(r) ?? 0) <= n + 1).toSorted((a, b) => b[1] - a[1]);
  // What a sentence opens with, if they come back to it anywhere: "The pump went again".
  for (const p of points) {
    const named = namedFirst(p.words);
    const key = headOf(keyOf(named));
    if (key && DET.test(named.split(' ')[0]) && (every.get(key) ?? 0) > 1) return named;
  }
  if (!best) return '';
  for (const p of points) {
    const t = p.words.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}'’-]/gu, ''));
    const at = t.findIndex((w) => stem(w.toLowerCase()) === best[0]);
    if (at < 0) continue;
    if (at > 0 && DET.test(t[at - 1])) return `${t[at - 1]} ${t[at]}`.toLowerCase().replace(/^(?:a|an|this|that|these|those|some) /, 'the ');
    if (at > 1 && DET.test(t[at - 2])) return t.slice(at - 2, at + 1).join(' ').toLowerCase().replace(/^(?:a|an|this|that|these|those|some) /, 'the ');
  }
  return '';
}

/** All of it laid out by its own turns. */
export function layOut(all: readonly Spoke[], known: HeadContext): LaidOut {
  const points = readPoints(all, known);
  const every = new Map<string, number>();
  for (const p of points) if (p.why !== 'twice') for (const r of new Set(thingsIn(p.words))) every.set(r, (every.get(r) ?? 0) + 1);
  interface Run { name: string; key: string; points: Point[]; cued: boolean }
  const runs: Run[] = [{ name: '', key: '', points: [], cued: false }];
  points.forEach((p, i) => {
    const words = ended(lead(all[i].words));
    // "And then the path is all mud" turns to the path, where the path is come back to.
    const then = /^then (?=(?:the|my|our)\b)/i.exec(words);
    const turns = !!then && (every.get(headOf(keyOf(namedFirst(words.slice(then[0].length))))) ?? 0) > 1;
    const said = turns || CUED.test(words);
    const bare = turns ? words.slice(then![0].length) : said ? words.replace(CUE, '') : words;
    const named = namedFirst(bare);
    const key = keyOf(named);
    // "Oh, the road." is a turn as well.
    const cue = said || (DET.test(bare.split(/\s+/)[0]) && !!key && bare.split(/\s+/).length === named.split(/\s+/).length);
    if (cue && named && key) {
      runs.push({ name: named, key, points: [], cued: true });
      // "Next thing is the gate" is only the name of what follows.
      if (rootsSaid(bare).size <= key.split(' ').length && bare.split(/\s+/).length <= named.split(/\s+/).length) return;
      if (p.is !== 'left') p.words = ended(bare);
    } else if (cue || all[i].rest || /^what else\b/i.test(words)) {
      if (cue && p.is !== 'left' && bare.trim()) p.words = ended(bare);
      if (runs.at(-1)!.points.length) runs.push({ name: '', key: '', points: [], cued: false });
    }
    runs.at(-1)!.points.push(p);
  });

  const out: Run[] = [];
  for (const r of runs) {
    if (!r.points.length) continue;
    if (!r.name) { r.name = subjectOf(r.points.filter((p) => p.is !== 'left'), every); r.key = keyOf(r.name); }
    const same = r.key && out.find((o) => o.key === r.key || (o.key && headOf(o.key) === headOf(r.key) && (!o.key.includes(' ') || !r.key.includes(' '))));
    if (same) same.points.push(...r.points);
    else if (!r.key && out.length) out.at(-1)!.points.push(...r.points);
    else out.push(r);
  }
  // Something about another of them, said in passing: "Oh, and the roof needs a ladder".
  for (const r of out) {
    r.points = r.points.filter((p) => {
      if (p.is === 'left' || !p.words) return true;
      const key = keyOf(namedFirst(lead(all[p.n - 1].words)));
      const to = key ? out.find((o) => o !== r && o.key && (o.key === key || (headOf(o.key) === headOf(key) && (!o.key.includes(' ') || !key.includes(' '))))) : undefined;
      if (!to || (r.key && headOf(r.key) === headOf(key))) return true;
      to.points.push(p);
      return false;
    });
  }
  return { subjects: out.filter((r) => r.points.length).map((r) => ({ name: upper(r.name), points: r.points.toSorted((a, b) => a.n - b.n) })) };
}

export const pointsIn = (l: LaidOut): Point[] => l.subjects.flatMap((s) => s.points);
