// What was said aloud, a sentence at a time, each with where it stands in the note and when in the sound it was said. The
// ums, the "you know"s and a word said twice on the way are taken out, and nothing else is touched. Pure.

import { frontOf } from '../page-back';
import { splitFront } from '../templates';
import { readMarks } from '../voice-note';

export interface Spoke {
  /** Its number, in the order it was said. */
  n: number;
  /** Its line in the note, from 0. */
  line: number;
  /** Seconds into the recording, where that is known. */
  at?: number;
  words: string;
  /** Something came before it: a new paragraph, or a silence. */
  rest?: boolean;
  /** A task in the note already, so it isn't made one again. */
  job?: boolean;
}

/** A sound made while thinking. "10 mm" is a measure, and "ER" is a place. */
const UM = /(?<![\p{L}\p{N}])(?<!\d\s?)(?:[Uu]+m+|[Uu]+h+|[Ee]r+m*|[Aa]h+|[Hh]m+|[Mm]{2,}|[Mm]+hm+)(?![\p{L}\p{N}'’-])[,.…]*\s*/gu;
/** Said twice on purpose. */
const TWICE = new Set('very really no yes yeah had that bye so too far more never long big again many much ha one two three four five six seven eight nine ten zero oh double'.split(' '));

const wordOf = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, '');
/** "we need we need to ring" is "we need to ring". A number is never shortened, nor a town that is named twice. */
function onceOver(words: string): string {
  let t = words.split(/\s+/).filter(Boolean);
  for (let size = 4; size; size--) {
    for (let i = 0; i + size * 2 <= t.length; i++) {
      const a = t.slice(i, i + size), b = t.slice(i + size, i + size * 2);
      if (a.some((w, k) => !wordOf(w) || wordOf(w) !== wordOf(b[k]) || /\d/.test(w) || /[.!?;:]$/.test(w))) continue;
      if (size === 1 && (TWICE.has(wordOf(a[0])) || (/^\p{Lu}\p{Ll}/u.test(a[0]) && /^\p{Lu}/u.test(b[0])))) continue;
      if (size > 1 && a.every((w) => TWICE.has(wordOf(w)))) continue;
      t = [...t.slice(0, i), ...(/^\p{Lu}/u.test(a[0]) && !/^\p{Lu}/u.test(b[0]) ? [a[0].replace(/,$/, ''), ...b.slice(1)] : b), ...t.slice(i + size * 2)];
      i--;
    }
  }
  return t.join(' ');
}

/** One sentence without what was only said to fill the air. */
export function withoutUms(said: string): string {
  const bare = said.replace(UM, '')
    .replace(/,\s*(?:you know|I mean)\s*,\s*/gi, ', ')
    .replace(/,\s*(?:like|sort of|kind of)\s*,\s*/gi, ' ')
    .replace(/^(?:you know|I mean|like)\s*,\s*/i, '')
    .replace(/,\s*(?:you know|I mean)\s*(?=[.!?]?$)/i, '')
    .replace(/\s+([,.!?;:])/g, '$1').replace(/^[\s,;.…–—-]+/, '').replace(/,(?=[.!?])/g, '').replace(/\s+/g, ' ').trim();
  return onceOver(bare);
}

/** Where a run of words with no full stops turns to something else: words people turn on, or somebody starting to say what
 *  they do. "If we", "because it's" and "I reckon we" are the middle of something. */
const HARD = /^(?:anyway|anyhow|(?:and )?(?:the )?(?:next|other) thing|another thing|oh|okay so|ok so|hang on|what else|um+|uh+)(?![\p{L}'’])/iu;
const TURN = /^(?:(?:and |but |so )?(?:then|also)|so then|don['’]t forget|remember to|not sure|(?:(?:and|but|so) )?(?:i(?! don['’]?t know(?! (?:if|whether|how|what|who|when|where|why|which)))|i['’](?:m|ve|ll|d)|we|we['’](?:re|ve|ll|d)|it['’]s|there['’]s|they['’]re|that['’]s|he['’]s|she['’]s))(?![\p{L}'’])/iu;
const MIDDLE = /^(?:if|that|because|cause|when|whether|while|before|after|until|till|where|what|how|who|which|as|than|or|and|but|so|then|think|reckon|said|says|say|know|knows|sure|guess|hope|wish|like|unless|since|every|the|a|time|thing|way|now|also|maybe|oh|yeah|okay|of|for|with|to|about|is|are|was|were|do|does|did|can|could|should|will|would|may|might|have|has|had)$/i;
const LONG = 26;
const SHORT = 4;
function turnsIn(run: string): string[] {
  const t = run.split(/\s+/);
  const out: string[][] = [[]];
  t.forEach((w, i) => {
    const next = t.slice(i, i + 5).join(' ');
    const on = i > 0 && (HARD.test(next) ? !/^(?:and|the)$/i.test(t[i - 1]) : TURN.test(next) && !MIDDLE.test(t[i - 1]));
    if (on && out.at(-1)!.length >= SHORT && t.length - i >= 3) out.push([]);
    out.at(-1)!.push(w);
  });
  return out.map((o) => o.join(' '));
}
const KEPT = /(?:\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|St|No|approx|vs)\.|\b[ap]\.m\.)$/;

/** Sentences, as they were stopped, or by their turns where whatever heard them put no stops in. */
export function partsOf(words: string): string[] {
  const out: string[] = [];
  for (const bit of words.split(/(?<=[.!?…]["”’)]*)\s+(?=\S)/u)) {
    if (out.length && KEPT.test(out.at(-1)!)) out.push(`${out.pop()} ${bit}`);
    else out.push(bit);
  }
  return out.flatMap((s) => {
    if (s.split(/\s+/).length <= LONG) return [s];
    return turnsIn(s);
  });
}

/** A silence longer than anybody takes between two sentences. Words go by at about two and a half a second. */
const SILENCE = 7;

/** Everything said in a note. `audio` is its recording, whose moments its lines may be marked with. */
export function spokenIn(text: string, audio?: string): Spoke[] {
  const front = frontOf(text);
  const { body } = splitFront(front);
  const from = front.slice(0, front.length - body.length).split('\n').length - 1;
  const lines = body.split(/\r?\n/);
  const marks = readMarks(body, audio);
  // Where whatever heard it put stops in, a line without one goes on in the next. Where it put none, a line is a sentence.
  const stopped = marks.filter((m) => /[.!?…]$/.test(m.words)).length * 3 >= marks.length;
  const out: Spoke[] = [];
  let rest = false, code = false;
  let last: { at: number; words: number } | null = null;
  lines.forEach((raw, i) => {
    if (/^\s*(?:```|~~~)/.test(raw)) code = !code;
    // A heading, a table, a picture or the sound itself is nothing that was said.
    if (code || !raw.trim() || /^\s*(?:#{1,6}\s|\||!\[|```|~~~|-{3,}\s*$|>\s*\[!)/.test(raw) || /^\s*!?\[\[[^\]]+\]\]\s*$/.test(raw)) return void (rest = true);
    const job = /^\s*(?:[-*+]|\d+[.)])\s+\[.\]/.test(raw);
    const mine = marks.filter((m) => m.line === i);
    const before = mine.length ? raw.slice(0, raw.search(/\[(?:\[[^\]]*#)?\d{1,2}:\d{2}/)) : raw;
    const bits = [...(/[\p{L}]/u.test(before) ? [{ words: before }] : []), ...mine.map((m) => ({ words: m.words, at: m.seconds }))] as { words: string; at?: number }[];
    for (const b of bits) {
      const words = b.words.replace(/^\s*(?:>\s*)?(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?/, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\*\*|__|==|`/g, '').replace(/^Speaker \d+:\s*/, '').trim();
      if (b.at !== undefined) {
        if (last && b.at - last.at > SILENCE + last.words / 2.5) rest = true;
        last = { at: b.at, words: words.split(/\s+/).length };
      }
      // Cut off by the end of a piece, not by a stop: it goes on.
      const held = out.at(-1);
      const parts = partsOf(words);
      if (held && stopped && !rest && !job && !held.job && !/[.!?…]["”’)]*$/.test(held.words) && /^\p{Ll}/u.test(parts[0] ?? '') && held.words.split(/\s+/).length < LONG) held.words = `${held.words} ${parts.shift()}`;
      for (const p of parts) {
        if (!/[\p{L}\p{N}]/u.test(p)) continue;
        out.push({ n: out.length + 1, line: from + i, ...(b.at !== undefined && { at: b.at }), words: p, ...(rest && { rest }), ...(job && { job }) });
        rest = false;
      }
    }
  });
  return out.map((s) => ({ ...s, words: withoutUms(s.words) }));
}

const HEARD = /(?<![\p{L}\p{N}])(?:um+|uh+|erm|you know|I mean|okay so|ok so|anyway|(?:the )?next thing|(?:the )?other thing|another thing|what else|moving on|where was I|let me think|I reckon|gonna|gotta|sort of|kind of)(?![\p{L}'’])/giu;
export const wordsSaid = (all: readonly Spoke[]): number => all.reduce((n, s) => n + s.words.split(/\s+/).filter(Boolean).length, 0);

/** Whether a note reads as somebody thinking aloud: long, hardly laid out, and either timed or full of the turns people
 *  say and don't write. */
export function isSpoken(text: string, audio?: string): boolean {
  const { body } = splitFront(frontOf(text));
  if (body.length < 500 || body.length > 200_000) return false;
  const lines = body.split('\n').filter((l) => l.trim());
  const marks = readMarks(body, audio).filter((m) => m.words.split(/\s+/).length > 3).length;
  if (marks < 3 && lines.filter((l) => /^\s*(?:#{2,6}\s|\||[-*+]\s|\d+[.)]\s|>)/.test(l)).length > lines.length / 4) return false;
  // Two people talking is a meeting, and a meeting has its own notes.
  if (new Set([...body.matchAll(/^(?:\[[\d:]+\]\s*)?(\p{Lu}[\p{L} ]{1,24}\d?):\s/gmu)].map((m) => m[1])).size > 1) return false;
  const words = body.split(/\s+/).length;
  if (words < 110) return false;
  return marks >= 3 || (body.match(HEARD)?.length ?? 0) >= Math.max(3, words / 90);
}
