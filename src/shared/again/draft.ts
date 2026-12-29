// The update, written on the day: the next of a run that tells how things went, with its parts filled from the week's own
// work, put the way the last few were put: their marks, their length, whether they say "Painted the front" or "Paint the
// front", whether each line opens with its project. Only what the notes hold is written. Pure; tests/again-draft.test.mjs.

import type { Begun, Written } from './shape';

export interface Told {
  words: string;
  /** The project it is of, when the update tells of more than one. */
  project?: string | null;
}
/** What the week held. */
export interface WeekFacts {
  done: Told[];
  moved: Told[];
  next: Told[];
  risks: Told[];
  decided: Told[];
}
export type PartKind = keyof WeekFacts;
export interface Drafted {
  text: string;
  /** How many of each were written in. */
  put: Record<PartKind, number>;
}

const NAME = /\b(?:status|updates?|report|progress|news ?letter|round[- ]?up|highlights|check[- ]?in|stand[- ]?up|wrap[- ]?up)\b/i;
const KINDS: [PartKind, RegExp][] = [
  ['next', /^(?:next\b(?! of kin)|coming\b|up next|to come|plan(?:s|ned)?\b|ahead\b|looking ahead|to do\b|focus\b|priorities\b|what(?:['’]s| is) next)/],
  ['done', /^(?:done\b|finished\b|completed?\b|shipped\b|closed\b|achieve\w*|wins\b|highlights\b|progress\b|(?:this|last|the) (?:past )?(?:week|fortnight|month|quarter)\b|what (?:we|i|got|was) (?:did|finished|done|got done)|what(?:['’]s| is) done|what happened|accomplish\w*|delivered\b)/],
  ['risks', /^(?:risks?\b|issues?\b|block\w*|concerns?\b|problems?\b|stuck\b|slipping\b|late\b|watch\w*|help\b|(?:what )?(?:i|we) need\b|needs?\b|asks?\b|waiting\b)/],
  ['moved', /^(?:chang\w*|moved\b|what (?:has )?(?:moved|changed)|dates\b|slipped\b)/],
  ['decided', /^(?:decisions?\b|decided\b|agreed\b)/],
];
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const LINE = /^(\s{0,3}(?:[-*+]|\d{1,3}[.)])\s+)(?:\[.\]\s+)?(\S.*)$/u;
const plain = (s: string): string => s.toLowerCase().replace(/[*_`~:]|\p{Extended_Pictographic}|️/gu, '').trim();
/** What a part of an update tells, by its heading. */
export const kindOf = (heading: string): PartKind | null => KINDS.find(([, is]) => is.test(plain(heading)))?.[0] ?? null;

const headsOf = (text: string): string[] => text.split('\n').flatMap((l) => { const h = HEADING.exec(l); return h ? [h[2]] : []; });
/** Whether a run tells how things went: it says so in its name, or it has a part for what was done and one for what is next. */
export function isUpdate(name: string, last: string): boolean {
  const kinds = new Set(headsOf(last).map(kindOf));
  return kinds.has('done') && (kinds.has('next') || kinds.has('risks')) || (NAME.test(name) && (kinds.has('done') || kinds.has('next')));
}

const ODD: Record<string, string> = { send: 'sent', buy: 'bought', get: 'got', write: 'wrote', make: 'made', find: 'found', choose: 'chose', pay: 'paid', meet: 'met', take: 'took', run: 'ran', set: 'set', put: 'put', cut: 'cut', hang: 'hung', ring: 'rang', build: 'built', lay: 'laid', give: 'gave', bring: 'brought', tell: 'told', sell: 'sold', go: 'went', do: 'did', see: 'saw', hold: 'held', draw: 'drew', drive: 'drove', read: 'read', let: 'let', speak: 'spoke', think: 'thought', win: 'won', begin: 'began', bend: 'bent', lend: 'lent', keep: 'kept', leave: 'left', hire: 'hired', redo: 'redid', rewrite: 'rewrote', reset: 'reset' };
const VERBS = new Set('add agree answer approve arrange ask back bill book call cancel change charge chase check clean clear close collect compare confirm copy count decide delete deliver design dig draft drop email empty enter file fill finish fit fix follow glue grade hand help import install introduce invoice label launch list load lock log look mail mark match measure mend move name offer open order organise organize pack paint patch pick plan plant plug post prepare price print process publish pull push quote raise record refund register remove renew repair replace reply report request research reserve return review sand save scan schedule seal settle share ship show sign sketch sort start stock stop store submit swap sweep talk test tidy tile trade train transfer trim turn update upgrade upload visit walk warn wash weigh wire wrap'.split(' '));
/** "Paint the front" as it is told afterwards: "Painted the front". Words that open with no verb known here stay as they are. */
export function toldAfter(words: string): string {
  const m = /^(\p{L}+)(.*)$/su.exec(words);
  if (!m) return words;
  const verb = m[1].toLowerCase();
  const past = ODD[verb] ?? (VERBS.has(verb) ? (/e$/.test(verb) ? `${verb}d` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ied` : /^(?:cancel|chat|drop|fit|label|model|plan|plug|ship|stop|swap|trim|wrap|log|scan|submit)$/.test(verb) ? `${verb}${verb.at(-1)}ed` : `${verb}ed`) : null);
  if (!past) return words;
  return (m[1][0] === m[1][0].toLocaleUpperCase('en-AU') ? past[0].toLocaleUpperCase('en-AU') + past.slice(1) : past) + m[2];
}
const AFTER = new RegExp(`^(?:\\p{L}+ed|${[...new Set(Object.values(ODD))].join('|')})\\b`, 'iu');

interface Way {
  mark: string;
  stop: boolean;
  after: boolean;
  /** "**Lane cafe:** " or "Lane cafe: " before the words; null: not said that way. */
  label: 'bold' | 'plain' | null;
  most: number;
}
/** How the last few put the lines of a part. */
function wayOf(kind: PartKind, written: readonly Written[]): Way {
  const lots: string[][] = [];
  const any: string[] = [];
  for (const n of written) {
    let is: PartKind | null = null;
    let lot: string[] | null = null;
    for (const l of n.text.split('\n')) {
      const h = HEADING.exec(l);
      if (h) { is = kindOf(h[2]); lot = null; continue; }
      const m = LINE.exec(l);
      if (!m) continue;
      any.push(l);
      if (is === kind) { if (!lot) lots.push(lot = []); lot.push(l); }
    }
  }
  const lines = lots.length ? lots.flat() : any;
  const words = lines.map((l) => LINE.exec(l)![2]);
  const half = (is: (w: string) => boolean) => words.length > 0 && words.filter(is).length * 2 >= words.length;
  const mark = /^\s{0,3}([-*+]|\d{1,3}[.)])/.exec(lines.at(-1) ?? '- ')?.[1] ?? '-';
  const bold = half((w) => /^\*\*[^*]{2,40}(?::\*\*|\*\*\s*[:–—-])/.test(w));
  const bare = (w: string) => w.replace(/^\*\*[^*]+\*\*\s*[:–—-]?\s*/, '').replace(/^\p{Lu}[\p{L}\p{N} ]{1,30}:\s+/u, '');
  return {
    mark: /\d/.test(mark) ? '1.' : mark,
    stop: half((w) => /[.!]$/.test(w)),
    // "Painted it", and "We have painted it" just as much.
    after: half((w) => AFTER.test(bare(w).replace(/^(?:we|i)(?:['’]ve|\s+have|\s+had)?\s+(?:(?:now|also|finally|just)\s+)?/i, ''))),
    label: bold ? 'bold' : half((w) => /^\p{Lu}[\p{L}\p{N} ]{1,30}:\s+\S/u.test(w)) ? 'plain' : null,
    // No longer than they have ever been, and one more.
    most: Math.max(4, ...lots.map((l) => l.length + 1)),
  };
}

/** What the last one says under the list of a part ("Thanks,"), so it stays under it. */
function underneath(kind: PartKind, last: string): Set<string> {
  let is: PartKind | null = null;
  let under: string[] = [];
  let listed = false;
  const out = new Set<string>();
  for (const l of [...last.split('\n'), '# ']) {
    const h = HEADING.exec(l);
    if (h || l === '# ') {
      if (is === kind && listed) for (const u of under) out.add(u.trim());
      [is, under, listed] = [h ? kindOf(h[2]) : null, [], false];
    } else if (LINE.test(l)) [under, listed] = [[], true];
    else if (l.trim()) under.push(l);
  }
  return out;
}

/** The next of a run with its parts filled. A line of its last ones is never told again as this week's, however often it was
 *  said: a part with nothing to tell keeps its heading and what is written under it, and no list. */
export function fillUpdate(begun: Begun, written: readonly Written[], week: WeekFacts): Drafted {
  const put: Record<PartKind, number> = { done: 0, moved: 0, next: 0, risks: 0, decided: 0 };
  const lines = begun.text.trimEnd().split('\n');
  const heads = lines.flatMap((l, i) => { const h = HEADING.exec(l); return h ? [{ i, level: h[1].length, kind: kindOf(h[2]) }] : []; });
  const have = new Set(heads.map((h) => h.kind));
  // What the update has no part for is told in the part nearest to it.
  const from = (is: PartKind) => week[is].map((t) => ({ ...t, is }));
  const facts: Record<PartKind, (Told & { is: PartKind })[]> = {
    done: have.has('decided') ? from('done') : [...from('done'), ...from('decided')],
    moved: from('moved'),
    next: from('next'),
    risks: have.has('moved') ? from('risks') : [...from('risks'), ...from('moved')],
    decided: from('decided'),
  };
  const many = new Set(Object.values(week).flat().map((t) => t.project).filter(Boolean)).size > 1;
  for (const h of heads.toReversed()) {
    // The first part of a kind is the one that is filled.
    const kind = h.kind;
    if (!kind) continue;
    const way = wayOf(kind, written);
    const next = heads.find((x) => x.i > h.i)?.i ?? lines.length;
    const said = lines.slice(h.i + 1, next).filter((l) => l.trim() && !LINE.test(l) && !/^\s{2,}\S/.test(l));
    const low = underneath(kind, written.at(-1)?.text ?? '');
    const here = said.filter((l) => !low.has(l.trim()));
    const under = said.filter((l) => low.has(l.trim()));
    const apart = (of: string[]) => of.flatMap((l) => [l, '']);
    if (heads.find((x) => x.kind === kind) !== h || !facts[kind].length) {
      lines.splice(h.i + 1, next - h.i - 1, '', ...apart([...here, ...under]));
      continue;
    }
    const all = facts[kind];
    // One or two over is told in full: nobody sends "and 1 more".
    const kept = all.length <= way.most + 3 ? all : all.slice(0, way.most);
    const out = kept.map((t, i) => {
      const words = (t.is === 'done' && way.after ? toldAfter(t.words) : t.words).trim().replace(/[.\s]+$/, '');
      const label = many && t.project ? (way.label === 'bold' ? `**${t.project}:** ` : way.label === 'plain' ? `${t.project}: ` : '') : '';
      const tail = many && t.project && !way.label ? ` (${t.project})` : '';
      return `${way.mark === '1.' ? `${i + 1}.` : way.mark} ${label}${words}${tail}${way.stop ? '.' : ''}`;
    });
    if (all.length > kept.length) out.push(`${way.mark === '1.' ? `${out.length + 1}.` : way.mark} And ${all.length - kept.length} more${way.stop ? '.' : ''}`);
    for (const t of all) put[t.is] += 1;
    lines.splice(h.i + 1, next - h.i - 1, '', ...apart(here), ...out, '', ...apart(under));
  }
  return { text: `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`, put };
}

// ── In the person's own voice, by an AI ──
// Line by line, so nothing can be added between the lines and one that lost a fact costs only itself: it stays as drafted.
export const voiceSystem = `You say the lines of a drafted update again, the way its writer would have typed them. You are given two of their earlier updates, to hear how they talk. Then comes the draft, with a number before each line that is yours to say again.
Begin with one line that says how they write, from their own lines and not from the draft: "How they write: " and then whole sentences or scraps, who does things in them ("we", "I" or nobody), plain, formal or chatty, and whether a line ends with a full stop.
Then say every numbered line again just that way. The draft was put together by a machine, so few lines will be right as they stand. From somebody who writes whole sentences with "we", "Ordered the skip from the yard" is "We have ordered the skip from the yard."; from somebody who writes "Skip: ordered", it is that.
Change the way it is put, never what it says. Each line keeps every fact it has: every name, number, day, place and thing. It gains none: no reason, no opinion of how it went, no joke, nothing from another line and nothing from the earlier updates. What is done stays done, what was not done stays not done, what is still to do stays to do and is not said to be under way, and what is late stays late.
Answer with that first line and then the numbered lines alone, each once, as "1| the line".`;
interface Put { at: number; mark: string; is: string }
/** The lines of a draft that are the AI's to put: not a heading, not what the last one said word for word (it is theirs
 *  already), not the count of what was left out. */
function linesToPut(draft: string, before: readonly Written[]): Put[] {
  const theirs = new Set(before.flatMap((n) => n.text.split('\n').map((l) => l.trim())));
  const lines = draft.split('\n');
  const from = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
  let fenced = false;
  return lines.flatMap((l, at) => {
    if (/^\s*(?:```|~~~)/.test(l)) fenced = !fenced;
    if (at < from || fenced || !/\p{L}/u.test(l) || HEADING.test(l) || /^\s*(?:```|~~~|\||>|<|!\[)/.test(l) || theirs.has(l.trim())) return [];
    const mark = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[.\]\s+)?(?:\*\*[^*]+:\*\*\s*)?/.exec(l)![0];
    const is = l.slice(mark.length).trim();
    return !is || /^And \d+ more\.?$/.test(is) ? [] : [{ at, mark, is }];
  });
}
/** A draft with a number before each line that is the AI's to say again; null when there is none. */
export function numberedDraft(draft: string, before: readonly Written[] = []): string | null {
  const put = linesToPut(draft, before);
  if (!put.length) return null;
  const lines = draft.split('\n');
  for (const [i, p] of put.entries()) lines[p.at] = `${i + 1}| ${p.is}`;
  // The properties at the top are not words anybody put.
  return lines.slice(lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0).join('\n').trim();
}
export function voiceAsk(draft: string, before: readonly Written[]): string | null {
  const body = numberedDraft(draft, before);
  return body && [...before.slice(-2).map((n, i) => `Earlier update ${i + 1}\n\n${n.text.trim().slice(0, 6000)}`), `The draft, with its lines numbered\n\n${body}`].join('\n\n----\n\n');
}
const DAY_WORDS = /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\b(?:today|tomorrow|yesterday|tonight|overnight)\b/gi;
const COUNT_WORDS = /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|twenty|thirty|forty|fifty|hundreds?|thousands?|half|twice|double)\b/gi;
const NOT = /\b(?:not|never|no longer|cannot|unable|failed|without)\b|n['’]t\b/gi;
/** A reason, or how somebody felt about it: neither is the AI's to give. */
const WHY = /\b(?:because|since|so|therefore|thanks to|which means|great|good|nice|solid|progress|happy|proud|glad|pleased|excited|sadly|unfortunately|luckily|thankfully|hopefully|finally|at last)\b/gi;
const SMALL = /^(?:will|have|that|which|been|were|with|from|this|they|them|then|when|what|into|also|note)$/;
const numbersOf = (t: string): string => (t.match(/\d+(?:[.,:/-]\d+)*/g) ?? []).toSorted().join(' ');
const kinds = (is: RegExp, t: string, cut = 99): string => [...new Set((t.match(is) ?? []).map((w) => w.toLowerCase().slice(0, cut)))].toSorted().join(' ');
/** The words that carry a line, by how they begin: "Measured" and "measuring" are one. */
const carries = (t: string): Set<string> => new Set((t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !SMALL.test(w)).map((w) => w.slice(0, 4)));
/** What a letter is polite with: how somebody asks and signs off is theirs, and "Kind regards" says no more than "Cheers". */
const MANNERS = /^(?:plea|advi|coul|woul|know|kind|rega|chee|sinc|appr|dear|hell|like|inqu|quer)$/;
/** The same facts, put another way: the numbers, days, counts, links and people it had, no reason it didn't have, nothing done
 *  turned to not done, and not so many new words that something must have been added. */
function sameFacts(now: string, was: string, known: readonly string[], letter = false): boolean {
  if (now.length > was.length * 1.8 + 40 || now.length < was.length * 0.4) return false;
  if (numbersOf(now) !== numbersOf(was) || kinds(DAY_WORDS, now, 3) !== kinds(DAY_WORDS, was, 3) || kinds(COUNT_WORDS, now) !== kinds(COUNT_WORDS, was)) return false;
  if (!kinds(NOT, now) !== !kinds(NOT, was) || (kinds(WHY, now) && !kinds(WHY, was))) return false;
  const LINKS = /\[\[[^\]]+\]\]|https?:\/\/\S+|`[^`]+`/g;
  if (kinds(LINKS, now) !== kinds(LINKS, was)) return false;
  const has = (t: string, k: string) => new RegExp(`(?<!\\p{L})${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u').test(t);
  if (known.some((k) => k.length > 2 && (has(now, k) ? !has(was, k) : !k.includes(' ') && has(was, k)))) return false;
  // A name in the middle of a line that the line didn't have, whether or not anybody is known by it.
  if ((now.match(/(?<=[\p{Ll}\d,;] )\p{Lu}\p{L}+/gu) ?? []).some((w) => !kinds(DAY_WORDS, w) && !was.toLowerCase().includes(w.toLowerCase()))) return false;
  const said = (t: string) => (letter ? new Set([...carries(t)].filter((w) => !MANNERS.test(w))) : carries(t));
  const [mine, had] = [said(now), said(was)];
  const fresh = [...mine].filter((w) => !had.has(w)).length;
  const gone = [...had].filter((w) => !mine.has(w)).length;
  return fresh <= Math.max(2, had.size / 2) && gone <= Math.max(1, had.size / 2);
}
export interface Voiced {
  text: string;
  /** Lines put their way. */
  put: number;
  /** Lines the AI changed a fact of, so they stay as drafted. */
  kept: number;
}
/** A line that is a name and nothing else. */
const ONLY_A_NAME = /^\p{Lu}[\p{L}'’-]*\.?(?: \p{Lu}[\p{L}'’-]*\.?){0,2}$/u;

/** The draft with the lines the AI put another way and nothing else changed; null when it didn't answer with the lines. */
export function readVoice(said: string, draft: string, before: readonly Written[], known: readonly string[] = [], letter = false): Voiced | null {
  const ask = linesToPut(draft, before);
  const got = new Map([...said.matchAll(/^\s*(\d+)\s*\|\s*(.+?)\s*$/gm)].map((m) => [Number(m[1]), m[2]]));
  if (![...got.keys()].some((n) => n >= 1 && n <= ask.length)) return null;
  const lines = draft.split('\n');
  const out: Voiced = { text: draft, put: 0, kept: 0 };
  for (const [i, p] of ask.entries()) {
    const now = got.get(i + 1)?.replace(/^(?:[-*+]|\d+[.)])\s+/, '').trim();
    if (!now || now === p.is) continue;
    // The name at the foot is the name, whatever is said over it.
    if (ONLY_A_NAME.test(p.is)) continue;
    if (!sameFacts(now, p.is, known, letter)) out.kept += 1;
    else { lines[p.at] = `${p.mark}${now}`; out.put += 1; }
  }
  return { ...out, text: lines.join('\n') };
}
