// The story of a line in a sentence or two, and who wrote how much of a note. Only what the copies show is said: a line
// that was there already in the oldest one has no writer, and a line somebody else changed is said to be changed. Pure.

import { diffSeq } from './note-diff';
import { bareLine, wordings, type LineChange, type LineStory, type Stories } from './line-story';
import { lineMark, originSaid, siteOf, spoken, type Origin, type Pasted } from './line-source';
import { wikiWords } from './markdown';
import { joinNames } from './words';
import { cleanAuthor, type VersionAuthor } from './versions';

export type Hand = 'you' | 'ai' | 'other' | 'pasted' | 'unknown';

/** Whose hand an author is. */
export function handOf(by: VersionAuthor | undefined): Hand {
  const who = cleanAuthor(by);
  if (who === 'you' || who === 'restored') return 'you';
  if (who === 'assistant' || who?.startsWith('agent')) return 'ai';
  return who ? 'other' : 'unknown';
}

/** You or an AI, in the middle of a sentence. */
function whoIs(by: VersionAuthor | undefined): string {
  const who = cleanAuthor(by);
  if (who === 'assistant') return 'the assistant';
  if (who?.startsWith('agent')) return who.length > 6 ? `${who.slice(6)}, an AI agent,` : 'an AI agent';
  return 'you';
}
/** The same without what kind of thing it is, for a short line. */
const nameOf = (by: VersionAuthor | undefined) => whoIs(by).replace(/,.*$/, '');

/** Anybody else: how their words came, how they changed something, and where from. */
function way(by: VersionAuthor | undefined): { came: string; by: string; from: string } {
  const who = cleanAuthor(by) ?? '';
  if (who === 'sync:Another PC') return { came: 'It came from another PC', by: 'on another PC', from: 'from another PC' };
  if (who.startsWith('sync:')) return { came: `It came through ${who.slice(5)}`, by: `through ${who.slice(5)}`, from: `through ${who.slice(5)}` };
  if (who === 'automation') return { came: 'An automation put it here', by: 'by an automation', from: 'from an automation' };
  if (who === 'neuralspark') return { came: 'Another app put it here', by: 'by another app', from: 'from another app' };
  return { came: 'It was written outside Ironleaf', by: 'outside Ironleaf', from: 'from outside Ironleaf' };
}
/** "you changed it", "it was changed through OneDrive". */
const changedIt = (by: VersionAuthor | undefined): string => {
  const hand = handOf(by);
  return hand === 'unknown' ? 'it was changed' : hand === 'other' ? `it was changed ${way(by).by}` : `${whoIs(by)} changed it`;
};
const cap = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** "today", "yesterday", "on Tue 3 Nov". */
export function onDay(at: number, now: number): string {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : `on ${dayName(at, now)}`;
}
export function dayName(at: number, now: number): string {
  const d = new Date(at);
  return d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) }).replace(',', '');
}
/** A day after "until": "today", "yesterday", "12 Nov". */
const until = (at: number, now: number) => onDay(at, now).replace(/^on \w+ /, '');

/** A line as it reads: no marks, and a table's row as its cells. */
export function plainLine(line: string): string {
  const said = (/^\s*\|/.test(line) ? line : bareLine(line))
    .replace(/<[^<>]{0,200}>|\*\*|__|==|~~|`/g, '')
    .replace(/!?\[\[([^\]]{0,600})\]\]/g, (_m, inner: string) => wikiWords(inner))
    .replace(/\[([^\]]{0,300})\]\([^)]{0,900}\)/g, '$1');
  const cells = /^\s*\|/.test(line) ? said.split('|').map((c) => c.trim()).filter(Boolean).join(', ') : said;
  return cells.replace(/\s+/g, ' ').trim();
}

/** What a row of a table says about a note named in it: the cell that names it, or, where that holds only the name, the
 *  fullest of the others. Every cell in a row of commas reads as nothing. Null when the line is no table row. */
export function rowSaid(line: string, name: string): string | null {
  if (!/^\s*\|/.test(line)) return null;
  const cells = line.replace(/\[\[([^\]|\\]{0,300})\\?\|([^\]|]{0,300})\]\]/g, '[[$1\u0001$2]]').split('|').map((c) => c.replaceAll('\u0001', '|').trim()).filter(Boolean);
  const words = (c: string) => c.split(/[^\p{L}]+/u).filter((w) => w.length > 1);
  const naming = cells.find((c) => c.toLowerCase().includes(name.toLowerCase()));
  const said = naming ? plainLine(naming) : '';
  const linked = naming ? plainLine((/\[\[[^\]]{0,600}\]\]/.exec(naming) ?? [name])[0]) : name;
  if (words(said.replace(linked, ' ')).length) return said;
  const others = cells.filter((c) => c !== naming).map(plainLine).filter((c) => words(c).length > 1);
  return others.sort((x, y) => words(y).length - words(x).length)[0] ?? '';
}

/** Words short enough to say in a sentence, in quotes; null for more than that. */
function quoted(line: string): string | null {
  const said = plainLine(line);
  return said && said.length <= 90 ? `‘${said}’` : null;
}

/** An earlier wording as it goes back in a line: its box as ticked as it is now, and the line's own name kept. */
export function wordsBack(was: string, now: string): string {
  const box = /^[\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s/.exec(now)?.[1];
  const name = /\s\^[\w-]{1,60}\s*$/.exec(now.slice(-80))?.[0];
  const words = box === undefined ? was : was.replace(/^([\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[).(\]\s)/, (_m, a: string, b: string) => a + box + b);
  return name && !/\s\^[\w-]{1,60}\s*$/.test(words.slice(-80)) ? words.trimEnd() + name : words;
}

/** What went from a line and what came in its place, when that is one short piece: "$4,200" for "$4,650". */
export function pieceChanged(was: string, now: string): { out: string; in: string } | null {
  const words = (s: string) => bareLine(s).slice(0, 3000).match(/\s+|[^\s]+/g) ?? [];
  const [a, b] = [words(was), words(now)];
  let top = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  let end = 0;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const out = a.slice(top, a.length - end).join('').trim();
  const come = b.slice(top, b.length - end).join('').trim();
  if (!out || out.length > 60 || out.length > bareLine(was).length * 0.7) return null;
  return { out: out.replace(/[|,;.]+$/, '').trim() || out, in: come };
}

/** What was done to a line, as one change among its earlier wordings. */
export function changeSaid(c: LineChange, now: number): string {
  const when = onDay(c.at, now);
  const hand = handOf(c.by);
  const named = hand === 'you' || hand === 'ai';
  if (c.kind === 'split') return `Part of a longer line until ${until(c.at, now)}`;
  if (c.kind === 'join') return `More than one line until ${until(c.at, now)}`;
  const [did, was] = c.kind === 'tick' ? ['ticked it', 'Ticked'] : c.kind === 'untick' ? ['took the tick off', 'The tick came off'] : ['changed it', 'Changed'];
  return named ? `${cap(whoIs(c.by))} ${did} ${when}` : `${was}${hand === 'other' ? ` ${way(c.by).by}` : ''} ${when}`;
}

export interface Known {
  now: number;
  pasted?: Pasted;
  /** What the whole note was made of, for a line that came with it. */
  origin?: Origin | null;
}

/** The first sentences of the slip. */
export function storySaid(s: LineStory, line: string, { now, pasted, origin }: Known): string[] {
  const said = spoken(line);
  if (said) return [said.who ? `${said.who} said this, ${said.at} into the recording.` : `This was said ${said.at} into the recording.`];
  const out: string[] = [];
  const when = onDay(s.since, now);
  if (pasted) out.push(`You pasted this in ${onDay(pasted.at, now)}.`);
  else if (origin && handOf(s.by) !== 'other') out.push(`It came ${originSaid(origin)}, and has been here since ${onDay(s.since, now).replace(/^on /, '')}.`);
  else if (s.before) out.push(`It was already here ${when}, in the oldest copy kept, so who wrote it isn’t known.`);
  else if (handOf(s.by) === 'other') out.push(`${way(s.by).came} ${when}.`);
  else if (s.by) out.push(`${cap(whoIs(s.by))} wrote this ${when}.`);
  else out.push(`It was first kept ${when}. It may be a little older, and who wrote it wasn’t noted.`);

  const last = s.changes.at(-1);
  if (!last) return out;
  const reworded = s.changes.filter((c) => c.kind === 'words');
  const lastWords = reworded.at(-1);
  if (lastWords) {
    const list = wordings(s, line);
    const now2 = list[list.length - 1];
    const before = quoted(pieceChanged(lastWords.was, now2)?.out ?? lastWords.was);
    out.push(before ? `It said ${before} until ${until(lastWords.at, now)}, when ${changedIt(lastWords.by)}.` : `${changeSaid(lastWords, now)}.`);
    if (reworded.length > 1) out.push(`It has been changed ${reworded.length === 2 ? 'twice' : `${reworded.length} times`}.`);
  }
  if (last.kind !== 'words') out.push(`${changeSaid(last, now)}.`);
  return out;
}

/** Where pasted words are from, in words. */
export const pastedFrom = (p: Pasted, title: (path: string) => string): string | null => (p.url ? siteOf(p.url) : p.note ? `your note “${title(p.note)}”` : (p.from ?? null));

export interface LineHand {
  hand: Hand;
  /** The one who wrote it first, and whoever changed its words since. */
  by?: VersionAuthor;
  changed?: VersionAuthor;
  since: number;
  /** When its words last changed. */
  last: number;
  pasted?: Pasted;
  /** It came with the page or e-mail the note was made of. */
  origin?: Origin;
}

/** The paste a line came in with: by what it says, or by anything it said before. */
export function pasteOf(s: LineStory | null, line: string, marks: ReadonlyMap<string, Pasted>): Pasted | undefined {
  if (!marks.size) return undefined;
  for (const said of [line, s?.first, ...(s?.changes.map((c) => c.was) ?? [])]) {
    const p = said === undefined ? undefined : marks.get(lineMark(said));
    // Pasted after the line was first here: the same words, from somewhere else.
    if (p && (!s || (!s.before && p.at <= s.since + 60_000))) return p;
  }
  return undefined;
}

/** Whose each line is; null for an empty one, for the note's details and for a transcript, which was said. */
export function handsOf(stories: Stories, marks: ReadonlyMap<string, Pasted>, origin?: Origin | null): (LineHand | null)[] {
  const details = stories.lines[0]?.trim() === '---' ? stories.lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l)) : -1;
  return stories.of.map((s, i): LineHand | null => {
    if (!s || i <= details || !/[\p{L}\p{N}]/u.test(stories.lines[i]) || spoken(stories.lines[i])) return null;
    const pasted = pasteOf(s, stories.lines[i], marks);
    const words = s.changes.filter((c) => c.kind === 'words');
    const first = s.before ? undefined : s.by;
    const came = !pasted && !!origin && s.since === stories.oldest;
    const hand = pasted ? 'pasted' : came ? 'other' : s.before ? 'unknown' : handOf(first);
    const other = words.findLast((c) => pasted || hand === 'unknown' ? true : handOf(c.by) !== hand || (hand !== 'you' && c.by !== first));
    return { hand, ...(first && { by: first }), ...(other?.by && { changed: other.by }), since: s.since, last: words.at(-1)?.at ?? s.since, ...(pasted && { pasted }), ...(came && { origin }) };
  });
}

const tokens = (line: string) => bareLine(line).match(/[\p{L}\p{N}]+(?:[’'.,-][\p{L}\p{N}]+)*/gu) ?? [];

export interface Counted {
  words: number;
  by: Record<Hand, number>;
  /** The others: AIs by name, and where the rest came from. */
  names: { ai: string[]; other: string[] };
}

/** How many of a note's words are whose. A line changed by somebody else counts word by word: what they put in is
 *  theirs, and what they left is still whoever's it was. */
export function countHands(stories: Stories, hands: readonly (LineHand | null)[]): Counted {
  const by: Record<Hand, number> = { you: 0, ai: 0, other: 0, pasted: 0, unknown: 0 };
  const names = { ai: new Set<string>(), other: new Set<string>() };
  let words = 0;
  const name = (who: VersionAuthor | undefined, hand: Hand) => {
    if (hand === 'ai' || hand === 'other') names[hand].add(hand === 'ai' ? nameOf(who) : way(who).from);
  };
  hands.forEach((h, i) => {
    if (!h) return;
    const line = stories.lines[i];
    const said = tokens(line);
    words += said.length;
    const s = stories.of[i]!;
    const changes = s.changes.filter((c) => c.kind === 'words');
    if (h.origin) names.other.add(originSaid(h.origin));
    else name(h.by, h.hand);
    if (!h.changed && !changes.length) {
      by[h.hand] += said.length;
      return;
    }
    let owned: Hand[] = [];
    let was: string[] = [];
    [...changes.map((c) => c.was), line].forEach((text, n) => {
      const next = tokens(text);
      const hand = n ? handOf(changes[n - 1].by) : h.hand;
      const mine: Hand[] = [];
      let k = 0;
      for (const [op] of diffSeq(was, next)) {
        if (op === 'same') mine.push(owned[k++]);
        else if (op === 'del') k++;
        else mine.push(hand);
      }
      if (n) name(changes[n - 1].by, hand);
      [was, owned] = [next, mine];
    });
    for (const hand of owned) by[hand]++;
  });
  return { words, by, names: { ai: [...names.ai], other: [...names.other] } };
}

const n = (x: number) => x.toLocaleString('en-AU');

/** One true sentence: "You wrote 212 of these 260 words. The assistant wrote 31, and 17 were pasted." */
export function countSaid({ words, by, names }: Counted, oldest: string): string {
  if (!words) return 'There are no words here yet.';
  const known = words - by.unknown;
  if (!known) return `All ${n(words)} words were here already ${oldest}, in the oldest copy kept, so who wrote them isn’t known.`;
  const alone = (['you', 'ai', 'other', 'pasted'] as const).find((h) => by[h] === words);
  if (alone === 'you') return `You wrote all ${n(words)} of these words.`;
  if (alone === 'pasted') return `All ${n(words)} of these words were pasted in.`;
  if (alone === 'ai') return `${cap(joinNames(names.ai))} wrote all ${n(words)} of these words.`;
  if (alone) return `All ${n(words)} of these words came ${joinNames(names.other)}.`;
  const parts: string[] = [];
  if (by.ai) parts.push(`${cap(joinNames(names.ai))} wrote ${n(by.ai)}`);
  if (by.other) parts.push(`${n(by.other)} came ${joinNames(names.other)}`);
  if (by.pasted) parts.push(`${n(by.pasted)} ${by.pasted === 1 ? 'was' : 'were'} pasted in`);
  const first = by.you ? `You wrote ${n(by.you)} of these ${n(words)} words.` : `You wrote none of these ${n(words)} words.`;
  const rest = parts.length ? ` ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}` : parts[0]}.` : '';
  const before = by.unknown ? ` ${parts.length || by.you ? 'The other ' : ''}${n(by.unknown)} ${by.unknown === 1 ? 'was' : 'were'} here already ${oldest}, in the oldest copy kept, so nobody can say.` : '';
  return first + cap(rest.trimStart()).replace(/^/, rest ? ' ' : '') + before;
}

/** What the band says of one line. */
export function handSaid(h: LineHand, now: number, title: (path: string) => string): string {
  const since = h.changed ? `, changed ${handOf(h.changed) === 'other' ? way(h.changed).by : `by ${nameOf(h.changed)}`}${h.last !== h.since ? ` ${onDay(h.last, now)}` : ''}` : '';
  if (h.hand === 'pasted') {
    const from = pastedFrom(h.pasted!, title);
    return `Pasted ${onDay(h.pasted!.at, now)}${from ? ` from ${from}` : ''}${since}`;
  }
  if (h.origin) return `It came ${originSaid(h.origin)}${since}`;
  if (h.hand === 'unknown') return `Here already ${onDay(h.since, now)}${since}`;
  if (h.hand === 'other') return `${way(h.by).came} ${onDay(h.since, now)}${since}`;
  return `${cap(nameOf(h.by))} wrote this ${onDay(h.since, now)}${since}${!h.changed && h.last !== h.since ? `, and changed it ${onDay(h.last, now)}` : ''}`;
}
