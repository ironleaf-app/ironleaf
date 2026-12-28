// What to keep when there isn't time for all of it. Every piece of a note (shared/lean-cut.ts) is weighed: how much of the rest
// is about the same thing, where it stands, what it holds, and what the person did to it. From that comes the stop at which
// each one rests as the page is leant back from, and the best that can be read in so many words. Nothing is rewritten:
// what is left is the note's own lines in their own order. No AI, no window, no files. tests/lean.test.mjs.

import { LAST_STOP, LEAN_STOPS } from './lean-stops';
import { cellsOf, cutNote, type Block, type Cut, type Piece } from './lean-cut';
import { parseTaskLine } from './tasks';
import { plural } from './words';

/** Words read in a minute, as the fore-edge counts them (note-shelf.ts). */
export const A_MINUTE = 230;

export { LAST_STOP, LEAN_STOPS };

export interface Lean extends Cut {
  /** 0 to 1: how much each piece matters. */
  weight: Float64Array;
  /** The level (0 to 4) from which each piece rests. A heading's is kept by what stands under it as well. */
  rests: Float64Array;
  /** The pieces in the order they are worth reading, for so many words. */
  order: number[];
  /** The line that says most, or -1 for a note with nothing in it. */
  one: number;
  /** Words to read in all of it. */
  words: number;
  /** A task still open, and one past its day. */
  open: Uint8Array;
  late: Uint8Array;
}

export interface LeanAbout {
  title?: string;
  now?: Date;
  /** Words somebody left a comment on. */
  remarked?: readonly string[];
}

// ── Words, told apart ──

const COMMON = new Set(
  'a about above after again against all almost also although always am an and any are aren’t as at away back be because been before being below between both but by came can can’t come could couldn’t did didn’t do does doesn’t doing don’t down during each either else even ever every few first for from further get gets getting give go goes going gone got had has hasn’t have haven’t having he her here hers herself him himself his how however i if in into is isn’t it its itself i’d i’ll i’m i’ve just know last least let like little look lot made make many may maybe me might more most much must my myself need never new next no nor not nothing now of off often on once one only onto or other our ours out over own per perhaps put quite rather really said same say says see seen she should since so some something still such take than that that’s the their theirs them themselves then there these they they’re thing things think this those though through to too two under until up upon us use used very was wasn’t way we we’ll we’re we’ve well went were what when where whether which while who whom whose why will with within without won’t would wouldn’t yes yet you your yours'.split(' '),
);
const FRENCH_AND_MAORI = new Set('le la les un une des du de et en est que qui dans pour sur avec pas plus ce cette ces se sa son ses il elle ils elles nous vous je tu on ne au aux par ou où mais comme te ngā ki ko he i o ka kua me mō nō nā rā hoki kei hei ana tēnā tēnei'.split(' '));

/** A word brought down to what it is about: "quotes", "quoted" and "quoting" are one. */
function stem(word: string): string {
  let w = word.replace(/['’]s?$/, '');
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(?:s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/[su]s$/.test(w)) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w.length > 4 && w.at(-1) === w.at(-2) && w.at(-1) !== 'l' ? w.slice(0, -1) : w;
}

function subjects(words: string): string[] {
  const out = new Set<string>();
  for (const [raw] of words.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu)) {
    const w = raw.replace(/'/g, '’');
    if (/[\u3040-\u9fff\uac00-\ud7af]/.test(w)) for (let i = 0; i + 1 < w.length && i < 400; i++) out.add(w.slice(i, i + 2));
    else if (w.length > 1 && !COMMON.has(w) && !FRENCH_AND_MAORI.has(w) && !/^\d{1,2}$/.test(w)) out.add(stem(w));
  }
  return [...out];
}

// ── What a line holds ──

const SETTLED = /\b(?:decided|agreed|approved?|recommend(?:s|ed)?|must|ha(?:s|ve|d) to|needs? to|deadline|chose|settled|realised|going (?:to go )?with|signed|promised|confirmed|cannot|due by)\b/gi;
const TURNS = /\b(?:will|(?:i|we)['’]ll|won['’]t|because|but|instead|only|can['’]t|don['’]t|never|unless|until|before|should|so that|although|so (?:we|the|it|i|he|she|they)|therefore|means|expect(?:s|ed)?|if|would (?:save|cost|get|take|mean|pay|be|help)|caus(?:e|ed|es)|risk|best|worst|costs?|saves?|cheapest)\b/gi;
const MONEY = /[$€£¥]\s?\d|(?<![\d,.])\d[\d,.]{0,24}\s?(?:dollars|k\b|million|grand)\b/i;
const MEASURE = /(?:(?<![\d,.])\d[\d,.]{0,24}|\b(?:two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety))\s?(?:%|°\s?[cf]?|percent|per cent|kg|g|km|m|mm|cm|ml|l|hours?|hrs?|minutes?|mins?|seconds?|days?|weeks?|months?|years?|metres?|people|times)(?![\p{L}])/iu;
const DAY = /\b(?:\d{4}-\d\d-\d\d|\d{1,2}(?:st|nd|rd|th)?\s(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:january|february|march|april|june|july|august|september|october|november|december)|tomorrow|easter|christmas)\b/i;
const NAMED = /\[\[|(?<=[\p{Ll},;]\s)\p{Lu}[\p{Ll}’']{2,}/u;

/** Manners, letterheads and the small print: nobody's reason for keeping a note. */
const MANNERS =
  /^(?:(?:hi|hello|hey|dear|g['’]day|kia ora|tēnā koe|bonjour|salut|good (?:morning|afternoon|evening))\b.{0,40}[,!.]?$|(?:(?:kind(?:est)?|warm(?:est)?|best|many)\s)?(?:regards|wishes|thanks)\b.{0,30}$|(?:cheers|thanks|thank you|ta|yours (?:sincerely|faithfully|truly)|sincerely|ngā mihi|nāku noa|cordialement|bien à (?:vous|toi)|merci)\b.{0,30}$)|\b(?:hope (?:you|this|all|everyone)\b.{0,40}\b(?:well|finds)|as per my|per my last|(?:don['’]t|do not) hesitate|for (?:ease of|your) reference|please find attached|see attached|sent from my|intended recipient|legally privileged|confidential|unsubscribe|view (?:this|it) in your browser|out of (?:the )?office|j['’]espère que)\b/i;
const LETTERHEAD = /^(?:from|sent|to|cc|bcc|date|subject|reply-to|de|envoyé|à|objet)\s?:\s?\S|^on .{6,80}\bwrote:?$|^-{2,}\s?(?:original|forwarded) message|^begin forwarded/i;
const SIGN_OFF = /^(?:(?:kind(?:est)?|warm(?:est)?|best|many)\s)?(?:regards|wishes)[,.!]?$|^(?:cheers|thanks|many thanks|yours (?:sincerely|faithfully|truly)|ngā mihi|cordialement|merci)[,.!]?$/i;
/** A line that leans on the one before it, and one whose "she" was named further back. */
const LEANS = /^["'“‘(]?(?:this|that|these|those|it|its|it['’]s|he|he['’]s|she|she['’]s|they|they['’]re|them|his|her|their|but|and|so|or|which|however|otherwise|then|also|either way|if not|if so|after that|because of that|the (?:latter|former|other|others|rest|second|third)|ce(?:la|ci)?|il|elle|mais|donc)\b/i;
const WHO = /^["'“‘(]?(?:it|its|it['’]s|he|he['’]s|she|she['’]s|they|they['’]re|his|her|their|il|elle)\b/i;
const SUMS_UP = /^["'“‘(]?(?:in short|overall|so,|in the end|the (?:point|upshot|answer|main thing|catch|trick|plan)|most of|we recommend|recommendation|conclusion|decision|summary|tl;?dr|bottom line)\b/i;
const SUMMARY_HEAD = /\b(?:summary|in short|overview|decisions?|decided|outcomes?|recommend\w*|conclusions?|actions?|next steps|where we are|the plan|tl;?dr|key (?:points|findings|dates))\b/i;
const ASIDE_HEAD = /\b(?:thanks|acknowledge\w*|links|references|see also|further reading|appendix|attendees|apologies|transcript|changes|change log|changelog|history|sources|credits|footnotes)\b/i;
const TOTAL_ROW = /^\W*(?:(?:grand |sub)?total|sum|balance|net|average|left over|overall)\b/i;
const LATE_ROW = /\b(?:late|overdue|behind|unpaid|failed|missing|urgent)\b/i;
export const IN_SHORT = /^in short\b/i;

const share = (text: string, re: RegExp, each: number, most: number): number => Math.min(most, (text.match(re)?.length ?? 0) * each);

function holds(p: Piece, raw: string): number {
  const w = p.words;
  let n = share(w, SETTLED, 0.18, 0.26) + share(w, TURNS, 0.05, 0.12);
  if (MONEY.test(w)) n += 0.1;
  if (MEASURE.test(w)) n += 0.07;
  if (DAY.test(w)) n += 0.06;
  if (NAMED.test(raw)) n += 0.03;
  if (/\?["'”’)]*$/.test(w)) n += 0.14;
  if (SUMS_UP.test(w)) n += 0.12;
  return Math.min(0.42, n);
}

/** Bold, highlighted or underlined: they said it matters. By how much of the line it covers. */
function stressed(raw: string): number {
  if (!/\*\*|==|__|<mark|<u>/.test(raw)) return 0;
  let covered = 0;
  for (const m of raw.matchAll(/\*\*([^*]+)\*\*|==([^=]+)==|__([^_]+)__|<mark[^<>]{0,60}>([^<]+)<\/mark>|<u>([^<]+)<\/u>/g)) covered += m[0].length;
  return covered ? 0.1 + 0.22 * Math.min(1, covered / Math.max(1, raw.trim().length)) : 0;
}

// ── Weighing ──

/** How much of the rest of the note is about the same thing: a line is as good as its words, a word is as good as its lines,
 *  round and round until it settles. */
function central(about: string[][], votes: readonly number[]): Float64Array {
  const ids = new Map<string, number>();
  const lines = about.map((words) => words.map((w) => ids.get(w) ?? (ids.set(w, ids.size), ids.size - 1)));
  const seen = new Uint32Array(ids.size);
  for (const l of lines) for (const w of l) seen[w]++;
  let word = new Float64Array(ids.size).fill(1);
  const line = new Float64Array(lines.length);
  for (let turn = 0; turn < 10; turn++) {
    lines.forEach((l, i) => {
      let sum = 0;
      for (const w of l) if (seen[w] > 1) sum += word[w];
      line[i] = sum / (5 + l.length ** 0.8);
    });
    const next = new Float64Array(ids.size);
    lines.forEach((l, i) => {
      for (const w of l) next[w] += line[i] * votes[i];
    });
    let most = 1e-9;
    for (let w = 0; w < next.length; w++) most = Math.max(most, (next[w] /= Math.sqrt(seen[w])));
    word = next.map((v) => 0.15 + (0.85 * v) / most);
  }
  // In a day's diary the same word comes up twice by chance, and says little about what the day was about.
  const all = lines.reduce((n, l) => n + l.length, 0);
  const again = lines.reduce((n, l) => n + l.filter((w) => seen[w] > 2).length, 0);
  const one = Math.min(1, Math.max(0.3, (2.4 * again) / Math.max(1, all)));
  const most = line.reduce((a, b) => Math.max(a, b), 1e-9);
  return line.map((v) => (one * v) / most);
}

const isWords = (p: Piece) => p.kind === 'words' || p.kind === 'title';

export function leanOf(text: string, { title = '', now = new Date(), remarked = [] }: LeanAbout = {}): Lean {
  const cut = cutNote(text);
  const { blocks, pieces } = cut;
  const raw = (i: number): string => {
    const b = blocks[pieces[i].block];
    const [from, to] = b.spans[i - b.first];
    return text.slice(from, to);
  };
  const name = new Set(subjects(title));
  const shortBox = blocks.findIndex((b) => b.kind === 'title' && IN_SHORT.test(pieces[b.first].words));
  const old = (p: Piece) => shortBox >= 0 && (p.block === shortBox || blocks[p.block].callout === shortBox);
  const about = pieces.map((p) => (p.kind === 'code' || old(p) ? [] : subjects(p.words)));
  const middle = central(about, pieces.map((p) => (old(p) ? 0 : p.kind === 'heading' ? 2 : p.kind === 'row' || blocks[p.block].quoted ? 0.4 : 1)));

  const weight = new Float64Array(pieces.length);
  const open = new Uint8Array(pieces.length);
  const late = new Uint8Array(pieces.length);
  const urgency = new Map<number, number>();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  /** The first and the last thing said under each heading. */
  const firstIn = new Map<number, number>();
  const lastIn = new Map<number, number>();
  pieces.forEach((p, i) => {
    if (p.kind !== 'words' || !p.count || old(p)) return;
    if (!firstIn.has(p.head)) firstIn.set(p.head, i);
    lastIn.set(p.head, i);
  });
  const listed = shortLists(cut);
  let signed = -1;
  pieces.forEach((p, i) => {
    const b = blocks[p.block];
    if (p.kind === 'heading') {
      weight[i] = 0.6 - 0.08 * b.level;
      signed = -1;
    } else if (p.kind === 'task') {
      const task = raw(i).length < 1500 ? parseTaskLine(`- [${b.mark}] ${raw(i)}`, now) : null;
      open[i] = task?.done || /[xX-]/.test(b.mark) ? 0 : 1;
      late[i] = open[i] && task?.due && task.due < today ? 1 : 0;
      weight[i] = !open[i] ? 0.05 : late[i] ? 1 : task?.due ? 0.85 : 0.75;
      if (open[i]) urgency.set(i, task?.due ? Date.parse(task.due) : 9e12);
    } else if (p.kind === 'row') {
      const cells = raw(i);
      const top = i === b.first;
      const total = !top && TOTAL_ROW.test(p.words);
      const loud = /\*\*|==|<mark/.test(cells) || LATE_ROW.test(p.words);
      weight[i] = top ? 0 : total ? 0.6 : loud ? 0.52 : 0.16 + 0.1 * middle[i];
    } else if (isWords(p) && p.count) {
      const w = p.words;
      const words = raw(i);
      if (b.quoted) signed = -1;
      if (SIGN_OFF.test(w)) signed = p.block;
      else if (LETTERHEAD.test(w)) signed = -1;
      let n = 0.36 * middle[i] + holds(p, words) + stressed(words);
      if (name.size) n += 0.08 * Math.min(1, about[i].filter((x) => name.has(x)).length / 2);
      if (firstIn.get(p.head) === i) n += 0.09;
      if (i === b.first && b.last - b.first > 1) n += b.item ? 0.08 : 0.04;
      if (lastIn.get(p.head) === i && SETTLED.test(w)) n += 0.05;
      SETTLED.lastIndex = 0;
      const said = p.head >= 0 ? pieces[p.head].words : '';
      if (SUMMARY_HEAD.test(said)) n += 0.1;
      if (ASIDE_HEAD.test(said)) n -= 0.22;
      if (b.callout >= 0) n += p.kind === 'title' ? 0.16 : 0.12;
      if (remarked.some((r) => r.length > 3 && words.includes(r))) n += 0.2;
      if (LEANS.test(w)) n -= WHO.test(w) ? 0.04 : 0.08;
      if (listed.has(p.block)) n -= 0.16;
      if (MANNERS.test(w) || LETTERHEAD.test(w)) n -= 0.6;
      else if (signed >= 0 && p.block > signed) n -= 0.4;
      if (b.quoted) n = n * 0.55 - 0.05;
      if (/:["”*_=]*\s*$/.test(words)) n -= 0.16;
      if (p.count < 4) n -= 0.14;
      else if (p.count < 7) n -= 0.05;
      if (p.count > 45) n -= 0.08;
      if (!about[i].length) n -= 0.2;
      weight[i] = Math.max(0.01, Math.min(1, n));
    } else weight[i] = p.kind === 'picture' ? 0.2 : p.kind === 'embed' ? 0.1 : 0.02;
  });

  // ── In what order they are worth reading ──
  /** Lines to choose from: the note's own words, and a table's rows. */
  const lines = pieces.map((_, i) => i).filter((i) => (isWords(pieces[i]) || (pieces[i].kind === 'row' && weight[i] > 0)) && !old(pieces[i]) && pieces[i].count > 0);
  const chosen = new Uint8Array(pieces.length);
  const told = new Map<string, number>();
  const heard = new Set<string>();
  const taken = new Map<number, number>();
  /** What it is worth now: less when its words have been said, and when its part of the note has had its turn. */
  const worth = (i: number): number => {
    const words = about[i];
    const said = words.reduce((n, w) => n + Math.min(1, (told.get(w) ?? 0) / 3), 0) / Math.max(4, words.length);
    const n = taken.get(pieces[i].head) ?? 0;
    // Said before word for word: a pasted note says some things ten times.
    const again = pieces[i].count > 3 && heard.has(pieces[i].words) ? 0.5 : 0;
    return weight[i] - again - 0.05 * said - Math.max(0, said - 0.6) * 0.5 + (n ? -0.035 * Math.min(4, n - 1) : 0.11);
  };
  /** A piece and what it makes no sense without. */
  const withNeeds = (i: number): number[] => {
    const out: number[] = [];
    for (let at = i; at >= 0 && !chosen[at] && !out.includes(at); at = pieces[at].up) out.push(at);
    const before = leansOn(cut, i);
    if (before >= 0 && !chosen[before] && weight[before] > 0.05) out.push(before);
    return out;
  };
  const order: number[] = [];
  /** What each line is worth, best at the top; of two the same, the one looked at last. */
  const heap = lines.map((i) => [worth(i), 0, i] as [worth: number, turn: number, line: number]);
  const beats = (a: number, b: number): boolean => (heap[a][0] - heap[b][0] || heap[a][1] - heap[b][1] || heap[b][2] - heap[a][2]) > 0;
  const sink = (at: number): void => {
    for (let to = at; ; at = to) {
      for (const k of [2 * at + 1, 2 * at + 2]) if (k < heap.length && beats(k, to)) to = k;
      if (to === at) return;
      [heap[at], heap[to]] = [heap[to], heap[at]];
    }
  };
  for (let k = heap.length >> 1; k--; ) sink(k);
  let turn = 0;
  const pop = (): number => {
    // What a line is worth only falls, so the first that is still worth what it was is the best there is.
    for (;;) {
      const [, , i] = heap[0];
      const v = worth(i);
      if (v < Math.max(heap[1]?.[0] ?? -Infinity, heap[2]?.[0] ?? -Infinity)) {
        heap[0] = [v, ++turn, i];
        sink(0);
        continue;
      }
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        sink(0);
      }
      return i;
    }
  };
  while (heap.length) {
    const i = pop();
    if (chosen[i]) continue;
    for (const j of withNeeds(i)) {
      chosen[j] = 1;
      order.push(j);
      heard.add(pieces[j].words);
      for (const w of about[j]) told.set(w, (told.get(w) ?? 0) + 1);
    }
    taken.set(pieces[i].head, (taken.get(pieces[i].head) ?? 0) + 1);
  }

  const one = oneOf(cut, weight, lines, order, urgency);
  const rests = restingAt(cut, { weight, order, one, open, urgency, old });
  return { ...cut, weight, rests, order: [...jobsFirst(urgency, late, order, weight, one)], one, words: pieces.reduce((n, p) => n + p.count, 0), open, late };
}

/** The line a piece makes no sense without: the one before it, or where its "she" was last named. -1 when it stands alone. */
function leansOn({ blocks, pieces }: Cut, i: number): number {
  const p = pieces[i];
  const { first } = blocks[p.block];
  if (i <= first || p.kind !== 'words' || !LEANS.test(p.words)) return -1;
  let at = i - 1;
  if (WHO.test(p.words)) while (at > first && i - at < 5 && WHO.test(pieces[at].words)) at--;
  return at;
}

/** Lists of short things (what to buy, who came): half of one tells nobody anything, so they rest together. */
function shortLists({ blocks, pieces }: Cut): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < blocks.length; i++) {
    let to = i;
    while (to < blocks.length && blocks[to].item && blocks[to].kind === 'words') to++;
    const run = blocks.slice(i, to);
    if (run.length > 3 && run.filter((b) => pieces[b.first].count < 8 && b.last - b.first === 1).length > run.length * 0.7) for (let j = i; j < to; j++) out.add(j);
    i = Math.max(i, to - 1);
  }
  return out;
}

/** The line that says most, on its own: a whole sentence, not too long, that doesn't lean on another. */
function oneOf({ blocks, pieces }: Cut, weight: Float64Array, lines: readonly number[], order: readonly number[], urgency: ReadonlyMap<number, number>): number {
  let best = -1;
  let most = -1;
  for (const [at, i] of lines.entries()) {
    const p = pieces[i];
    if (p.kind === 'row') continue;
    const n = weight[i] - (LEANS.test(p.words) ? 0.2 : 0) - (p.count < 5 ? 0.25 : 0) - Math.max(0, p.count - 26) * 0.012 - (/\?["'”’)]*$/.test(p.words) ? 0.12 : 0) - (blocks[p.block].quoted ? 0.2 : 0) + (at < lines.length / 4 ? 0.03 : 0);
    if (n > most) [most, best] = [n, i];
  }
  // A list of jobs with hardly a word round it is about its first job.
  if (best >= 0 && (most > 0.12 || !urgency.size)) return best;
  return [...urgency].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]?.[0] ?? order[0] ?? pieces.findIndex((p) => p.count > 0);
}

/** For so many words: the line that says most, what is late, then jobs and lines by what each is worth. */
function* jobsFirst(urgency: ReadonlyMap<number, number>, late: Uint8Array, order: readonly number[], weight: Float64Array, one: number): Generator<number> {
  const jobs = [...urgency.keys()].sort((a, b) => urgency.get(a)! - urgency.get(b)! || a - b);
  const given = new Set<number>();
  const give = function* (i: number | undefined) {
    if (i === undefined || i < 0 || given.has(i)) return;
    given.add(i);
    yield i;
  };
  yield* give(one);
  for (const j of jobs) if (late[j]) yield* give(j);
  // Two lines, then a job, until the jobs run out: neither shuts the other out.
  const left = jobs.filter((j) => !late[j]);
  for (const i of order) {
    yield* give(i);
    if (weight[i] > 0 && given.size % 3 === 2) yield* give(left.shift());
  }
  for (const j of left) yield* give(j);
}

/** At which level each piece rests. Words go by what they are worth, so many of them at each stop; code, pictures and what is
 *  done go early; jobs stay until the last stop, the late ones longest. */
function restingAt({ blocks, pieces }: Cut, of: { weight: Float64Array; order: readonly number[]; one: number; open: Uint8Array; urgency: ReadonlyMap<number, number>; old(p: Piece): boolean }): Float64Array {
  const rests = new Float64Array(pieces.length);
  const all = of.order.reduce((n, i) => n + pieces[i].count, 0);
  // A long note is leant further back from: a third of it is still a lot to read. Of a few lines, a sixth is hardly one.
  const long = Math.min(1, Math.max(0, all - 250) / 1750);
  const few = Math.max(0, 1 - all / 250);
  const key = 0.42 - 0.12 * long;
  const short = 0.17 - 0.08 * long + 0.14 * few;
  let sum = 0;
  for (const i of of.order) {
    // Where its middle falls: the best line is there at the stop even when it is most of what fits.
    const c = (sum + pieces[i].count / 2) / Math.max(1, all);
    sum += pieces[i].count;
    rests[i] = c > key ? (1 - c) / (1 - key) : c > short ? 1 + (key - c) / (key - short) : 2 + (short - c) / short;
    // What says next to nothing isn't a key line, however little else there is.
    rests[i] = Math.min(of.weight[i] < 0.1 ? 0.96 : 2.96, Math.max(0.06, rests[i]));
  }
  const jobs = [...of.urgency.keys()].sort((a, b) => of.urgency.get(b)! - of.urgency.get(a)! || b - a);
  jobs.forEach((i, n) => (rests[i] = 3.15 + (0.8 * (n + 1)) / jobs.length));
  pieces.forEach((p, i) => {
    const b = blocks[p.block];
    if (p.kind === 'heading') rests[i] = 3.5;
    else if (p.kind === 'task' && !of.open[i]) rests[i] = 0.4;
    else if (p.kind === 'code') rests[i] = 0.12;
    else if (p.kind === 'embed') rests[i] = 0.6;
    else if (p.kind === 'picture') rests[i] = 1.5;
    else if (p.kind === 'rule' || of.old(p) || (!p.count && p.kind !== 'title')) rests[i] = 0.04;
    else if (p.kind === 'title') rests[i] = Math.max(rests[i], 0.5);
    if (b.kind === 'row' && i === b.first) rests[i] = 0;
  });
  if (of.one >= 0) rests[of.one] = 9;
  // Nothing outlasts what it hangs from.
  for (let i = pieces.length - 1; i >= 0; i--) for (let at = pieces[i].up; at >= 0; at = pieces[at].up) if (at !== of.one && of.one !== i) rests[at] = Math.max(rests[at], rests[i]);
  return rests;
}

// ── What stays ──

const HEADINGS_FROM = 2.6;

/** What stays at a level: 0 is every word, 4 is one line, and anywhere between. */
export function keepAt(note: Lean, level: number): Uint8Array {
  const { pieces, rests } = note;
  const keep = new Uint8Array(pieces.length);
  if (level <= 0) return keep.fill(1);
  pieces.forEach((p, i) => (keep[i] = p.kind !== 'heading' && rests[i] > level ? 1 : 0));
  if (level >= LAST_STOP) return keep;
  const all = level >= HEADINGS_FROM && level < 3.5;
  pieces.forEach((p, i) => {
    if (p.kind === 'heading') keep[i] ||= all && p.count ? 1 : 0;
    else if (keep[i]) for (let at = p.head; at >= 0 && !keep[at]; at = pieces[at].head) keep[at] = 1;
  });
  return keep;
}

/** The best that can be read in so many words, headings counted. */
export function keepWords(note: Lean, most: number): Uint8Array {
  const { pieces, words, order } = note;
  const keep = new Uint8Array(pieces.length);
  if (words <= most) return keep.fill(1);
  let left = most;
  let missed = 0;
  for (const i of order) {
    if (keep[i]) continue;
    const bring: number[] = [];
    for (let at = i; at >= 0 && !keep[at]; at = pieces[at].up) bring.push(at);
    const before = leansOn(note, i);
    if (before >= 0 && !keep[before]) bring.push(before);
    for (let at = pieces[i].head; at >= 0 && !keep[at]; at = pieces[at].head) bring.push(at);
    const cost = bring.reduce((n, j) => n + pieces[j].count, 0);
    if (cost > left && left < most) {
      // A shorter one further down may still fit.
      if (++missed > 40) break;
      continue;
    }
    for (const j of bring) keep[j] = 1;
    left -= cost;
    if (left <= 0) break;
  }
  return keep;
}

/** What stays of a note leant back this far, or in so many minutes, with the pieces that were opened by hand. */
export function keepOf(note: Lean, { level, minutes = null, opened }: { level: number; minutes?: number | null; opened?: Iterable<number> }): Uint8Array {
  const keep = minutes ? keepWords(note, minutes * A_MINUTE) : keepAt(note, level);
  for (const i of opened ?? []) if (i < keep.length) keep[i] = 1;
  return keep;
}

export const wordsKept = (note: Lean, keep: Uint8Array): number => note.pieces.reduce((n, p, i) => n + (keep[i] ? p.count : 0), 0);

/** How long so many words take: "20 sec", "1 min", "9 min". */
export function readingTime(words: number): string {
  const seconds = (words / A_MINUTE) * 60;
  return seconds < 55 ? `${Math.max(5, Math.ceil(seconds / 5) * 5)} sec` : `${Math.max(1, Math.round(seconds / 60))} min`;
}

export interface Rest {
  /** The kept piece it lies after; -1 at the top of the note. */
  after: number;
  /** Its pieces: from the first, up to but not including the last. */
  from: number;
  to: number;
  /** How many things are resting, and what they are: "6 sentences". */
  count: number;
  say: string;
}

/** What is resting, a run at a time between the pieces that stay. */
export function restsOf(note: Lean, keep: Uint8Array): Rest[] {
  const { pieces, blocks } = note;
  const out: Rest[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (keep[i]) continue;
    let to = i;
    while (to < pieces.length && !keep[to]) to++;
    const n = { sentence: 0, line: 0, job: 0, row: 0, heading: 0, picture: 0, code: 0, note: 0 };
    for (let j = i; j < to; j++) {
      const p = pieces[j];
      if (p.kind === 'words' && p.count) n[blocks[p.block].item ? 'line' : 'sentence']++;
      else if (p.kind === 'title') n.line++;
      else if (p.kind === 'task') n.job++;
      else if (p.kind === 'row' && j > blocks[p.block].first) n.row++;
      else if (p.kind === 'heading') n.heading += p.count ? 1 : 0;
      else if (p.kind === 'picture' || p.kind === 'code') n[p.kind]++;
      else if (p.kind === 'embed') n.note++;
    }
    const said: [number, string][] = [
      [n.sentence, plural(n.sentence, 'sentence')],
      [n.line, plural(n.line, n.sentence ? 'line of a list' : 'line', n.sentence ? 'lines of lists' : 'lines')],
      [n.job, plural(n.job, 'job')],
      [n.row, plural(n.row, 'row')],
      [n.picture, plural(n.picture, 'picture')],
      [n.code, plural(n.code, 'block of code', 'blocks of code')],
      [n.note, plural(n.note, 'note shown here', 'notes shown here')],
      [n.heading, plural(n.heading, 'heading')],
    ];
    const there = said.filter(([many]) => many);
    const count = there.reduce((sum, [many]) => sum + many, 0);
    // Two kinds are said in full; of more than that, the one there is most of.
    const [most] = there.toSorted((x, y) => y[0] - x[0]);
    if (count) out.push({ after: i - 1, from: i, to, count, say: there.length > 2 ? `${most[1]} and ${count - most[0]} more` : there.map(([, words]) => words).join(' and ') });
    i = to - 1;
  }
  return out;
}

/** One line for a note: the one in it that says most, as plain words. '' when there is nothing to say. */
export function oneLine(text: string, about?: LeanAbout): string {
  const note = leanOf(text, about);
  return note.one < 0 ? '' : note.pieces[note.one].words;
}

export { cellsOf };
export type { Block, Piece };
