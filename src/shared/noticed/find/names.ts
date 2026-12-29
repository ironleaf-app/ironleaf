// What the notes themselves say things are called: "workstation 4 (the wobbly bench)", "SWMS (safe work method statement)",
// a glossary, another name on a page. Told only where a line says two names are one; two things that are merely alike are
// told apart. Pure; tests/find-more.test.mjs.

import { bareWords } from '../../plain-text';
import { rootsOf } from '../../usual';
import type { All, From, SeenNote } from '../types';
import { tablesIn } from '../money/tables';

export interface Named {
  a: string;
  b: string;
  /** Two names of a thing, or a short form and what it stands for (`a` is the short one). */
  is: 'same' | 'short';
  from: From;
}
/** A thing with a number on it that no other has: "defective workstation (WS-04)". */
export interface Tagged { thing: string; id: string; from: From }
/** A thing said to be somewhere: "the wobbly bench by the back door". */
export interface Placed { thing: string; place: string; from: From }
export interface NamesIn { named: Named[]; not: [string, string][]; tagged: Tagged[]; placed: Placed[] }

const WORD = String.raw`[\p{L}\d][\p{L}\d’'-]*`;
const PHRASE = String.raw`${WORD}(?:\s+${WORD}){0,5}`;
const ENDS = /^(?:the|a|an|our|my|your|his|her|their|this|that|these|those|some|any|every|each|in|on|at|by|to|of|for|from|with|under|over|near|beside|behind|into|about|and|or|but|so|then|is|are|was|were|be|has|have|had|i|we|you|he|she|it|they|not|no|as|if|when|while|also|just|now|both|new|old|again|today|checked|fixed|moved|called|named|rang|asked|said|told|got|put|took|saw|see|use|used|uses|using|need|needs|needed|order|ordered|buy|bought|book|booked|send|sent|check|fix|move|clean|cleaned|paint|painted|ring|call|ask|tell|find|found|look|looked|sat|sit|stands?|stood|works?|worked|broke|via|per)$/i;
/** What stands in brackets and is no name. */
const NO_NAME = /\b(?:one|ones|see|by|until|from|before|after|about|approx|circa|optional|draft|only|max|min|incl|including|excluding|except|not|if|when|because|which|who|what|today|tomorrow|yesterday|each|per|same|other|others|rest|usual|time|times|day|week|month|year|morning|afternoon|evening|weekend|end|start|last|next|first|second|third|half)\b|^\d+$|[$£€%@/:]|https?/i;
const SAYS = /^(?:also(?:\s+(?:called|known as|named))?|aka|a\.k\.a\.?|or|known as|formerly(?:\s+(?:the|known as))?|previously(?:\s+called)?|we call (?:it|this|that)|(?:now|once|sometimes|usually)\s+called|called|short for|i\.e\.?,?)\s+/i;
const strip = (s: string): string => s.replace(/^[\s“"'(]+|[\s”"').,;:!?]+$/g, '').replace(/^(?:the|a|an|our|my|your|their|his|her|that|this)\s+/i, '').trim();

/** The thing named just before a place in a line: back to the word that begins it. */
export function thingBefore(text: string): string {
  const words = text.trim().split(/\s+/);
  const out: string[] = [];
  // "The green dinghy is" (now called…): the thing is before that.
  while (words.length > 1 && /^(?:is|are|was|were|has|now|also)$/i.test(words.at(-1)!)) words.pop();
  for (let i = words.length - 1; i >= 0 && out.length < 5; i--) {
    const w = words[i];
    if (/[.,;:!?)”"]$/.test(w) && out.length) break;
    if (ENDS.test(w.replace(/[^\p{L}\d’'-]/gu, ''))) break;
    out.unshift(w);
  }
  return strip(out.join(' '));
}
/** The letters words begin with, the small ones left out or in. */
export function standsFor(short: string, long: string): boolean {
  const s = short.replace(/[^\p{L}\d]/gu, '').replace(/(?<=\p{Lu}{2})s$/u, '').toLowerCase();
  if (s.length < 2 || s.length > 8) return false;
  const words = long.split(/[\s/&-]+/).filter(Boolean);
  const first = (w: string[]) => w.map((x) => x[0]).join('').toLowerCase();
  return words.length > 1 && (first(words) === s || first(words.filter((w) => !/^(?:the|a|an|of|and|for|to|in|on|at|by|with)$/i.test(w))) === s);
}
export const isShort = (s: string): boolean => /^(?=.*\p{Lu})[\p{Lu}\d][\p{Lu}\d&/-]{1,8}s?$/u.test(s) && /\p{L}/u.test(s);
const LISTS = /\b(?:glossary|short forms?|abbreviations?|acronyms?|jargon|what (?:things|they) (?:are called|mean))\b|^(?:the )?(?:key|codes?|legend|terms|our words)$/i;
/** Letters before a colon that say what sort of line it is, or who is speaking. */
const NO_SHORT = /^(?:NB|PS|PPS|TODO|TBC|TBD|FYI|RE|FW|FWD|ETA|AM|PM|OK|CC|BCC|Q|A|QA|ID|URL|PDF|TV|FAQ|TLDR|DUE|WHO|WHEN|WHAT|WHERE|WHY|HOW)$/i;
const TAG = /(?:\b(?:asset|serial|rego|tag|plate|unit|equipment)\s*(?:no\.?|number|#)?\s*:?\s*((?=[A-Z\d-]*\d)[A-Z\d][A-Z\d-]{2,11})\b|(?<![\w/-])([A-Z]{1,4}-\d{1,6}[A-Z]?)(?![\w-]))/gi;
const PLACE = new RegExp(String.raw`\b((?:by|beside|next to|under|near|behind|against|opposite|outside)\s+(?:the|our)\s+${WORD}(?:\s+${WORD}){0,2}|in the\s+${WORD}\s+corner(?:\s+of the ${WORD})?)`, 'giu');

export function namesIn(n: SeenNote): NamesIn {
  const out: NamesIn = { named: [], not: [], tagged: [], placed: [] };
  const from = (line: number, words: string): From => ({ path: n.path, line, title: n.title, words, day: n.day });
  const put = (a: string, b: string, line: number, words: string) => {
    const [x, y] = [strip(a), strip(b)];
    if (x.length < 2 || y.length < 2 || x.toLowerCase() === y.toLowerCase() || x.split(/\s+/).length > 6 || y.split(/\s+/).length > 7) return;
    if (standsFor(x, y)) return void out.named.push({ a: x, b: y, is: 'short', from: from(line, words) });
    if (standsFor(y, x)) return void out.named.push({ a: y, b: x, is: 'short', from: from(line, words) });
    const [p, q] = [rootsOf(x), rootsOf(y)];
    // "The bench (the old bench)" says nothing new.
    if (!p.length || !q.length || p.every((r) => q.includes(r)) || q.every((r) => p.includes(r))) return;
    out.named.push({ a: x, b: y, is: 'same', from: from(line, words) });
  };
  const aliases = Array.isArray(n.props.aliases) ? n.props.aliases : typeof n.props.aliases === 'string' ? n.props.aliases.split(',') : [];
  if (n.is !== 'person') for (const a of aliases) if (typeof a === 'string' && a.trim()) {
    const alias = a.trim();
    if (isShort(alias) || standsFor(alias, n.title)) out.named.push({ a: alias, b: n.title, is: 'short', from: { path: n.path, title: n.title } });
    else out.named.push({ a: alias, b: n.title, is: 'same', from: { path: n.path, title: n.title } });
  }
  let head = '';
  let code = false;
  let front = /^---\r?\n/.test(n.text);
  n.text.split(/\r?\n/).forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    const h = /^#{1,6}\s+(.*)/.exec(raw);
    if (h) head = h[1];
    if (code || raw.length > 1500 || !raw.trim() || /^\s*(?:\||<!--)/.test(raw)) return;
    const words = bareWords(raw.replace(/^\s*(?:#{1,6}\s+|(?:>\s*)*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|>\s*)/, '')).replace(/\s+/g, ' ').trim();
    for (const m of words.matchAll(/\(([^()]{2,70})\)/g)) {
      const before = words.slice(0, m.index);
      const thing = thingBefore(before);
      const inside = m[1].trim();
      if (!thing) continue;
      const told = SAYS.exec(inside);
      if (told) put(thing, inside.slice(told[0].length), line, words);
      else if (standsFor(inside, thing) || isShort(inside) && standsFor(inside, thingBefore(before))) put(inside, thing, line, words);
      else {
        // The short form stands before the brackets, whatever goes before it.
        const last = before.trim().split(/\s+/).at(-1) ?? '';
        if (standsFor(last, inside)) put(last, inside, line, words);
        else if (/^(?:the|our|my)\s/i.test(inside) && !NO_NAME.test(inside) && /^[\p{L}\d’' -]+$/u.test(inside)) put(thing, inside, line, words);
        else if (isShort(inside)) {
          // "Safe work method statement (SWMS)", where the words before run on from others.
          const all = before.trim().split(/\s+/);
          for (let k = 2; k <= Math.min(8, all.length); k++) if (standsFor(inside, all.slice(-k).join(' '))) { put(inside, all.slice(-k).join(' '), line, words); break; }
        }
      }
    }
    const N = `(?:the |our |my )?(${PHRASE})`;
    const said: [RegExp, boolean?][] = [
      [new RegExp(String.raw`${N},? (?:(?:is|are|was) )?(?:also|otherwise|better|sometimes|usually|now|formerly|previously) (?:called|known as|named) ${N}`, 'iu')],
      [new RegExp(String.raw`${N},? (?:aka|a\.k\.a\.?) ${N}`, 'iu')],
      [new RegExp(String.raw`${N},? (?:which|that|what) (?:we|they|I|everyone|everybody|people) (?:all )?calls? ${N}`, 'iu')],
      [new RegExp(String.raw`\bwhat (?:we|they|I|everyone|everybody|people|\p{Lu}\p{L}+) (?:all )?calls? ${N} is (?:really |actually )?${N}`, 'iu')],
      [new RegExp(String.raw`\b(?:we|I|they|everyone|everybody|people|\p{Lu}\p{L}+) (?:all )?calls? (?:the )?(${WORD}(?:\s+${WORD}){0,4}?) (?:“|")?the (${WORD}(?:\s+${WORD}){0,3})`, 'u')],
      [new RegExp(String.raw`\brenamed ${N.replace('{0,5}', '{0,4}?')} (?:to|as) ${N}`, 'iu')],
      [new RegExp(String.raw`${N} (?:is|are) (?:really |actually |just )?the same (?:thing |one |place )?as ${N}`, 'iu')],
      [new RegExp(String.raw`${N.replace('{0,5}', '{0,4}?')} and ${N} are (?:really |actually |all )?(?:the same|one and the same)`, 'iu')],
      [new RegExp(String.raw`${N}(?: is|,) (?:not|n['’]t) the same (?:thing |one )?as ${N}`, 'iu'), true],
      [new RegExp(String.raw`${N.replace('{0,5}', '{0,4}?')} and ${N} are (?:not the same|two different)`, 'iu'), true],
    ];
    if (/\b(?:called|calls?|known|named|aka|a\.k\.a|renamed|same|different)\b/i.test(words)) for (const s of words.split(/(?<=[.!?])\s+/)) for (const [re, not] of said) {
      const m = re.exec(s);
      if (!m) continue;
      const [a, b] = [thingBefore(m[1]), upTo(m[2])];
      if (!a || !b) continue;
      if (not) out.not.push([a, b]);
      else put(a, b, line, words);
      break;
    }
    const eq = /^([^=]{2,60}?)\s+=\s+([^=]{2,80})$/.exec(words);
    if (eq && !/\d\s*$|[+*/]|[$£€%]/.test(eq[1]) && !/^[\d$£€]/.test(eq[2])) (isShort(eq[1].trim()) ? short(eq[1], eq[2], line, words) : put(eq[1], eq[2], line, words));
    const listed = LISTS.test(head) || LISTS.test(n.title);
    const gloss = /^([\p{L}\d][\p{L}\d&/’' -]{1,38}?)\s*(?::|\s[–—-])\s+(\S.{2,180})$/u.exec(words);
    if (gloss && !h) {
      const s = gloss[1].trim();
      if (standsFor(s, gloss[2].replace(/[.,;(].*$/, '')) && isShort(s)) short(s, gloss[2], line, words);
      else if (listed && !NO_SHORT.test(s) && s.split(/\s+/).length < 5) short(s, gloss[2], line, words);
    }
    for (const m of words.matchAll(TAG)) {
      const id = (m[1] ?? m[2]).toLocaleLowerCase('en-AU');
      const before = thingBefore(words.slice(0, m.index).replace(/[\s(,–—-]+$/, '').replace(/\s+(?:is|has|was)$/i, ''));
      const after = /^\s*[):,–—-]+\s*(?:the\s+)?([\p{L}][\p{L}\d’'-]*(?:\s+[\p{L}\d][\p{L}\d’'-]*){0,3})/u.exec(words.slice(m.index + m[0].length))?.[1];
      const thing = before || (after ? upTo(after) : '');
      if (thing && rootsOf(thing).length) out.tagged.push({ thing, id, from: from(line, words) });
    }
    for (const m of words.matchAll(PLACE)) {
      const thing = thingBefore(words.slice(0, m.index).replace(/,\s*$/, '').replace(/\s+(?:is|was|stands?|sits?|lives?|that is|which is)\s*$/i, ''));
      const roots = rootsOf(m[1]);
      if (thing && roots.length && rootsOf(thing).length) out.placed.push({ thing, place: placeOf(m[1]), from: from(line, words) });
    }
  });
  function short(a: string, b: string, line: number, words: string): void {
    const means = b.trim().replace(/[.\s]+$/, '');
    if (a.trim() && means && !/^\d/.test(means)) out.named.push({ a: strip(a) || a.trim(), b: means, is: 'short', from: from(line, words) });
  }
  if (/\|/.test(n.text)) for (const t of tablesIn(n.text)) {
    const col = (re: RegExp) => t.head.findIndex((x) => re.test(bareWords(x).trim()));
    const code_ = col(/^(?:short(?: form)?|code|abbreviation|acronym|term|initials|letters)$/i);
    const means = col(/^(?:meaning|means|stands for|full name|name|what it (?:is|means)|in full|description|definition)$/i);
    if (code_ >= 0 && means >= 0) for (const r of t.rows) { const [a, b] = [bareWords(r.cells[code_]?.words ?? ''), bareWords(r.cells[means]?.words ?? '')]; if (a && b && a.length < 40) short(a, b, r.line, `${a}: ${b}`); }
    const id = col(/^(?:asset|serial|tag|rego|id|unit)(?:\s*(?:no\.?|number|#))?$/i);
    const thing = col(/^(?:name|item|thing|what|equipment|machine|asset name|description)$/i);
    if (id >= 0 && thing >= 0) for (const r of t.rows) { const [a, b] = [bareWords(r.cells[id]?.words ?? '').trim(), bareWords(r.cells[thing]?.words ?? '').trim()]; if (/\d/.test(a) && a.length > 2 && rootsOf(b).length) out.tagged.push({ thing: strip(b), id: a.toLocaleLowerCase('en-AU'), from: from(r.line, `${a}, ${b}`) }); }
  }
  return out;
}
/** "Behind the stage want new feet" is behind the stage; beside, near and next to are all by. */
const placeOf = (s: string): string => s.toLocaleLowerCase('en-AU').replace(/\bour\b/, 'the').replace(/^(?:beside|next to|near)\b/, 'by')
  .split(' ').filter((_, i, all) => i < 3 || !all.slice(3, i + 1).some((x) => ENDS.test(x) || /^(?:wants?|leaks?|sticks?|squeaks?|rattles?|drips?|failed|fell|came|went|gets?|gives?|makes?|runs?|keeps?|would|will|can|won['’]t|does|did|could|should|must|may|\p{L}+ed)$/u.test(x))).join(' ');
/** The thing a phrase begins with, to the word that ends it: "the wobbly bench by the door" is the bench. */
function upTo(s: string): string {
  const words = strip(s).split(/\s+/);
  const end = words.findIndex((w, i) => i > 0 && (ENDS.test(w) || /[.,;:]$/.test(words[i - 1])));
  return strip(words.slice(0, end < 0 ? 5 : end).join(' '));
}
export const namesOf = (all: All, n: SeenNote): NamesIn => all.kept(n, namesIn, 'names');
