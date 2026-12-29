// SPDX-License-Identifier: AGPL-3.0-or-later
// You decided this before: what was settled, when and with whom, found for the paragraph being written. A decision is a line
// under a Decisions heading, or one that says so itself ("Agreed: …", "We decided to …"). It is brought up only when the
// paragraph is about the same thing by words that are not everywhere. Pure; tests/decided.test.mjs.

import { linesOf } from './answers';
import { DECISION_HEADING } from './meetings';
import { splitInstead } from './meets/instead';
import { isPerson, splitStood, type Stood } from './meets/stood';
import { plainText } from './plain-text';
import { rootsOf } from './usual';
import { sectionsOf } from './work-meetings';

export interface Decided {
  /** The same decision, whatever is written around it. */
  key: string;
  path: string;
  title: string;
  line: number;
  words: string;
  day: string;
  with: string[];
  /** Who wanted it and who didn't, where its line says. */
  stood?: Stood;
  /** The words of the older decision it took the place of. */
  instead?: string;
}
export interface DecidedNote {
  path: string;
  title: string;
  text: string;
  day: string;
  with: string[];
}

const SAID = /^(?:(?:so|and|then|in the end|finally|also),?\s+)?(?:(?:decision(?: made)?|decided|agreed|settled)\s*(?::|[–—-]\s)|(?:(?:we|they|everyone|all|the \p{L}+)(?:['’]ve| have| all)?\s+)?(?:decided|agreed|settled|chose|went with|are going with|(?:['’]re|are) going with)(?:\s+(?:on|to|that|upon))?)\s*(.+)$/iu;
/** Nothing was settled, or only that there will be more talk. */
const OPEN = /\?|^(?:tbc|tbd|tba|pending|none|nothing|nil|n\/?a|not (?:yet|decided)|open|to be |no decisions?\b|with (?:it|that|this|him|her|them)\b|(?:meet|talk|speak|chat|catch up|look|think|discuss|regroup|come back|circle back|revisit|review)\b)/i;
/** Said to be so, or so if. */
const IF = /^(?:if|unless|once|when|until)\b/i;

export function decisionsIn(n: DecidedNote): Decided[] {
  const lines = n.text.split(/\r?\n/);
  const out: Decided[] = [];
  const put = (line: number, said: string) => {
    const tail = splitStood(plainText(said).replace(/\s*\^[\w-]+$/, ''), (p) => n.with.some((w) => isPerson(w, p)));
    const over = splitInstead(tail.words);
    const words = over.words.replace(/\s*\^[\w-]+$/, '').replace(/\s+/g, ' ').trim().replace(/(?<!\.)\.$/, '');
    if (words.length < 8 || words.length > 320 || OPEN.test(words) || IF.test(words) || rootsOf(words).length < (/\d/.test(words) ? 1 : 2) || out.some((d) => d.line === line)) return;
    const up = words.charAt(0).toLocaleUpperCase('en-AU') + words.slice(1);
    out.push({ key: `${n.path}\n${words.toLowerCase()}`, path: n.path, title: n.title, line, words: up, day: n.day, with: n.with, ...(tail.stood && { stood: tail.stood }), ...(over.instead && { instead: over.instead }) });
  };
  if (/^#{1,6}\s+(?:\d+[.)]?\s*)?decision/im.test(n.text))
    for (const s of sectionsOf(lines, 0).filter((x) => DECISION_HEADING.test(x.words)))
      for (let i = s.start + 1; i < s.end; i++) {
        const l = /^\s{0,1}(?:[-*+]|\d+[.)])\s+(?:\[[^\]]\]\s+)?(.*)$/.exec(lines[i])?.[1] ?? (/^\s*(?:$|#|\||>|```|[-*+]\s*$|\s{2,}[-*+])/.test(lines[i]) ? '' : lines[i]);
        if (l.trim()) put(i, l.replace(/^(?:\*\*)?(?:decided|decision|agreed)(?:\*\*)?\s*:(?:\*\*)?\s*/i, ''));
      }
  if (/\b(?:decided|decision|agreed|settled|chose|went with|going with)\b/i.test(n.text))
    for (const l of linesOf(n.text)) {
      // "Agreed with Ola: the grey ones."
      const m = SAID.exec(l.words.replace(/^((?:decided|agreed)) with [^:.]{2,50}:/i, '$1:'));
      if (m) put(l.line, m[1]);
    }
  return out;
}

export interface Weighed extends Decided {
  roots: ReadonlySet<string>;
  about: ReadonlySet<string>;
}
export const weighed = (d: Decided): Weighed => ({ ...d, roots: new Set(rootsOf(d.words)), about: new Set(rootsOf(d.title)) });

/** The decision a paragraph is about, or null. `rare(root)`: not a word found all over the notes. */
export function decidedOn(paragraph: string, all: readonly Weighed[], at: { path: string; scope(path: string): string | null; rare(root: string): boolean; gone: ReadonlySet<string> }): Weighed | null {
  const own = new Set(rootsOf(plainText(paragraph)));
  if (own.size < 2) return null;
  const linked = new Set([...paragraph.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].split('/').pop()!.trim().toLowerCase()));
  const in_ = new Map<string, number>();
  for (const d of all) for (const r of d.roots) in_.set(r, (in_.get(r) ?? 0) + 1);
  const weigh = (r: string) => Math.log(1 + (all.length + 6) / (in_.get(r) ?? 0.5));
  const sum = (of: Iterable<string>) => [...of].reduce((t, r) => t + weigh(r), 0);
  const here = at.scope(at.path);
  let best: { d: Weighed; score: number } | null = null;
  for (const d of all) {
    if (d.path === at.path || at.gone.has(d.key) || linked.has(d.path.split('/').pop()!.replace(/\.md$/i, '').toLowerCase())) continue;
    const both = [...d.roots].filter((r) => own.has(r));
    if (both.length < 2 || !both.some(at.rare)) continue;
    const near = here !== null && at.scope(d.path) === here;
    // Of another project, both have to be about it in so many words.
    const part = sum(both) / sum(d.roots);
    if (part < (near ? 0.34 : 0.6) || (!near && both.length < 3 && d.roots.size > 2)) continue;
    const score = part + (near ? 0.2 : 0) + [...d.about].filter((r) => own.has(r) && !d.roots.has(r)).length * 0.1;
    if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && (d.day > best.d.day || (d.day === best.d.day && d.key < best.d.key)))) best = { d, score };
  }
  if (!best) return null;
  // Settled again since, another way: what stands is the last of them.
  const first = best.d;
  const later = all.filter((d) => d.day > first.day && d.path !== at.path && !at.gone.has(d.key) && at.scope(d.path) === at.scope(first.path)).filter((d) => {
    const both = [...d.roots].filter((r) => first.roots.has(r));
    return both.length > 1 && both.some((r) => own.has(r) && at.rare(r)) && sum(both) >= 0.5 * Math.min(sum(d.roots), sum(first.roots));
  });
  return later.sort((x, y) => y.day.localeCompare(x.day) || x.key.localeCompare(y.key))[0] ?? first;
}
