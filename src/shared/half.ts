// SPDX-License-Identifier: AGPL-3.0-or-later
// The half-finished pile: a note somebody stopped in the middle of, the line they stopped at, and what it seems to be waiting
// for. A short note is not a half-finished one: something has to show it was left, and it is never only that a part is
// missing. What it waited for is looked for in what was written since. Pure; tests/half.test.mjs.

import { plainText } from './plain-text';
import { parseTaskLine } from './tasks';
import { rootsOf } from './usual';

export interface HalfNote {
  path: string;
  title: string;
  text: string;
  /** Its headings with nothing under them are left as they are in the template, or in a meeting's note. */
  set?: boolean;
}
export interface Stopped {
  line: number;
  /** The line it stopped at, in plain words. For an empty part, the last thing written before it. */
  words: string;
  how: 'cut' | 'empty' | 'left';
  /** The empty part's name. */
  part?: string;
  waits: Waits | null;
}
export interface Waits {
  /** "the measurements", "an answer to “Who holds the permit?”"; with `is`, "until the council answers", "to know whether it fits". */
  words: string;
  is?: 'until' | 'know';
  /** It is a job on a list: where. */
  job?: { line: number; words: string };
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const ITEM = /^\s*(?:[-*+]|\d{1,3}[.)])(?:\s+|$)/;
/** Nobody ends on one of these. */
const JOINS = /(?:^|\s)(?:and|or|but|because|with|without|the|an?|of|into|than|which|whose|so|if|when|while|until|unless|as|is|are|was|were|be|will|would|should|could|can|must|has|have|we|I|they|our|your|their|costs?|needs?)$/i;
/** A sentence can end on these ("the one she spoke to"), a line of a list still more. */
const MAY_JOIN = /(?:^|\s)(?:to|for|from|by|at)$/i;
/** "as good as it can be", "where things are": said, and whole. */
const WHOLE = /\b(?:as|how|what|where|who|than|when) (?:\S+ ){1,5}(?:is|are|was|were|be|can|could|will|would|should|has|have|must|needs?|costs?)$/i;
const LEFT = /\b(?:finish this|finish later|more to come|to be continued|come back to this|carry on here|got (?:up )?to here|stopped here|fill (?:this|it) in|write this up|rest to come)\b|\?\?\?|^(?:TODO|TBC|TBD|XXX?)\b[\s:.]*$|\b(?:TODO|XXX)\s*:/i;
/** Opens or closes a letter, or introduces what follows. */
const MANNERS = /^(?:hi|hello|dear|hey|good (?:morning|afternoon)|thanks|thank you|cheers|regards|kind regards|best|yours|love|sincerely)\b/i;
const count = (s: string): number => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const COMES = /\b(?:wait(?:ing|s)? (?:on|for)|depends? on|need(?:s|ed)? to (?:hear|know|see|get)|once we (?:have|get|know|hear)|when we (?:have|get|know|hear)|until we (?:have|get|know|hear)|once I (?:have|get|know|hear)|when I (?:have|get|know|hear)|until I (?:have|get|know|hear))\s+(?:back )?(?:from )?([^.;?!]+)/i;
const BY_THEM = /\b(?:once|when|until|after|as soon as) ((?:the |an? )?[\p{L}’' -]{2,40}? (?:answers?|replies|reply|comes? back|sends?|decides?|confirms?|signs?|arrives?|is (?:in|back|done|signed|agreed)|are (?:in|back|done|agreed))\b[^.;?!]*)/iu;
const FETCH = /^(?:ask|get|find out|check|ring|call|chase|confirm|measure|wait|look up|find)\b/i;
const MONEY = /\b(?:costs?|price|budget|total|quote|fee|deposit|rent)\b/i;

/** Where a note stops, or null when it doesn't seem to. */
export function stoppedAt(n: HalfNote): Stopped | null {
  const lines = n.text.split(/\r?\n/);
  let i = 0;
  if (/^---\s*$/.test(lines[0] ?? '')) { const end = lines.findIndex((l, x) => x > 0 && /^---\s*$/.test(l)); if (end > 0) i = end + 1; }
  // Prose and lists, with what is code, a table, a drawing or a quoted thing left out.
  const said: { line: number; raw: string; words: string; is: 'head' | 'item' | 'task' | 'prose' | 'bare'; level?: number }[] = [];
  let fence = false;
  let first = true;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (/^\s*(?:```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (fence || !raw.trim() || /^\s*(?:\||>|<!--|!\[|%%|\$\$)/.test(raw) || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(raw)) continue;
    const h = HEADING.exec(raw);
    if (h) {
      // Its own name at the top is not a part.
      if (!(first && h[1].length === 1)) said.push({ line: i, raw, words: plainText(h[2]).trim(), is: 'head', level: h[1].length });
      first = false;
      continue;
    }
    first = false;
    const task = parseTaskLine(raw);
    if (task) said.push({ line: i, raw, words: plainText(task.words).trim(), is: 'task' });
    else if (ITEM.test(raw)) { const words = plainText(raw.replace(ITEM, '')).trim(); said.push({ line: i, raw, words, is: raw.replace(ITEM, '').trim() ? 'item' : 'bare' }); }
    else { const words = plainText(raw).trim(); if (words) said.push({ line: i, raw, words, is: 'prose' }); }
  }
  const written = said.filter((s) => s.is === 'prose' || s.is === 'item');
  if (written.reduce((sum, s) => sum + count(s.words), 0) < 12) return null;
  const at = (s: { line: number; words: string }, how: Stopped['how'], part?: string): Stopped => ({ line: s.line, words: s.words, how, ...(part && { part }), waits: null });

  /** What really comes next in the note, whatever it is: a table or a drawing is something. */
  const under = (line: number): string | null => lines.slice(line + 1).find((l) => l.trim()) ?? null;
  const cut = (s: (typeof said)[number]): boolean => {
    const after = under(s.line);
    const last = after === null || HEADING.test(after);
    if (MANNERS.test(s.words) || count(s.words) < 4) return false;
    if (/^\s*\S+::/.test(s.raw) || /^\*\*[^*]+:?\*\*/.test(s.raw.replace(ITEM, ''))) return false;
    // A paragraph ends at a blank line; a list goes on, so only its last line can be cut.
    const ends = last || (s.is === 'prose' && !lines[s.line + 1]?.trim());
    if (!ends) return false;
    if (/[:,–—]$/.test(s.words)) return last && count(s.words) >= 5;
    // Somebody who ends their sentences left this one open: a sentence before it on the line is whole, and it is the end of the note.
    if (after === null && s.is === 'prose' && lastSentence(s.words) !== s.words && count(lastSentence(s.words)) >= 6 && /[\p{L}\p{N}]$/u.test(s.words) && !/\S+[/@]\S+$/.test(s.words)) return true;
    if (WHOLE.test(s.words)) return false;
    return JOINS.test(s.words) || (s.is === 'prose' && MAY_JOIN.test(s.words)) || (last && /(?:\$|£|€)$/.test(s.words)) || (last && /\((?![^)]*\))[^)]*$/.test(s.words) && s.is === 'prose');
  };
  let found: Stopped | null = null;
  // The last place it was left is where they were.
  for (let x = said.length - 1; x >= 0 && !found; x--) {
    const s = said[x];
    if (s.is === 'head' || s.is === 'task') continue;
    if (s.is === 'bare') { const before = said[x - 1]; if (under(s.line) === null && before && before.is === 'item') found = at(before, 'left'); continue; }
    if (LEFT.test(s.words)) found = at(s, 'left');
    else if (cut(s)) found = at(s, 'cut');
  }
  if (!found && !n.set) {
    // The last part is a heading and nothing else, after at least two that were filled.
    const heads = said.flatMap((s, x) => (s.is === 'head' ? [{ s, x }] : []));
    const end = heads.at(-1);
    const filled = heads.filter((h, k) => (heads[k + 1]?.x ?? said.length) - h.x > 1 && count(said.slice(h.x + 1, heads[k + 1]?.x ?? said.length).map((y) => y.words).join(' ')) >= 6).length;
    if (end && under(end.s.line) === null && filled >= 2) { const before = written.at(-1)!; found = { ...at(before, 'empty', end.s.words), line: end.s.line }; }
  }
  if (!found) return null;
  return { ...found, waits: waitsFor(found, said, lines) };
}

const tidy = (s: string): string => s.replace(/\s+/g, ' ').replace(/[\s,;:–—-]+$/, '').trim();
/** What it seems to be waiting for: said in so many words near where it stops, or a job in the note that would find it out. */
function waitsFor(at: Stopped, said: readonly { line: number; words: string; is: string }[], lines: readonly string[]): Waits | null {
  const x = said.findIndex((s) => s.line === at.line);
  const near = said.slice(Math.max(0, x - 2), x + 2).filter((s) => s.is !== 'head');
  // Nearest first.
  for (const s of near.toSorted((a, b) => Math.abs(a.line - at.line) - Math.abs(b.line - at.line))) {
    const thing = COMES.exec(s.words);
    const m = thing ?? BY_THEM.exec(s.words);
    const words = m && tidy(m[1]);
    // The words after it are what was never written.
    if (words && count(words) <= 14 && !JOINS.test(words) && count(words) > 0) return { words, ...(!thing ? { is: 'until' as const } : /^(?:whether|if|how|what|when|where|who|which|why)\b/i.test(words) ? { is: 'know' as const } : {}) };
  }
  for (const s of said) {
    if (s.is !== 'task') continue;
    const t = parseTaskLine(lines[s.line]);
    if (t && !t.done && FETCH.test(s.words)) return { words: s.words, job: { line: s.line, words: s.words } };
  }
  const asked = near.findLast((s) => /\?$/.test(s.words) && count(s.words) > 2);
  if (asked) return { words: `an answer to “${asked.words}”` };
  if (at.how === 'cut' && MONEY.test(at.words) && /(?:\$|£|€|\b(?:is|was|be|about|around|costs?|of))$/i.test(at.words)) return { words: 'a figure' };
  return null;
}

export interface LineSince {
  path: string;
  title: string;
  line: number;
  words: string;
  day: string;
}
/** The line written since that has what it waited for: everything it was about is in it, and it isn't the asking again. */
export function cameSince(waits: Waits | null, since: readonly LineSince[]): LineSince | null {
  const want = waits ? [...new Set(rootsOf((waits.job?.words ?? waits.words).replace(FETCH, '')))] : [];
  if (want.length < 2) return null;
  const need = Math.max(2, Math.ceil(want.length * 0.75));
  let best: { s: LineSince; n: number } | null = null;
  for (const s of since) {
    if (/\?$/.test(s.words) || COMES.test(s.words) || FETCH.test(s.words)) continue;
    const has = new Set(rootsOf(s.words));
    const n = want.filter((w) => has.has(w)).length;
    if (n < need) continue;
    // A line that has the words and nothing else says nothing about them.
    if (has.size <= want.length) continue;
    if (!best || n > best.n || (n === best.n && (s.day > best.s.day || (s.day === best.s.day && `${s.path}:${s.line}` < `${best.s.path}:${best.s.line}`)))) best = { s, n };
  }
  return best?.s ?? null;
}

/** The last sentence of a line: what stood on the page when the hand stopped. */
export function lastSentence(words: string): string {
  const all = words.split(/(?<=[.!?]["”’)]?)\s+(?=["“‘(]?\p{Lu})/u);
  return all.at(-1)!.trim();
}
/** "Seems to be waiting for the measurements" */
export const waitsWords = (w: Waits): string =>
  w.job ? `Seems to be waiting for “${tidy(w.job.words)}”, which is still to do` : w.is === 'until' ? `Seems to be waiting until ${w.words}` : w.is === 'know' ? `Seems to be waiting to know ${w.words}` : `Seems to be waiting for ${w.words}`;

/** One of the pile, as a page shows it. */
export interface Half extends Stopped {
  key: string;
  path: string;
  title: string;
  /** The day it was last written in. */
  day: string;
  came: LineSince | null;
}
