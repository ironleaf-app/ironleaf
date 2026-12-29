// What was done the last time: "what did we do last time the pump failed?" answered as the lines about it from that time on,
// in the order it went, to the one that says it was right again. Only lines of the notes, never a guess at what they mean:
// where nothing says what was done, nothing is said. Pure; tests/find-more.test.mjs.

import { daysApart } from '../../hub';
import { bareWords } from '../../plain-text';
import { isDoing, isTicked, rareIn, thingsIn, whenOf } from '../alike';
import type { All, From, SeenNote } from '../types';
import { linesOf, type DayLine } from './lines';

export interface Step extends From {
  day: string;
  words: string;
  /** It says it was right again. */
  worked?: true;
}
export interface LastTime {
  /** What was asked about, in the asker's words: "the pump failed". */
  about: string;
  day: string;
  steps: Step[];
  /** The times before it. */
  earlier: { day: string; from: From }[];
}

const ASKS: readonly RegExp[] = [
  /^(?:so\s+)?(?:(?:what|how|when|who)\b.*?\b)?(?:the\s+)?last time\s+(?:that\s+)?(.+)$/i,
  /^(?:so\s+)?what (?:did|have|had) (?:we|i|you|they) (?:do|done|try|tried|end up doing) (?:about|when|with|for|after|to (?:fix|sort|solve|stop|mend))\s+(.+)$/i,
  /^(?:so\s+)?what (?:worked|helped|fixed it|did it|sorted it)(?: out)? (?:when|for|with|on|after)\s+(.+)$/i,
  /^(?:so\s+)?what happened (?:when|with|after)\s+(.+)$/i,
  /^(?:so\s+)?how (?:did|have) (?:we|i) (?:(?:end up|manage to|get to)\s+)?((?:fix|sort|solve|stop|mend|repair|clear|unblock|get|do|make|handle|deal with|set up|run|book|choose|reset|start)\p{L}*\b.+)$/iu,
];
const TROUBLE = /\b(?:fail(?:ed|ing|s|ure)?|broke(?:n)?|breaks?|breaking|broke down|breakdown|stopp(?:ed|ing)|won['’]?t (?:start|run|work|open|close)|wouldn['’]?t (?:start|run|work|open|close)|leak(?:ed|ing|s|y)?|flood(?:ed|ing)?|overflow(?:ed|ing)?|crack(?:ed)?|jamm(?:ed|ing)|jams?|stuck|tripp(?:ed|ing)|trips?|burst|block(?:ed|age)|clogg(?:ed|ing)|died|dead|dying|fault(?:y)?|not working|isn['’]?t working|gave (?:out|up)|given up|seized|burnt out|burned out|blew|blown|went (?:off|down|out)|fell (?:off|over|down)|snapped|split|torn|tore|lost power|no power|crash(?:ed|ing)?|frozen|froze|late|cancell?ed|pulled out|wrong|problem|trouble|again)\b/i;
/** Asked of trouble plainly: "again", "late" or "wrong" alone could be anything. */
const ASKED_TROUBLE = new RegExp(TROUBLE.source.replace('|late|cancell?ed|pulled out|wrong|problem|trouble|again', '|cancell?ed|pulled out'), 'i');
const NOT = /\b(?:not|never|n['’]t|no longer|hardly|won['’]?t|didn['’]?t|isn['’]?t|wasn['’]?t|still)\b/i;
const WORKED = /\b(?:fixed(?: it)?|mended|repaired|sorted(?: it)?(?: out)?|solved|cured|(?:is|are|was|were|came|all|it['’]?s|now|runs?|running|working|ran|went|works) (?:back (?:on|up|running)|running(?: again)?|working(?: again)?|going again|fine(?: again| now| since)?|right again|good again|again|as new|sweet|perfectly|properly|well(?: since| again)?|dry (?:again|now|since))|back (?:on|up and running|in action|to normal)|good as new|did the trick|did it\b|that was it|was the (?:cause|trouble|problem|culprit)|held (?:since|all)|no (?:trouble|leaks?|problems?) since|has(?:n['’]?t| not) (?:stopped|failed|leaked|missed|tripped) since)\b/i;
const TRIED = /\b(?:tried|cleared|cleaned|swapped|replaced|reset|restarted|turned|switched|rang|called|changed|checked|took|put|pulled|tightened|loosened|drained|primed|flushed|bled|patched|taped|glued|soldered|refilled|topped|unplugged|plugged|opened|closed|borrowed|hired|bought|ordered|fitted|moved|asked|found|got|used|ran|waited|booked|unblocked|adjusted|greased|oiled|cut|made|sent|wrote|paid)\b/i;
const OUTCOME = /\b(?:no (?:good|luck|better|difference|change)|did(?:n['’]?t| not) (?:help|work|fix|do it)|still (?:dead|leaking|down|stuck|out|blocked|failing|dripping)|that (?:did|was) it|worked)\b/i;
const GAP = 14;
const LONGEST = 45;

const lower = (s: string): string => s.toLocaleLowerCase('en-AU');
/** What somebody asks about, when they ask about a time before; '' for any other words. */
export function askedOf(typed: string): string {
  const text = bareWords(typed).replace(/\s+/g, ' ').replace(/[\s?!.]+$/, '').trim();
  if (text.length > 160) return '';
  for (const re of ASKS) {
    const m = re.exec(text);
    if (m) return m[1].replace(/\s+(?:last time|before|the last time|previously)$/i, '').trim();
  }
  return '';
}

interface About { n: SeenNote; l: DayLine; day: string; trouble: boolean; worked: boolean }

export function lastTime(all: All, typed: string): LastTime | null {
  const about = askedOf(typed);
  if (!about) return null;
  const trouble = ASKED_TROUBLE.test(about);
  const things = rareIn(all).all(about.replace(new RegExp(ASKED_TROUBLE.source, 'gi'), ' '));
  if (!things.length || things.length > 5) return null;
  const least = Math.min(things.length, 2);
  const has = (words: string) => { const w = new Set(thingsIn(words)); return things.filter((r) => w.has(r)).length; };
  const read = (n: SeenNote): About[] => {
    if (n.is === 'person') return [];
    const text = lower(n.text) + lower(n.title);
    if (things.filter((r) => text.includes(r)).length < least) return [];
    const titled = has(n.title) >= least;
    // What was told in one breath is told a sentence at a time.
    const lines = linesOf(all, n).filter((l) => !l.open).flatMap((l) => l.words.split(/(?<=[.!?])\s+(?=[\p{Lu}\d“"])/u).map((words) => ({ ...l, words })));
    const out: About[] = [];
    let opened: { line: number; block: number; indent: number } | null = null;
    for (const l of lines) {
      const mine = has(l.words) >= least;
      // Under its own heading, or on its own page, every line is about it. After the line that says it, only what hangs from
      // that line, or says what was tried or how it went.
      const theirs = !mine && (titled || (!!l.head && has(l.head) >= least) || (opened?.block === l.block && (l.indent > opened.indent || (l.line === opened.line && TRIED.test(l.words)) || (/\b(?:it|this|that|they|them)\b/i.test(l.words) && TRIED.test(l.words)) || OUTCOME.test(l.words) || WORKED.test(l.words))));
      if (mine) opened = { line: l.line, block: l.block, indent: l.indent };
      if (!mine && !theirs) continue;
      out.push({ n, l, day: l.day, trouble: TROUBLE.test(l.words) && (mine || titled || (!!l.head && has(l.head) >= least)), worked: worked(l.words) });
    }
    return out;
  };
  const found = all.notes.flatMap(read).filter((a) => a.day <= all.today && (a.l.sure || a.n.is === 'note' || a.n.is === 'project') && a.l.words.length < 900);
  // Steps ticked on a day that no longer stand in any note, or stand there without it.
  const when = whenOf(all);
  const lines = new Set(found.map((a) => `${a.n.path}\n${a.l.line}`));
  for (const j of [...all.jobs, ...all.pastJobs()]) {
    if (!isTicked(j) || has(j.words) < least) continue;
    const on = when.done(j);
    const n = all.note(j.path);
    const at = lines.has(`${j.path}\n${j.line}`) && found.find((a) => a.n.path === j.path && a.l.line === j.line);
    if (at) { if (on) at.day = on; }
    else if (n && on) found.push({ n, l: { line: j.line, words: j.words, day: on, sure: true, on: null, head: '', block: -1, indent: 0, open: false, done: true }, day: on, trouble: false, worked: worked(j.words) });
  }
  // A line with no day of its own in a page kept for months is not told as when it happened.
  const dated = found.filter((a) => a.l.sure || a.l.done || (a.n.is === 'note' && daysApart(a.n.day, a.n.changed) <= 3))
    .sort((a, b) => a.day.localeCompare(b.day) || a.n.path.localeCompare(b.n.path) || a.l.line - b.l.line);
  // The times it happened: close together it is one time, until it was put right.
  const times: About[][] = [];
  for (const a of dated) {
    const now = times.at(-1);
    const last = now?.at(-1);
    const begins = trouble ? a.trouble && !a.worked : false;
    const over = !!now && now.some((x) => x.worked && x.day < a.day);
    if (!now || !last || daysApart(last.day, a.day) > GAP || daysApart(now[0].day, a.day) > LONGEST || (begins && over)) {
      if (trouble && !a.trouble) { if (now && last && daysApart(last.day, a.day) <= GAP) now.push(a); continue; }
      times.push([a]);
    } else now.push(a);
  }
  const did = (t: readonly About[]) => t.length > 1 ? t.some((a, i) => i > 0 && (a.worked || TRIED.test(a.l.words) || a.l.done || isDoing(a.l.words))) : t[0].worked || (trouble && TRIED.test(t[0].l.words));
  const at = times.findLastIndex(did);
  if (at < 0) return null;
  const whole = times[at];
  // To what put it right, and what else was said that day.
  const end = whole.findLastIndex((a) => a.worked);
  const of = end < 0 ? whole : whole.filter((a, i) => i <= end || a.day === whole[end].day);
  const said = new Set<string>();
  const steps = of.flatMap((a): Step[] => {
    const words = a.l.words;
    const key = lower(words).replace(/[^\p{L}\d]+/gu, ' ').trim();
    if (said.has(key)) return [];
    said.add(key);
    return [{ path: a.n.path, line: a.l.line, title: a.n.title, words, day: a.day, ...(a.worked && { worked: true as const }) }];
  });
  if (!steps.length || steps.length > 24) return null;
  const from = (a: About): From => ({ path: a.n.path, line: a.l.line, title: a.n.title, words: a.l.words, day: a.day });
  return { about, day: steps[0].day, steps, earlier: times.slice(0, at).filter((t) => !trouble || t.some((a) => a.trouble)).toReversed().slice(0, 3).map((t) => ({ day: t[0].day, from: from(t[0]) })) };
}
function worked(words: string): boolean {
  const m = WORKED.exec(words);
  if (!m) return false;
  // "Still not running": nothing is right yet. "Hasn't stopped since" is.
  return /since\b/i.test(m[0]) || !NOT.test(words.slice(Math.max(0, m.index - 26), m.index)) || /\bthat was it|did it\b/i.test(m[0]);
}
