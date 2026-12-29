// SPDX-License-Identifier: AGPL-3.0-or-later
// The page that keeps itself true: a summary at the top of a long note, held against the lines it was written from. When one
// of those says something else now, another sum, day, number, name or choice, the sentence that stands on it is named with
// the line as it was and as it is. Pure; tests/meetings-more.test.mjs.

import { linesOf } from '../answers';
import { plainText } from '../plain-text';
import { rootsOf } from '../usual';
import { differ, readOf, type Read } from './against';

export interface Sentence {
  line: number;
  words: string;
}
export interface Short {
  /** Its lines: from the first, up to but not including the last. */
  from: number;
  to: number;
  says: Sentence[];
}
const NAMED = /^(?:in short|summary|in summary|the short version|short version|tl;?dr|overview|key points|at a glance|in brief|the gist)\b[:.]?/i;
const CALLOUT = /^ {0,3}>[ \t]?\[!(?:summary|abstract|tldr)\]/i;
/** Fewer words than this under it, and the note is its own summary. */
const LONG = 150;
const count = (s: string): number => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu)?.length ?? 0;
const SPLIT = /(?<=[.!?])\s+(?=[\p{Lu}\d“"$£€])/u;

/** The summary a long note begins with, if it has one. */
export function shortOf(text: string): Short | null {
  const lines = text.split(/\r?\n/);
  let i = 0;
  if (lines[0]?.trim() === '---') { const end = lines.findIndex((l, x) => x > 0 && /^(?:---|\.\.\.)\s*$/.test(l)); if (end > 0) i = end + 1; }
  // Near the top: under the name, or after a few lines of who and when.
  for (let seen = 0; i < lines.length && seen < 10; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    const head = /^#{1,6}\s+(.*)$/.exec(l);
    let [from, to] = [i, i + 1];
    if (CALLOUT.test(l)) while (to < lines.length && /^ {0,3}>/.test(lines[to])) to++;
    else if (head && NAMED.test(plainText(head[1]))) while (to < lines.length && !/^#{1,6}\s/.test(lines[to])) to++;
    else if (!head && NAMED.test(plainText(l)) && /^(?:\*\*|__)?[\p{L}; ]{4,20}(?:\*\*|__)?\s*[:.]/u.test(l.trim())) while (to < lines.length && lines[to].trim() && !/^#{1,6}\s/.test(lines[to])) to++;
    else { seen++; continue; }
    const says: Sentence[] = [];
    for (let x = from; x < to; x++) {
      if (x === from && (head || CALLOUT.test(l))) continue;
      const bare = plainText(lines[x].replace(/^\s*(?:>\s?)+/, '').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')).replace(x === from ? /^[^:.]{4,20}[:.]\s*/ : /^$/, '');
      for (const s of bare.split(SPLIT)) if (count(s) > 2) says.push({ line: x, words: s.trim() });
    }
    const rest = [...lines.slice(0, from), ...lines.slice(to)].join('\n');
    return says.length && count(rest) >= LONG ? { from, to, says } : null;
  }
  return null;
}

export interface Stale {
  /** The same while the line says the same. */
  key: string;
  says: Sentence;
  /** The line it was written from as it was; null: the line is new since. */
  was: string | null;
  now: Sentence;
  /** What it says there now, where only a figure, a day, a name or a word changed. */
  is: string | null;
  /** The sentence put right with it. */
  fix: string | null;
}
/** What it says is read out only for the few lines that changed. */
type Line = Sentence & { readonly read: Read; key: string };
const bodyOf = (text: string, short: Short | null, people: readonly string[]): Line[] => {
  const lines = text.split(/\r?\n/);
  const jobs = lines.flatMap((l, line) => { const m = /^\s*[-*+]\s+\[[^xX]\]\s+(\S.*)$/.exec(l); return m ? [{ line, words: plainText(m[1]) }] : []; });
  return [...linesOf(text), ...jobs].filter((l) => !short || l.line < short.from || l.line >= short.to).sort((a, b) => a.line - b.line)
    .map((l): Line => {
      const words = plainText(l.words);
      let read: Read | undefined;
      return { line: l.line, words, key: words.toLowerCase().replace(/[^\p{L}\p{N}$£€%]+/gu, ' ').trim(), get read() { return (read ??= readOf(l.words, DAY, people)); } };
    });
};
/** One day for both: "Friday" then and "Friday" now are the same words. */
const DAY = '2000-01-03';
const shares = (a: Read, b: Read): number => [...a.core].filter((r) => b.core.has(r)).length;
const has = (words: string, said: string): boolean => new RegExp(`(?<![\\p{L}\\p{N}.,])${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'iu').test(words);
const swap = (words: string, was: string, now: string): string => words.replace(new RegExp(`(?<![\\p{L}\\p{N}.,])${was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'iu'), (is) => (/^\p{Lu}/u.test(is) && /^\p{Ll}/u.test(now) ? now.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU')) : /^\p{Ll}/u.test(is) && /^\p{Lu}\p{Ll}/u.test(now) && !/\d/.test(now) && was !== is ? now.toLowerCase() : now));

/** What a sentence says that a line said and the line no longer does: the two as they are written. */
function moved(s: Sentence & { read: Read }, was: Line, now: Line): { was: string; now: string } | 'no' | null {
  const put = (a: readonly { said: string; as: string }[], b: readonly { said: string; as: string }[]) => {
    for (const x of a) {
      if (!has(s.words, x.said) || has(now.words, x.said)) continue;
      const fresh = b.filter((y) => y.as === x.as && !has(was.words, y.said));
      if (fresh.length === 1) return { was: x.said, now: fresh[0].said };
    }
    return null;
  };
  const kinds: ((r: Read) => { said: string; as: string }[])[] = [
    (r) => r.values.map((v) => ({ said: v.said, as: `${v.kind}${v.unit}${v.per}` })),
    (r) => r.days.map((d) => ({ said: d.said, as: 'day' })),
    (r) => r.counts.map((c) => ({ said: c.said, as: c.of })),
    (r) => r.choices.map((c) => ({ said: c.said, as: String(c.of) })),
    (r) => r.people.flatMap((p) => [{ said: p, as: 'who' }]),
    (r) => r.people.flatMap((p) => [{ said: p.split(/\s+/)[0], as: 'first' }]),
  ];
  for (const of of kinds) { const got = put(of(was.read), of(now.read)); if (got) return got; }
  // "60 guests" there, only "sixty of them" here: said another way, nobody can tell.
  return was.read.no !== now.read.no && s.read.no === was.read.no && shares(s.read, was.read) / Math.max(1, s.read.core.size) >= 0.6 ? 'no' : null;
}

/** Where a sentence of the summary no longer holds. `base` gives the note as it was when that sentence was written. */
export function staleIn(text: string, base: (words: string) => string | null, people: readonly string[]): Stale[] {
  const short = shortOf(text);
  if (!short) return [];
  const now = bodyOf(text, short, people);
  const has_ = new Set(now.map((l) => l.key));
  const before = new Map<string, Line[]>();
  const out: Stale[] = [];
  for (const says of short.says) {
    const then = base(says.words);
    if (then === null) continue;
    let was = before.get(then);
    if (!was) before.set(then, (was = bodyOf(then, shortOf(then), people)));
    const s = { ...says, read: readOf(says.words, DAY, people) };
    if (!s.read.core.size) continue;
    const old = new Set(was.map((l) => l.key));
    const fresh = now.filter((l) => !old.has(l.key));
    let found: Stale | null = null;
    for (const w of was) {
      if (has_.has(w.key) || !shares(s.read, w.read)) continue;
      // What the line became: the new one most like it.
      const became = fresh.map((l) => ({ l, both: shares(l.read, w.read), all: new Set([...l.read.core, ...w.read.core]).size })).filter((x) => x.both > 0 && x.both / x.all >= 0.4).sort((a, b) => b.both / b.all - a.both / a.all || a.l.line - b.l.line)[0]?.l;
      if (!became) continue;
      const is = moved(s, w, became);
      if (!is) continue;
      // Another line still says what the sentence does.
      if (is !== 'no' && now.some((l) => has(l.words, is.was) && shares(l.read, s.read) >= shares(w.read, s.read))) continue;
      const fix = is === 'no' ? null : swap(s.words, is.was, is.now);
      found = { key: `${says.words}\n${became.words}`.toLowerCase(), says, was: w.words, now: { line: became.line, words: became.words }, is: is === 'no' ? null : is.now, fix: fix !== s.words ? fix : null };
      break;
    }
    // Nothing was changed, but a line written since says otherwise.
    if (!found) for (const l of fresh) {
      const both = shares(l.read, s.read);
      if (both < 1 || both / s.read.core.size < 0.75 || both / l.read.core.size < 0.5) continue;
      const is = differ(l.read, s.read, l.words, s.words, { day: DAY, settled: DAY });
      if (!is || is === 'same' || is.kind === 'no' || is.kind === 'who') continue;
      const old_ = is.kind === 'choice' ? s.read.choices.find((c) => l.read.choices.some((x) => x.of === c.of && x.word !== c.word))?.said : is.kind === 'day' ? s.read.days[0]?.said : is.kind === 'count' ? s.read.counts.find((c) => l.read.counts.some((x) => x.of === c.of))?.said : s.read.values.find((v) => v.kind === is.kind)?.said;
      const fix = old_ ? swap(s.words, old_, is.now) : null;
      found = { key: `${says.words}\n${l.words}`.toLowerCase(), says, was: null, now: { line: l.line, words: l.words }, is: is.now, fix: fix && fix !== s.words ? fix : null };
      break;
    }
    if (found) out.push(found);
  }
  return out;
}

/** The note with one sentence of its summary said another way; null when it no longer says it so. */
export function putRight(text: string, says: Sentence, fix: string): string | null {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = [says.line, ...lines.keys()].find((i) => plainText(lines[i] ?? '').includes(says.words));
  if (at === undefined) return null;
  if (lines[at].includes(says.words)) lines[at] = lines[at].replace(says.words, () => fix);
  else {
    // Marks stand inside it: only the words that differ are changed, so the marks stay where they can.
    const [a, b] = [says.words.split(' '), fix.split(' ')];
    let s = 0;
    while (s < a.length && a[s] === b[s]) s++;
    let e = 0;
    while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    const was = a.slice(s, a.length - e).join(' ');
    if (!was || lines[at].split(was).length !== 2) return null;
    lines[at] = lines[at].replace(was, () => b.slice(s, b.length - e).join(' '));
  }
  return lines.join(eol);
}

// ── Where it takes more than a word ──
export const summaryFixSystem = 'You keep the summary at the top of a note true. You are given one sentence of the summary, a line of the note as it was when the summary was written, and the same line as it is now. Write the sentence again so that it is true of the line as it is now. Change as few words as you can, keep its length and its tone, and add nothing the line doesn’t say. Answer with the sentence and nothing else.';
export const summaryFixAsk = (s: Pick<Stale, 'says' | 'was' | 'now'>): string => `Sentence: ${s.says.words}\n${s.was === null ? '' : `The line as it was: ${s.was}\n`}The line as it is now: ${s.now.words}`;
/** What came back, held to what it was given: one sentence, no longer, with no figure or name of its own. */
export function readFix(said: string, s: Pick<Stale, 'says' | 'now'>): string | null {
  const words = said.trim().replace(/^(?:sentence:\s*)/i, '').replace(/^["“]|["”]$/g, '').trim();
  if (!words || words.includes('\n') || words === s.says.words || words.length > s.says.words.length * 1.6 + 40) return null;
  const given = `${s.says.words} ${s.now.words}`;
  if ((words.match(/\d[\d.,:]*\d|\d/g) ?? []).some((n) => !given.includes(n))) return null;
  const own = new Set(rootsOf(given));
  const roots = rootsOf(words);
  return roots.filter((r) => !own.has(r)).length > Math.max(1, roots.length * 0.25) ? null : words;
}
