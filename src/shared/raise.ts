// SPDX-License-Identifier: AGPL-3.0-or-later
// Next time you talk to them: everything there is to raise with one person, from wherever it was written. What stands under
// "To talk about" on their card, what your own list says to ask them or tell them, and the questions left with them. Pure;
// tests/raise.test.mjs.

import { namedIn } from './named';
import { plainText } from './plain-text';
import { findQuestions } from './questions';
import { itsWords, parseTaskLine, setTaskBox } from './tasks';
import { sectionsOf } from './work-meetings';

export type RaiseKind = 'raise' | 'ask' | 'question' | 'promised';
export interface RaiseItem {
  key: string;
  kind: RaiseKind;
  who: string;
  words: string;
  path: string;
  /** The note it is written in. */
  from: string;
  line: number;
  raw: string;
  due?: string;
  /** The day it was asked or said, where that is what matters. */
  day?: string;
}
export interface RaiseNote {
  path: string;
  title: string;
  text: string;
  day: string;
  /** Whose card it is. */
  card: string | null;
}

const TALK = /^(?:to talk about|talk about|to raise|raise|to discuss|discuss|to ask|ask|next time(?: we (?:talk|meet|speak))?|for next time|agenda)$/i;
/** "Ask Ola about the skip", "Check with Ola whether …", "Run the plan past Ola", "Go over the budget with Ola". */
const TO_THEM = /^(?:ask|tell|remind|chase|nudge|ring|call|phone|thank|see|catch|talk (?:to|with)|speak (?:to|with)|chat (?:to|with)|check with|confirm with|raise with|mention to|discuss with|agree with|let|show|follow up with|chase up)\s+$/i;
const WITH_THEM = /^(?:ask|check|confirm|raise|mention|discuss|go over|go through|talk (?:about|through|over)|run|agree|settle|sort out|bring up|follow up(?: on)?|look at|work out)\b.*\s(?:with|to|past|by)\s+$/i;
/** Going to see them is not something to raise with them. */
const ONLY_THEM = /^\W*(?:back|again|today|tomorrow|(?:on |at |this |next )?(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|this week|next week)?\W*$/i;
const OWNER = /\s[—–]\s*(\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)*)\s*$/u;

/** Whoever a line of one's own is to be raised with: "Ask Ola about the skip" is for Ola. */
export function raisedWith(words: string, known: readonly string[], me: string | null): string | null {
  for (const who of namedIn(words, known, me)) {
    const at = words.indexOf(who) >= 0 ? words.indexOf(who) : words.search(new RegExp(`(?<!\\p{L})${who.split(' ')[0].replace(/[^\p{L}]/gu, '.')}(?!\\p{L})`, 'u'));
    if (at < 0) continue;
    const said = words.startsWith(who, at) ? who.length : who.split(' ')[0].length;
    const [before, after] = [words.slice(0, at), words.slice(at + said)];
    if ((TO_THEM.test(before) && !ONLY_THEM.test(after)) || WITH_THEM.test(before)) return who;
  }
  return null;
}

export function raiseIn(n: RaiseNote, known: readonly string[], me: string | null): RaiseItem[] {
  const out: RaiseItem[] = [];
  const lines = n.text.split(/\r?\n/);
  const put = (kind: RaiseKind, who: string, words: string, line: number, more: Partial<RaiseItem> = {}) => {
    if (words && !out.some((x) => x.line === line)) out.push({ key: `${n.path}\n${kind}\n${words.toLowerCase()}`, kind, who, words, path: n.path, from: n.title, line, raw: lines[line], ...more });
  };
  if (n.card && /^#{1,6}\s/m.test(n.text))
    for (const s of sectionsOf(lines, 0).filter((x) => TALK.test(x.words)))
      for (let i = s.start + 1; i < s.end; i++) {
        const l = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(.+)$/.exec(lines[i]);
        if (!l || /^\[[^ \]]\]\s/.test(l[1]) || /~~.+~~/.test(l[1])) continue;
        const t = parseTaskLine(lines[i]);
        put('raise', n.card, plainText(t ? itsWords(t.text) : l[1]).trim(), i, t?.due ? { due: t.due } : {});
      }
  if (/\[ \]/.test(n.text))
    lines.forEach((l, i) => {
      const t = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]/.test(l) ? parseTaskLine(l) : null;
      if (!t || t.reminder || /#someday\b/i.test(l)) return;
      const words = plainText(itsWords(t.text)).trim();
      const whose = OWNER.exec(plainText(t.words).trim())?.[1];
      // Somebody else's to ask.
      if (whose && whose.toLowerCase() !== me?.toLowerCase() && whose.toLowerCase() !== me?.split(' ')[0].toLowerCase()) return;
      const who = raisedWith(words.replace(OWNER, ''), known, me);
      if (who) put('ask', who, words.replace(OWNER, ''), i, t.due ? { due: t.due } : {});
    });
  if (n.text.includes('?'))
    for (const q of findQuestions(n.text)) {
      if (q.answered || !q.owner) continue;
      const [who] = namedIn(q.owner, known, me);
      if (who) put('question', who, plainText(q.what), q.line, { day: n.day });
    }
  return out;
}

const RANK: Record<RaiseKind, number> = { raise: 0, ask: 0, promised: 1, question: 2 };
const plainOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** What to raise with some people, the most pressing first, each thing once. */
export function toRaise(all: readonly RaiseItem[], who: readonly string[], gone: ReadonlySet<string> = new Set()): RaiseItem[] {
  const seen = new Set<string>();
  return all
    .filter((x) => who.includes(x.who) && !gone.has(x.key))
    .toSorted((a, b) => RANK[a.kind] - RANK[b.kind] || (a.due ?? '9').localeCompare(b.due ?? '9') || (b.day ?? '').localeCompare(a.day ?? '') || a.path.localeCompare(b.path) || a.line - b.line)
    .filter((x) => { const k = `${x.who}\n${plainOf(x.words)}`; return !seen.has(k) && !!seen.add(k); });
}

/** A line of theirs once it was talked about, and back again: a plain line gets its box with the tick in it. */
export const talkedLine = (raw: string, done: boolean): string =>
  /^\s*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s/.test(raw) ? setTaskBox(raw, done) : done ? raw.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)/, '$1[x] ') : raw;
